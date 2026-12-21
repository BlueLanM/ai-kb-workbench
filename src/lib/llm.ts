import { z } from "zod";
import { CitationItem, RuntimeLLMConfig, ServerSettingsStatus } from "@/types/kb";

export function resolveLLMConfig(runtime?: RuntimeLLMConfig) {
  const baseUrl = (runtime?.baseUrl || process.env.LLM_API_BASE_URL || "https://api.deepseek.com/v1")
    .trim()
    .replace(/\/+$/, "");
  const apiKey = (runtime?.apiKey || process.env.LLM_API_KEY || "").trim();
  const model = (runtime?.model || process.env.LLM_MODEL || "deepseek-chat").trim();

  const embeddingBaseUrl = (
    runtime?.embeddingBaseUrl ||
    process.env.EMBEDDING_API_BASE_URL ||
    baseUrl
  )
    .trim()
    .replace(/\/+$/, "");
  const embeddingApiKey = (
    runtime?.embeddingApiKey ||
    process.env.EMBEDDING_API_KEY ||
    ""
  ).trim();
  const embeddingModel = (
    runtime?.embeddingModel ||
    process.env.EMBEDDING_MODEL ||
    "text-embedding-3-small"
  ).trim();

  return {
    hasLLM: Boolean(apiKey),
    baseUrl,
    apiKey,
    model,
    hasEmbedding: Boolean(embeddingApiKey),
    embeddingBaseUrl,
    embeddingApiKey,
    embeddingModel,
  };
}

export function getServerSettingsStatus(): ServerSettingsStatus {
  return {
    hasServerLLMKey: Boolean(process.env.LLM_API_KEY?.trim()),
    serverBaseUrl: process.env.LLM_API_BASE_URL?.trim() || "https://api.deepseek.com/v1",
    serverModel: process.env.LLM_MODEL?.trim() || "deepseek-chat",
    hasServerEmbeddingKey: Boolean(process.env.EMBEDDING_API_KEY?.trim()),
    serverEmbeddingModel: process.env.EMBEDDING_MODEL?.trim() || "text-embedding-3-small",
  };
}

export async function fetchEmbeddings(
  texts: string[],
  runtime?: RuntimeLLMConfig
): Promise<number[][] | null> {
  const cfg = resolveLLMConfig(runtime);
  if (!cfg.hasEmbedding || texts.length === 0) return null;

  try {
    const res = await fetch(`${cfg.embeddingBaseUrl}/embeddings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.embeddingApiKey}`,
      },
      body: JSON.stringify({
        model: cfg.embeddingModel,
        input: texts,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { data?: Array<{ embedding: number[]; index: number }> };
    if (!Array.isArray(data.data)) return null;
    return data.data
      .sort((a, b) => a.index - b.index)
      .map((item) => item.embedding);
  } catch {
    return null;
  }
}

export function buildRAGSystemPrompt(citations: CitationItem[]): string {
  const contextText = citations
    .map(
      (c) =>
        `[${c.index}] 文档：${c.docTitle}（第 ${c.pageNumber} 页${c.sectionTitle ? ` · ${c.sectionTitle}` : ""}）\n${c.content}`
    )
    .join("\n\n---\n\n");

  return `你是一个严谨的企业级知识库问答助手。请严格遵循以下规则回答用户问题：
1. **只能依据下方提供的参考片段作答**，严禁编造文档中不存在的数字、规则或结论。
2. 每给出一个关键事实或结论，必须在句末标注对应的引用编号（例如 \`[1]\` 或 \`[1][2]\`），确保用户点击编号可溯源原文。
3. 若参考片段不足以回答问题，请明确说明「当前知识库中未找到足够依据」，并列出最相关的现有信息。
4. 使用清晰、结构化的 Markdown（要点列表 / 加粗关键参数），保持简洁专业。

以下是检索到的参考片段：
${contextText}`;
}

/**
 * Transparent local extractive fallback when no LLM API Key is configured.
 * Clearly informs the user it is grounded retrieval synthesis without an LLM call.
 */
export function buildLocalExtractiveAnswer(question: string, citations: CitationItem[]): string {
  if (citations.length === 0) {
    return "当前知识库为空或未检索到相关内容，请先上传文档或更换关键词。";
  }

  const lines: string[] = [
    `> **当前为「本地检索溯源模式」**（未配置 LLM API Key；在右上角 **模型设置** 中填入 DeepSeek / 通义千问 / OpenAI 兼容 Key 即可切换为大模型流式综合生成）。`,
    "",
    `围绕问题 **「${question}」**，从知识库中命中了以下 **${citations.length}** 条高相关原文依据：`,
    "",
  ];

  citations.forEach((c) => {
    const clean = c.content.replace(/^#+\s*/gm, "").replace(/\n+/g, " ").trim();
    const snippet = clean.length > 210 ? `${clean.slice(0, 210)}…` : clean;
    const termHint =
      c.matchedTerms.length > 0 ? `（命中词：\`${c.matchedTerms.slice(0, 5).join("`, `")}\`）` : "";
    lines.push(`- **${c.docTitle} · 第 ${c.pageNumber} 页**${c.sectionTitle ? ` · ${c.sectionTitle}` : ""} ${termHint}\n  ${snippet} [${c.index}]`);
  });

  lines.push("");
  lines.push("点击任意 `[1]` `[2]` 编号，可在右侧 **原文溯源面板** 中定位高亮对应切片。");
  return lines.join("\n");
}

export const StructuredAnalysisSchema = z.object({
  summary: z.string().min(1),
  keyFacts: z.array(
    z.object({
      fact: z.string().min(1),
      citations: z.array(z.number().int().positive()),
    })
  ),
  risks: z.array(
    z.object({
      risk: z.string().min(1),
      severity: z.enum(["high", "medium", "low"]),
      citations: z.array(z.number().int().positive()),
    })
  ),
  actionItems: z.array(
    z.object({
      action: z.string().min(1),
      owner: z.string().optional(),
      citations: z.array(z.number().int().positive()),
    })
  ),
});

export function buildLocalStructuredAnalysis(
  docTitle: string,
  citations: CitationItem[]
): z.infer<typeof StructuredAnalysisSchema> {
  const keyFacts = citations.slice(0, 4).map((c) => {
    const firstSentence =
      c.content
        .replace(/^#+\s+.*$/gm, "")
        .split(/[。\n]/)
        .map((s) => s.trim())
        .find((s) => s.length >= 12) || c.content.slice(0, 80);
    return {
      fact: `${firstSentence}${firstSentence.endsWith("。") ? "" : "。"}`,
      citations: [c.index],
    };
  });

  const riskKeywords = ["风险", "禁止", "冻结", "超卖", "违规", "异常", "降级", "超时", "不得", "P0", "L3"];
  const risks = citations
    .filter((c) => riskKeywords.some((kw) => c.content.includes(kw)))
    .slice(0, 3)
    .map((c) => {
      const sentence =
        c.content
          .replace(/^#+\s+.*$/gm, "")
          .split(/[。\n]/)
          .map((s) => s.trim())
          .find((s) => riskKeywords.some((kw) => s.includes(kw)) && s.length >= 8) || c.content.slice(0, 80);
      const severity: "high" | "medium" | "low" =
        c.content.includes("P0") || c.content.includes("冻结") || c.content.includes("禁止")
          ? "high"
          : c.content.includes("L2") || c.content.includes("超卖") || c.content.includes("超时")
          ? "medium"
          : "low";
      return {
        risk: `${sentence}${sentence.endsWith("。") ? "" : "。"}`,
        severity,
        citations: [c.index],
      };
    });

  const actionKeywords = ["必须", "需要", "需", "建议", "要求", "执行", "保留", "确认"];
  const actionItems = citations
    .filter((c) => actionKeywords.some((kw) => c.content.includes(kw)))
    .slice(0, 4)
    .map((c) => {
      const sentence =
        c.content
          .replace(/^#+\s+.*$/gm, "")
          .split(/[。\n]/)
          .map((s) => s.trim())
          .find((s) => actionKeywords.some((kw) => s.includes(kw)) && s.length >= 10) || c.content.slice(0, 80);
      const owner = c.content.includes("前端")
        ? "前端开发"
        : c.content.includes("小二")
        ? "值班小二"
        : c.content.includes("风控")
        ? "风控网关"
        : c.content.includes("策划")
        ? "策划/研发协同"
        : "业务负责人";
      return {
        action: `${sentence}${sentence.endsWith("。") ? "" : "。"}`,
        owner,
        citations: [c.index],
      };
    });

  return {
    summary: `【本地规则提取模式｜未配置 LLM API Key】已对《${docTitle}》共 ${citations.length} 个核心切片完成结构化梳理，提炼出 ${keyFacts.length} 条关键事实、${risks.length} 条风险提示与 ${actionItems.length} 项待办规范。配置 API Key 后可切换为大模型深度语义归纳。`,
    keyFacts,
    risks,
    actionItems,
  };
}
