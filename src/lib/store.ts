import fs from "fs";
import path from "path";
import crypto from "crypto";
import { DocumentChunk, EvalCase, KBDocument } from "@/types/kb";
import { DEFAULT_EVAL_CASES, ParsedPage, SAMPLE_DOCUMENTS } from "@/lib/sample-docs";
import { chunkPages } from "@/lib/chunker";

interface StoreSchema {
  documents: KBDocument[];
  chunks: DocumentChunk[];
  evalCases: EvalCase[];
}

// Vercel Serverless 文件系统仅 /tmp 可写；本地开发继续持久化在项目 data/ 目录
const DATA_DIR = process.env.VERCEL
  ? path.join("/tmp", "ai-kb-data")
  : path.join(process.cwd(), "data");
const STORE_PATH = path.join(DATA_DIR, "store.json");

function createInitialStore(): StoreSchema {
  const documents: KBDocument[] = [];
  const chunks: DocumentChunk[] = [];

  for (const sample of SAMPLE_DOCUMENTS) {
    const docId = `sample-${crypto.createHash("md5").update(sample.fileName).digest("hex").slice(0, 8)}`;
    const docChunks = chunkPages(docId, sample.title, sample.pages, {
      chunkSize: 380,
      chunkOverlap: 60,
    });
    const fullText = sample.pages.map((p) => p.text).join("\n");
    documents.push({
      id: docId,
      title: sample.title,
      fileName: sample.fileName,
      format: sample.format,
      pageCount: sample.pages.length,
      chunkCount: docChunks.length,
      charCount: fullText.length,
      chunkSize: 380,
      chunkOverlap: 60,
      hasEmbeddings: false,
      uploadedAt: new Date().toISOString(),
      summaryPreview: fullText.replace(/[#*`]/g, "").replace(/\s+/g, " ").trim().slice(0, 110),
    });
    chunks.push(...docChunks);
  }

  return {
    documents,
    chunks,
    evalCases: DEFAULT_EVAL_CASES,
  };
}

function ensureStore(): StoreSchema {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(STORE_PATH)) {
      const initial = createInitialStore();
      fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), "utf-8");
      return initial;
    }
    const raw = fs.readFileSync(STORE_PATH, "utf-8");
    const parsed = JSON.parse(raw) as Partial<StoreSchema>;
    if (!Array.isArray(parsed.documents) || !Array.isArray(parsed.chunks)) {
      const initial = createInitialStore();
      fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), "utf-8");
      return initial;
    }
    return {
      documents: parsed.documents,
      chunks: parsed.chunks,
      evalCases: Array.isArray(parsed.evalCases) && parsed.evalCases.length > 0 ? parsed.evalCases : DEFAULT_EVAL_CASES,
    };
  } catch {
    return createInitialStore();
  }
}

function saveStore(store: StoreSchema): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), "utf-8");
}

export function listDocuments(): KBDocument[] {
  return ensureStore().documents.sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
}

export function listAllChunks(): DocumentChunk[] {
  return ensureStore().chunks;
}

export function getDocumentById(docId: string): { document: KBDocument; chunks: DocumentChunk[] } | null {
  const store = ensureStore();
  const document = store.documents.find((d) => d.id === docId);
  if (!document) return null;
  const chunks = store.chunks
    .filter((c) => c.docId === docId)
    .sort((a, b) => a.chunkIndex - b.chunkIndex);
  return { document, chunks };
}

export function addDocumentRecord(params: {
  title: string;
  fileName: string;
  format: "pdf" | "md" | "txt";
  pages: ParsedPage[];
  chunkSize: number;
  chunkOverlap: number;
  embeddings?: number[][];
}): { document: KBDocument; chunks: DocumentChunk[] } {
  const store = ensureStore();
  const docId = `doc-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`;
  const docChunks = chunkPages(docId, params.title, params.pages, {
    chunkSize: params.chunkSize,
    chunkOverlap: params.chunkOverlap,
  });

  let hasEmbeddings = false;
  if (params.embeddings && params.embeddings.length === docChunks.length && docChunks.length > 0) {
    hasEmbeddings = true;
    docChunks.forEach((c, idx) => {
      c.embedding = params.embeddings![idx];
    });
  }

  const fullText = params.pages.map((p) => p.text).join("\n");
  const document: KBDocument = {
    id: docId,
    title: params.title,
    fileName: params.fileName,
    format: params.format,
    pageCount: params.pages.length,
    chunkCount: docChunks.length,
    charCount: fullText.length,
    chunkSize: params.chunkSize,
    chunkOverlap: params.chunkOverlap,
    hasEmbeddings,
    uploadedAt: new Date().toISOString(),
    summaryPreview: fullText.replace(/[#*`]/g, "").replace(/\s+/g, " ").trim().slice(0, 110),
  };

  store.documents.unshift(document);
  store.chunks.push(...docChunks);
  saveStore(store);

  return { document, chunks: docChunks };
}

export function deleteDocumentRecord(docId: string): boolean {
  const store = ensureStore();
  const before = store.documents.length;
  store.documents = store.documents.filter((d) => d.id !== docId);
  if (store.documents.length === before) return false;
  store.chunks = store.chunks.filter((c) => c.docId !== docId);
  saveStore(store);
  return true;
}

export function listEvalCases(): EvalCase[] {
  return ensureStore().evalCases;
}

export function saveEvalCase(evalCase: Omit<EvalCase, "id">): EvalCase {
  const store = ensureStore();
  const created: EvalCase = {
    ...evalCase,
    id: `eval-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`,
  };
  store.evalCases.push(created);
  saveStore(store);
  return created;
}

export function deleteEvalCase(id: string): boolean {
  const store = ensureStore();
  const before = store.evalCases.length;
  store.evalCases = store.evalCases.filter((e) => e.id !== id);
  if (store.evalCases.length === before) return false;
  saveStore(store);
  return true;
}
