import { NextRequest } from "next/server";
import { z } from "zod";
import { listAllChunks } from "@/lib/store";
import { retrieveChunks } from "@/lib/retriever";
import {
  buildLocalExtractiveAnswer,
  buildRAGSystemPrompt,
  fetchEmbeddings,
  resolveLLMConfig,
} from "@/lib/llm";
import { RuntimeLLMConfig } from "@/types/kb";

export const runtime = "nodejs";

const ChatRequestSchema = z.object({
  question: z.string().min(1).max(2000),
  docIds: z.array(z.string()).optional(),
  topK: z.number().int().min(1).max(8).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string(),
      })
    )
    .optional(),
  runtimeConfig: z
    .object({
      baseUrl: z.string().optional(),
      apiKey: z.string().optional(),
      model: z.string().optional(),
      embeddingBaseUrl: z.string().optional(),
      embeddingApiKey: z.string().optional(),
      embeddingModel: z.string().optional(),
    })
    .optional(),
});

function sseEvent(event: string, data: unknown): Uint8Array {
  const encoder = new TextEncoder();
  return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  let body: z.infer<typeof ChatRequestSchema>;
  try {
    const raw = await req.json();
    body = ChatRequestSchema.parse(raw);
  } catch {
    return new Response(JSON.stringify({ error: "请求参数无效" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const runtimeConfig = body.runtimeConfig as RuntimeLLMConfig | undefined;
  const llmCfg = resolveLLMConfig(runtimeConfig);
  const allChunks = listAllChunks();

  // Optional query embedding for Hybrid Retrieval
  let queryEmbedding: number[] | undefined;
  if (llmCfg.hasEmbedding && allChunks.some((c) => c.embedding?.length)) {
    const emb = await fetchEmbeddings([body.question], runtimeConfig);
    if (emb?.[0]) queryEmbedding = emb[0];
  }

  const retrieval = retrieveChunks(body.question, allChunks, {
    topK: body.topK ?? 4,
    docIds: body.docIds,
    queryEmbedding,
  });

  const stream = new ReadableStream({
    async start(controller) {
      try {
        // 1. Send retrieval citations metadata immediately so UI renders sources first
        controller.enqueue(
          sseEvent("meta", {
            citations: retrieval.citations,
            retrievalMode: retrieval.mode,
            retrievalLatencyMs: retrieval.latencyMs,
            mode: llmCfg.hasLLM ? "llm" : "local-extractive",
            model: llmCfg.hasLLM ? llmCfg.model : "BM25 Local Grounded",
          })
        );

        // 2. If no LLM API Key configured, stream transparent local grounded synthesis
        if (!llmCfg.hasLLM) {
          const text = buildLocalExtractiveAnswer(body.question, retrieval.citations);
          const chunkSize = 18;
          for (let i = 0; i < text.length; i += chunkSize) {
            controller.enqueue(sseEvent("delta", { text: text.slice(i, i + chunkSize) }));
            await new Promise((r) => setTimeout(r, 14));
          }
          controller.enqueue(
            sseEvent("done", {
              totalLatencyMs: Date.now() - startedAt,
              mode: "local-extractive",
            })
          );
          controller.close();
          return;
        }

        // 3. Call OpenAI-compatible SSE streaming Chat Completions endpoint
        const systemPrompt = buildRAGSystemPrompt(retrieval.citations);
        const recentHistory = (body.history ?? []).slice(-6).map((m) => ({
          role: m.role,
          content: m.content.slice(0, 1500),
        }));

        const upstream = await fetch(`${llmCfg.baseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${llmCfg.apiKey}`,
          },
          body: JSON.stringify({
            model: llmCfg.model,
            stream: true,
            temperature: 0.2,
            messages: [
              { role: "system", content: systemPrompt },
              ...recentHistory,
              { role: "user", content: body.question },
            ],
          }),
        });

        if (!upstream.ok || !upstream.body) {
          const errText = await upstream.text().catch(() => "");
          controller.enqueue(
            sseEvent("error", {
              message: `LLM API 请求失败 (${upstream.status})：${errText.slice(0, 200) || "请检查 API Key / Base URL / 模型名"}`,
            })
          );
          controller.close();
          return;
        }

        const reader = upstream.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let ttftMs: number | undefined;

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const payload = trimmed.slice(5).trim();
            if (payload === "[DONE]") continue;
            try {
              const json = JSON.parse(payload) as {
                choices?: Array<{ delta?: { content?: string } }>;
              };
              const delta = json.choices?.[0]?.delta?.content;
              if (delta) {
                if (ttftMs === undefined) ttftMs = Date.now() - startedAt;
                controller.enqueue(sseEvent("delta", { text: delta, ttftMs }));
              }
            } catch {
              // skip partial JSON line
            }
          }
        }

        controller.enqueue(
          sseEvent("done", {
            totalLatencyMs: Date.now() - startedAt,
            ttftMs,
            mode: "llm",
          })
        );
        controller.close();
      } catch (err) {
        controller.enqueue(
          sseEvent("error", {
            message: err instanceof Error ? err.message : "流式问答中断",
          })
        );
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
