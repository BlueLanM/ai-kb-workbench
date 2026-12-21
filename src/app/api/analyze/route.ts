import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDocumentById, listAllChunks, listDocuments } from "@/lib/store";
import {
  buildLocalStructuredAnalysis,
  resolveLLMConfig,
  StructuredAnalysisSchema,
} from "@/lib/llm";
import { CitationItem, RuntimeLLMConfig } from "@/types/kb";

export const runtime = "nodejs";

const AnalyzeRequestSchema = z.object({
  docId: z.string().optional(),
  runtimeConfig: z
    .object({
      baseUrl: z.string().optional(),
      apiKey: z.string().optional(),
      model: z.string().optional(),
    })
    .optional(),
});

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  try {
    const raw = await req.json();
    const body = AnalyzeRequestSchema.parse(raw);
    const runtimeConfig = body.runtimeConfig as RuntimeLLMConfig | undefined;
    const llmCfg = resolveLLMConfig(runtimeConfig);

    let docTitle = "全部知识库文档";
    let targetChunks = listAllChunks();

    if (body.docId) {
      const found = getDocumentById(body.docId);
      if (!found) {
        return NextResponse.json({ error: "未找到指定文档" }, { status: 404 });
      }
      docTitle = found.document.title;
      targetChunks = found.chunks;
    } else {
      const docs = listDocuments();
      if (docs.length === 1) docTitle = docs[0].title;
    }

    const sampleChunks = targetChunks.slice(0, 8);
    const citations: CitationItem[] = sampleChunks.map((c, idx) => ({
      index: idx + 1,
      chunkId: c.id,
      docId: c.docId,
      docTitle: c.docTitle,
      pageNumber: c.pageNumber,
      sectionTitle: c.sectionTitle,
      content: c.content,
      score: 100,
      bm25Score: 1,
      matchedTerms: [],
    }));

    if (citations.length === 0) {
      return NextResponse.json({ error: "知识库为空，请先上传文档" }, { status: 400 });
    }

    if (!llmCfg.hasLLM) {
      const local = buildLocalStructuredAnalysis(docTitle, citations);
      return NextResponse.json({
        docTitle,
        mode: "local-extractive",
        model: "Local Rule Extractor",
        ...local,
        citations,
        latencyMs: Date.now() - startedAt,
      });
    }

    const contextText = citations
      .map(
        (c) =>
          `[${c.index}] ${c.docTitle}（第 ${c.pageNumber} 页${c.sectionTitle ? ` · ${c.sectionTitle}` : ""}）\n${c.content}`
      )
      .join("\n\n---\n\n");

    const prompt = `你是结构化文档分析助手。请严格根据下方参考片段，输出 **合法 JSON**（不要包含 \`\`\`json 代码块包裹或多余解释），字段结构如下：
{
  "summary": "100字以内的核心摘要",
  "keyFacts": [{ "fact": "关键事实", "citations": [1] }],
  "risks": [{ "risk": "风险或违规红线", "severity": "high|medium|low", "citations": [2] }],
  "actionItems": [{ "action": "可执行要求或待办", "owner": "责任角色", "citations": [1] }]
}
所有 citations 数组必须是上方出现过的整数编号（1~${citations.length}）。

参考片段：
${contextText}`;

    const upstream = await fetch(`${llmCfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${llmCfg.apiKey}`,
      },
      body: JSON.stringify({
        model: llmCfg.model,
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: "只输出符合 schema 的纯 JSON 对象，严禁编造原文未出现的数字或结论。",
          },
          { role: "user", content: prompt },
        ],
      }),
    });

    if (!upstream.ok) {
      const errText = await upstream.text().catch(() => "");
      return NextResponse.json(
        { error: `LLM 结构化分析失败 (${upstream.status}): ${errText.slice(0, 200)}` },
        { status: 502 }
      );
    }

    const json = (await upstream.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = json.choices?.[0]?.message?.content?.trim() ?? "";
    const cleaned = rawContent
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();

    const parsedJson = JSON.parse(cleaned);
    const validated = StructuredAnalysisSchema.parse(parsedJson);

    return NextResponse.json({
      docTitle,
      mode: "llm",
      model: llmCfg.model,
      ...validated,
      citations,
      latencyMs: Date.now() - startedAt,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `结构化提取失败：${err.message}`
            : "结构化提取失败",
      },
      { status: 500 }
    );
  }
}
