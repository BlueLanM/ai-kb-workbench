export type FileFormat = "pdf" | "md" | "txt";

export interface DocumentChunk {
  id: string;
  docId: string;
  docTitle: string;
  pageNumber: number;
  sectionTitle?: string;
  chunkIndex: number;
  content: string;
  charCount: number;
  embedding?: number[];
}

export interface KBDocument {
  id: string;
  title: string;
  fileName: string;
  format: FileFormat;
  pageCount: number;
  chunkCount: number;
  charCount: number;
  chunkSize: number;
  chunkOverlap: number;
  hasEmbeddings: boolean;
  uploadedAt: string;
  summaryPreview: string;
}

export interface CitationItem {
  index: number; // 1-based [1], [2]...
  chunkId: string;
  docId: string;
  docTitle: string;
  pageNumber: number;
  sectionTitle?: string;
  content: string;
  score: number;
  bm25Score: number;
  vectorScore?: number;
  matchedTerms: string[];
}

export type RetrievalMode = "bm25" | "hybrid";

export interface RetrievalResult {
  citations: CitationItem[];
  mode: RetrievalMode;
  latencyMs: number;
}

export interface RuntimeLLMConfig {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  embeddingBaseUrl?: string;
  embeddingApiKey?: string;
  embeddingModel?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: CitationItem[];
  mode?: "llm" | "local-extractive";
  retrievalMode?: RetrievalMode;
  model?: string;
  latencyMs?: number;
  ttftMs?: number;
  createdAt: string;
  error?: string;
}

export interface StructuredAnalysis {
  docTitle: string;
  mode: "llm" | "local-extractive";
  model?: string;
  summary: string;
  keyFacts: Array<{ fact: string; citations: number[] }>;
  risks: Array<{ risk: string; severity: "high" | "medium" | "low"; citations: number[] }>;
  actionItems: Array<{ action: string; owner?: string; citations: number[] }>;
  citations: CitationItem[];
  latencyMs: number;
}

export interface EvalCase {
  id: string;
  question: string;
  expectedDocTitle?: string;
  expectedKeywords: string[];
  description?: string;
}

export interface EvalCaseResult extends EvalCase {
  hitAtK: boolean;
  reciprocalRank: number;
  firstHitRank: number | null;
  matchedKeywords: string[];
  latencyMs: number;
  topCitations: CitationItem[];
}

export interface EvalSummary {
  topK: number;
  retrievalMode: RetrievalMode;
  totalCases: number;
  hitCount: number;
  hitRate: number;
  mrr: number;
  avgLatencyMs: number;
  results: EvalCaseResult[];
  evaluatedAt: string;
}

export interface ServerSettingsStatus {
  hasServerLLMKey: boolean;
  serverBaseUrl: string;
  serverModel: string;
  hasServerEmbeddingKey: boolean;
  serverEmbeddingModel: string;
}
