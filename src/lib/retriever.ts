import { CitationItem, DocumentChunk, RetrievalMode, RetrievalResult } from "@/types/kb";

const CJK_STOPWORDS = new Set([
  "的", "了", "和", "是", "在", "有", "我", "你", "他", "它", "这", "那",
  "也", "都", "就", "与", "或", "及", "对", "为", "以", "到", "从", "把",
  "被", "让", "给", "将", "并", "但", "而", "如", "若", "则", "会", "能",
  "可", "要", "需", "应", "可以", "什么", "怎么", "如何", "哪些", "多少",
  "请问", "一下", "进行", "通过", "根据", "相关", "以及", "还是", "没有",
]);

/**
 * Lightweight tokenizer tailored for Chinese + English technical queries:
 * - ASCII / alphanumeric tokens (lowercased)
 * - CJK bigrams + unigrams for recall on short Chinese terms
 */
export function tokenize(text: string): string[] {
  const lower = text.toLowerCase();
  const tokens: string[] = [];

  // ASCII words / codes (e.g., p0, l1, rbac, 5xx, token, 15)
  const asciiMatches = lower.match(/[a-z0-9_.-]+/g);
  if (asciiMatches) {
    for (const m of asciiMatches) {
      const cleaned = m.replace(/^[._-]+|[._-]+$/g, "");
      if (cleaned.length >= 1) tokens.push(cleaned);
    }
  }

  // CJK segments -> bigrams + meaningful single chars when segment is short
  const cjkSegments = lower.match(/[\u4e00-\u9fff]+/g);
  if (cjkSegments) {
    for (const seg of cjkSegments) {
      if (seg.length === 1) {
        if (!CJK_STOPWORDS.has(seg)) tokens.push(seg);
        continue;
      }
      for (let i = 0; i < seg.length - 1; i++) {
        const bg = seg.slice(i, i + 2);
        if (!CJK_STOPWORDS.has(bg)) tokens.push(bg);
      }
      // Also push 3-grams for stronger phrase precision
      for (let i = 0; i < seg.length - 2; i++) {
        tokens.push(seg.slice(i, i + 3));
      }
    }
  }

  return tokens;
}

function uniqueTerms(query: string): string[] {
  return Array.from(new Set(tokenize(query))).filter((t) => t.length >= 1);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Pure TypeScript BM25 + optional Dense Embedding hybrid retriever using Reciprocal Rank Fusion (RRF).
 */
export function retrieveChunks(
  query: string,
  chunks: DocumentChunk[],
  options: {
    topK?: number;
    docIds?: string[];
    queryEmbedding?: number[];
  } = {}
): RetrievalResult {
  const start = Date.now();
  const topK = options.topK ?? 4;

  const pool =
    options.docIds && options.docIds.length > 0
      ? chunks.filter((c) => options.docIds!.includes(c.docId))
      : chunks;

  if (pool.length === 0) {
    return { citations: [], mode: "bm25", latencyMs: Date.now() - start };
  }

  const queryTerms = uniqueTerms(query);
  const tokenizedDocs = pool.map((c) => tokenize(`${c.sectionTitle ?? ""} ${c.docTitle} ${c.content}`));
  const docLengths = tokenizedDocs.map((t) => t.length || 1);
  const avgDocLen = docLengths.reduce((acc, n) => acc + n, 0) / docLengths.length;

  // Document frequency map
  const df = new Map<string, number>();
  for (const docTokens of tokenizedDocs) {
    const seen = new Set(docTokens);
    for (const term of queryTerms) {
      if (seen.has(term)) df.set(term, (df.get(term) ?? 0) + 1);
    }
  }

  const N = pool.length;
  const k1 = 1.5;
  const b = 0.75;

  const bm25Scores = pool.map((chunk, idx) => {
    const tokens = tokenizedDocs[idx];
    const tfMap = new Map<string, number>();
    for (const t of tokens) tfMap.set(t, (tfMap.get(t) ?? 0) + 1);

    let score = 0;
    const matched: string[] = [];
    const lowerContent = `${chunk.sectionTitle ?? ""} ${chunk.content}`.toLowerCase();

    for (const term of queryTerms) {
      const tf = tfMap.get(term) ?? 0;
      if (tf === 0) continue;
      const docFreq = df.get(term) ?? 0;
      const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
      const norm = tf * (k1 + 1) / (tf + k1 * (1 - b + (b * docLengths[idx]) / avgDocLen));
      score += idf * norm;
      if (term.length >= 2 && lowerContent.includes(term)) {
        matched.push(term);
      }
    }

    // Slight boost for exact query substring match
    const qNorm = query.trim().toLowerCase();
    if (qNorm.length >= 3 && lowerContent.includes(qNorm)) {
      score *= 1.35;
    }

    return {
      chunk,
      bm25Score: Number(score.toFixed(4)),
      matchedTerms: Array.from(new Set(matched)).slice(0, 8),
    };
  });

  // Check if vector search can run
  const canUseVector =
    Boolean(options.queryEmbedding?.length) &&
    pool.some((c) => c.embedding && c.embedding.length === options.queryEmbedding!.length);

  let mode: RetrievalMode = "bm25";
  let ranked: Array<{
    chunk: DocumentChunk;
    score: number;
    bm25Score: number;
    vectorScore?: number;
    matchedTerms: string[];
  }> = [];

  if (canUseVector && options.queryEmbedding) {
    mode = "hybrid";
    const rrfK = 60;

    const bm25Order = [...bm25Scores]
      .sort((a, b) => b.bm25Score - a.bm25Score)
      .map((item, rank) => ({ id: item.chunk.id, rank }));
    const bm25RankMap = new Map(bm25Order.map((x) => [x.id, x.rank]));

    const vecList = bm25Scores.map((item) => ({
      id: item.chunk.id,
      vectorScore:
        item.chunk.embedding && item.chunk.embedding.length === options.queryEmbedding!.length
          ? cosineSimilarity(options.queryEmbedding!, item.chunk.embedding)
          : 0,
    }));
    const vecRankMap = new Map(
      [...vecList]
        .sort((a, b) => b.vectorScore - a.vectorScore)
        .map((x, rank) => [x.id, rank])
    );
    const vecScoreMap = new Map(vecList.map((x) => [x.id, x.vectorScore]));

    ranked = bm25Scores
      .map((item) => {
        const bRank = bm25RankMap.get(item.chunk.id) ?? N;
        const vRank = vecRankMap.get(item.chunk.id) ?? N;
        const rrfScore = 1 / (rrfK + bRank + 1) + 1 / (rrfK + vRank + 1);
        return {
          chunk: item.chunk,
          score: Number((rrfScore * 100).toFixed(3)),
          bm25Score: item.bm25Score,
          vectorScore: Number((vecScoreMap.get(item.chunk.id) ?? 0).toFixed(4)),
          matchedTerms: item.matchedTerms,
        };
      })
      .sort((a, b) => b.score - a.score);
  } else {
    ranked = bm25Scores
      .map((item) => ({
        chunk: item.chunk,
        score: item.bm25Score,
        bm25Score: item.bm25Score,
        matchedTerms: item.matchedTerms,
      }))
      .sort((a, b) => b.score - a.score);
  }

  const maxScore = ranked[0]?.score || 1;
  const citations: CitationItem[] = ranked.slice(0, topK).map((item, idx) => ({
    index: idx + 1,
    chunkId: item.chunk.id,
    docId: item.chunk.docId,
    docTitle: item.chunk.docTitle,
    pageNumber: item.chunk.pageNumber,
    sectionTitle: item.chunk.sectionTitle,
    content: item.chunk.content,
    score: mode === "bm25" ? Number(((item.score / Math.max(maxScore, 0.0001)) * 100).toFixed(1)) : item.score,
    bm25Score: item.bm25Score,
    vectorScore: item.vectorScore,
    matchedTerms: item.matchedTerms,
  }));

  return {
    citations,
    mode,
    latencyMs: Date.now() - start,
  };
}
