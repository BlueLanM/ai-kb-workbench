import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { deleteEvalCase, listAllChunks, listEvalCases, saveEvalCase } from "@/lib/store";
import { retrieveChunks } from "@/lib/retriever";
import { fetchEmbeddings, resolveLLMConfig } from "@/lib/llm";
import { EvalCaseResult, EvalSummary, RuntimeLLMConfig } from "@/types/kb";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json({ evalCases: listEvalCases() });
}

const RunEvalSchema = z.object({
  action: z.enum(["run", "add", "delete"]).default("run"),
  topK: z.number().int().min(1).max(6).optional(),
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
  evalCase: z
    .object({
      question: z.string().min(2),
      expectedDocTitle: z.string().optional(),
      expectedKeywords: z.array(z.string().min(1)).min(1),
      description: z.string().optional(),
    })
    .optional(),
  id: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const raw = await req.json();
    const body = RunEvalSchema.parse(raw);

    if (body.action === "add") {
      if (!body.evalCase) {
        return NextResponse.json({ error: "缺少测试用例参数" }, { status: 400 });
      }
      const created = saveEvalCase(body.evalCase);
      return NextResponse.json({ evalCase: created, evalCases: listEvalCases() }, { status: 201 });
    }

    if (body.action === "delete") {
      if (!body.id) {
        return NextResponse.json({ error: "缺少测试用例 ID" }, { status: 400 });
      }
      deleteEvalCase(body.id);
      return NextResponse.json({ evalCases: listEvalCases() });
    }

    // Run evaluation suite
    const topK = body.topK ?? 3;
    const chunks = listAllChunks();
    const evalCases = listEvalCases();
    const runtimeConfig = body.runtimeConfig as RuntimeLLMConfig | undefined;
    const llmCfg = resolveLLMConfig(runtimeConfig);

    const useHybrid = llmCfg.hasEmbedding && chunks.some((c) => c.embedding?.length);
    const results: EvalCaseResult[] = [];
    let hitCount = 0;
    let rrSum = 0;
    let latencySum = 0;

    for (const tc of evalCases) {
      let queryEmbedding: number[] | undefined;
      if (useHybrid) {
        const emb = await fetchEmbeddings([tc.question], runtimeConfig);
        if (emb?.[0]) queryEmbedding = emb[0];
      }

      const ret = retrieveChunks(tc.question, chunks, { topK, queryEmbedding });
      latencySum += ret.latencyMs;

      let firstHitRank: number | null = null;
      const matchedSet = new Set<string>();

      for (let i = 0; i < ret.citations.length; i++) {
        const c = ret.citations[i];
        const hay = `${c.docTitle} ${c.sectionTitle ?? ""} ${c.content}`.toLowerCase();
        let kwHits = 0;
        for (const kw of tc.expectedKeywords) {
          if (hay.includes(kw.toLowerCase())) {
            matchedSet.add(kw);
            kwHits++;
          }
        }
        const docOk = !tc.expectedDocTitle || c.docTitle === tc.expectedDocTitle;
        if (firstHitRank === null && docOk && kwHits >= Math.min(2, tc.expectedKeywords.length)) {
          firstHitRank = i + 1;
        }
      }

      const hitAtK = firstHitRank !== null;
      const rr = firstHitRank ? 1 / firstHitRank : 0;
      if (hitAtK) hitCount++;
      rrSum += rr;

      results.push({
        ...tc,
        hitAtK,
        reciprocalRank: Number(rr.toFixed(3)),
        firstHitRank,
        matchedKeywords: Array.from(matchedSet),
        latencyMs: ret.latencyMs,
        topCitations: ret.citations,
      });
    }

    const summary: EvalSummary = {
      topK,
      retrievalMode: useHybrid ? "hybrid" : "bm25",
      totalCases: evalCases.length,
      hitCount,
      hitRate: evalCases.length ? Number(((hitCount / evalCases.length) * 100).toFixed(1)) : 0,
      mrr: evalCases.length ? Number((rrSum / evalCases.length).toFixed(3)) : 0,
      avgLatencyMs: evalCases.length ? Number((latencySum / evalCases.length).toFixed(1)) : 0,
      results,
      evaluatedAt: new Date().toISOString(),
    };

    return NextResponse.json(summary);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "评测执行失败" },
      { status: 500 }
    );
  }
}
