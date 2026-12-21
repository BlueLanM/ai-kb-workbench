"use client";

import React from "react";
import {
  BookOpen,
  Bot,
  Database,
  Eye,
  FileText,
  FlaskConical,
  Layers,
  Loader2,
  MessageSquare,
  Send,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  ChatMessage,
  CitationItem,
  DocumentChunk,
  KBDocument,
  RuntimeLLMConfig,
  ServerSettingsStatus,
} from "@/types/kb";
import MessageMarkdown from "@/components/MessageMarkdown";
import SettingsModal from "@/components/SettingsModal";
import AnalyzePanel from "@/components/AnalyzePanel";
import EvalPanel from "@/components/EvalPanel";

type ActiveTab = "chat" | "analyze" | "eval";
type InspectorMode = "citations" | "chunks";

const SUGGESTED_QUESTIONS = [
  "抽奖接口弱网超时或报 5xx 时，前端应该怎么处理？",
  "大促异常刷单风控分为哪几个等级，各自怎么处置？",
  "积分商城与严选库存如何避免超卖？",
  "SCRM 平台的 P0 紧急预警要求多久内响应和推送？",
];

const SESSION_STORAGE_KEY = "ai_kb_workbench_runtime_llm_v1";

function highlightMatchedText(text: string, terms: string[]): React.ReactNode {
  const validTerms = Array.from(
    new Set(terms.filter((t) => t.trim().length >= 2))
  )
    .sort((a, b) => b.length - a.length)
    .slice(0, 8);

  if (validTerms.length === 0) return text;
  const escaped = validTerms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const regex = new RegExp(`(${escaped.join("|")})`, "gi");
  const parts = text.split(regex);
  return parts.map((part, i) =>
    validTerms.some((t) => t.toLowerCase() === part.toLowerCase()) ? (
      <mark key={i} className="rounded bg-amber-200/80 px-0.5 text-slate-900">
        {part}
      </mark>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    )
  );
}

export default function WorkbenchClient() {
  const [documents, setDocuments] = React.useState<KBDocument[]>([]);
  const [selectedDocIds, setSelectedDocIds] = React.useState<string[]>([]);
  const [loadingDocs, setLoadingDocs] = React.useState(true);

  const [activeTab, setActiveTab] = React.useState<ActiveTab>("chat");
  const [inspectorMode, setInspectorMode] = React.useState<InspectorMode>("citations");

  // Upload & chunking controls
  const [uploadTab, setUploadTab] = React.useState<"file" | "text">("file");
  const [uploading, setUploading] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const [pasteTitle, setPasteTitle] = React.useState("");
  const [pasteText, setPasteText] = React.useState("");
  const [showChunkCfg, setShowChunkCfg] = React.useState(false);
  const [chunkSize, setChunkSize] = React.useState(380);
  const [chunkOverlap, setChunkOverlap] = React.useState(60);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  // LLM runtime config
  const [serverStatus, setServerStatus] = React.useState<ServerSettingsStatus | null>(null);
  const [runtimeConfig, setRuntimeConfig] = React.useState<RuntimeLLMConfig>({});
  const [settingsOpen, setSettingsOpen] = React.useState(false);

  // Chat state
  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  const [input, setInput] = React.useState("");
  const [topK, setTopK] = React.useState(4);
  const [streaming, setStreaming] = React.useState(false);
  const abortRef = React.useRef<AbortController | null>(null);
  const chatEndRef = React.useRef<HTMLDivElement | null>(null);

  // Right Source Inspector state
  const [inspectedCitations, setInspectedCitations] = React.useState<CitationItem[]>([]);
  const [activeCitationIndex, setActiveCitationIndex] = React.useState<number | null>(null);
  const [previewDoc, setPreviewDoc] = React.useState<{ doc: KBDocument; chunks: DocumentChunk[] } | null>(null);
  const [loadingPreview, setLoadingPreview] = React.useState(false);
  const citationRefs = React.useRef<Record<number, HTMLDivElement | null>>({});

  // Initial load
  const fetchDocuments = React.useCallback(async () => {
    setLoadingDocs(true);
    try {
      const res = await fetch("/api/documents");
      const data = await res.json();
      if (Array.isArray(data.documents)) {
        setDocuments(data.documents);
      }
    } finally {
      setLoadingDocs(false);
    }
  }, []);

  React.useEffect(() => {
    fetchDocuments();
    fetch("/api/settings")
      .then((r) => r.json())
      .then((s) => setServerStatus(s))
      .catch(() => {});

    try {
      const saved = sessionStorage.getItem(SESSION_STORAGE_KEY);
      if (saved) setRuntimeConfig(JSON.parse(saved));
    } catch {
      // ignore storage errors
    }
  }, [fetchDocuments]);

  React.useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streaming]);

  React.useEffect(() => {
    if (inspectorMode === "citations" && activeCitationIndex != null) {
      const el = citationRefs.current[activeCitationIndex];
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }
  }, [activeCitationIndex, inspectorMode, inspectedCitations]);

  const handleSaveConfig = (cfg: RuntimeLLMConfig) => {
    setRuntimeConfig(cfg);
    try {
      sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(cfg));
    } catch {
      // ignore
    }
  };

  const hasAnyLLMKey = Boolean(runtimeConfig.apiKey?.trim() || serverStatus?.hasServerLLMKey);
  const activeModelLabel =
    runtimeConfig.apiKey?.trim()
      ? runtimeConfig.model || "自定义 LLM"
      : serverStatus?.hasServerLLMKey
      ? serverStatus.serverModel
      : "本地 BM25 模式";

  // Document upload handlers
  const handleFileUpload = async (file: File) => {
    setUploading(true);
    setUploadError(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("chunkSize", String(chunkSize));
      formData.append("chunkOverlap", String(chunkOverlap));
      if (runtimeConfig.embeddingApiKey) {
        formData.append("runtimeConfig", JSON.stringify(runtimeConfig));
      }
      const res = await fetch("/api/documents", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "上传解析失败");
      await fetchDocuments();
      if (data.document && Array.isArray(data.chunks)) {
        setPreviewDoc({ doc: data.document, chunks: data.chunks });
        setInspectorMode("chunks");
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "上传失败");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteText.trim()) return;
    setUploading(true);
    setUploadError(null);
    try {
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: pasteTitle.trim() || "粘贴文档片段",
          text: pasteText.trim(),
          chunkSize,
          chunkOverlap,
          runtimeConfig,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "入库失败");
      setPasteTitle("");
      setPasteText("");
      await fetchDocuments();
      if (data.document && Array.isArray(data.chunks)) {
        setPreviewDoc({ doc: data.document, chunks: data.chunks });
        setInspectorMode("chunks");
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "入库失败");
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteDoc = async (docId: string) => {
    const res = await fetch(`/api/documents/${docId}`, { method: "DELETE" });
    if (res.ok) {
      setDocuments((prev) => prev.filter((d) => d.id !== docId));
      setSelectedDocIds((prev) => prev.filter((id) => id !== docId));
      if (previewDoc?.doc.id === docId) setPreviewDoc(null);
    }
  };

  const handlePreviewDoc = async (doc: KBDocument) => {
    setInspectorMode("chunks");
    setLoadingPreview(true);
    try {
      const res = await fetch(`/api/documents/${doc.id}`);
      const data = await res.json();
      if (res.ok) setPreviewDoc({ doc: data.document, chunks: data.chunks });
    } finally {
      setLoadingPreview(false);
    }
  };

  const toggleSelectDoc = (docId: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  };

  const handleInspectCitations = (citations: CitationItem[], activeIndex?: number) => {
    setInspectedCitations(citations);
    setInspectorMode("citations");
    if (activeIndex != null) {
      setActiveCitationIndex(activeIndex);
    } else if (citations.length > 0) {
      setActiveCitationIndex(citations[0].index);
    }
  };

  // SSE Streaming Chat Handler
  const handleSend = async (customQuestion?: string) => {
    const question = (customQuestion ?? input).trim();
    if (!question || streaming) return;

    setActiveTab("chat");
    setInput("");
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: question,
      createdAt: new Date().toISOString(),
    };
    const assistantId = `a-${Date.now()}`;
    const assistantMsg: ChatMessage = {
      id: assistantId,
      role: "assistant",
      content: "",
      createdAt: new Date().toISOString(),
    };

    const history = messages
      .filter((m) => !m.error && m.content)
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          question,
          docIds: selectedDocIds.length > 0 ? selectedDocIds : undefined,
          topK,
          history,
          runtimeConfig,
        }),
      });

      if (!res.ok || !res.body) {
        throw new Error(`请求失败 (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split("\n\n");
        buffer = frames.pop() ?? "";

        for (const frame of frames) {
          const lines = frame.split("\n");
          let eventType = "message";
          let dataRaw = "";
          for (const line of lines) {
            if (line.startsWith("event:")) eventType = line.slice(6).trim();
            if (line.startsWith("data:")) dataRaw += line.slice(5).trim();
          }
          if (!dataRaw) continue;
          const payload = JSON.parse(dataRaw);

          if (eventType === "meta") {
            const cites = (payload.citations ?? []) as CitationItem[];
            setInspectedCitations(cites);
            setInspectorMode("citations");
            setActiveCitationIndex(cites[0]?.index ?? null);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      citations: cites,
                      mode: payload.mode,
                      retrievalMode: payload.retrievalMode,
                      model: payload.model,
                    }
                  : m
              )
            );
          } else if (eventType === "delta") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      content: m.content + (payload.text ?? ""),
                      ttftMs: payload.ttftMs ?? m.ttftMs,
                    }
                  : m
              )
            );
          } else if (eventType === "done") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      latencyMs: payload.totalLatencyMs,
                      ttftMs: payload.ttftMs ?? m.ttftMs,
                    }
                  : m
              )
            );
          } else if (eventType === "error") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      error: payload.message || "生成失败",
                    }
                  : m
              )
            );
          }
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  error: err instanceof Error ? err.message : "网络请求中断",
                }
              : m
          )
        );
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
    setStreaming(false);
  };

  const totalChunks = documents.reduce((acc, d) => acc + d.chunkCount, 0);

  return (
    <div className="flex h-screen flex-col bg-slate-50">
      {/* Top Header */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <BookOpen className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold text-slate-900">AI 知识库溯源工作台</h1>
              <span className="hidden rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 sm:inline">
                Hybrid RAG · SSE · Citations · Eval
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              {documents.length} 篇文档 · {totalChunks} 个切片 · 支持 PDF / Markdown / TXT
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
              hasAnyLLMKey
                ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                : "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                hasAnyLLMKey ? "bg-emerald-500" : "bg-amber-500"
              }`}
            />
            {activeModelLabel}
            <Settings2 className="h-3.5 w-3.5 opacity-75" />
          </button>
        </div>
      </header>

      {/* Main 3-Pane Body */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Sidebar: Knowledge Base Docs & Upload */}
        <aside className="hidden w-[290px] shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
          <div className="border-b border-slate-200 p-3.5">
            <div className="mb-2.5 flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <Database className="h-3.5 w-3.5 text-indigo-600" />
                知识库入库
              </div>
              <button
                type="button"
                onClick={() => setShowChunkCfg((v) => !v)}
                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] ${
                  showChunkCfg ? "bg-indigo-50 text-indigo-700" : "text-slate-500 hover:bg-slate-100"
                }`}
              >
                <SlidersHorizontal className="h-3 w-3" />
                切片参数
              </button>
            </div>

            {showChunkCfg && (
              <div className="mb-2.5 grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2 text-[11px]">
                <div>
                  <label className="text-slate-500">Chunk 大小</label>
                  <input
                    type="number"
                    min={120}
                    max={2000}
                    step={20}
                    value={chunkSize}
                    onChange={(e) => setChunkSize(Number(e.target.value))}
                    className="mt-0.5 w-full rounded border border-slate-200 bg-white px-2 py-0.5"
                  />
                </div>
                <div>
                  <label className="text-slate-500">Overlap 重叠</label>
                  <input
                    type="number"
                    min={0}
                    max={400}
                    step={10}
                    value={chunkOverlap}
                    onChange={(e) => setChunkOverlap(Number(e.target.value))}
                    className="mt-0.5 w-full rounded border border-slate-200 bg-white px-2 py-0.5"
                  />
                </div>
              </div>
            )}

            <div className="mb-2 flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-medium">
              <button
                type="button"
                onClick={() => setUploadTab("file")}
                className={`flex-1 rounded-md py-1 transition-colors ${
                  uploadTab === "file" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
                }`}
              >
                上传文件
              </button>
              <button
                type="button"
                onClick={() => setUploadTab("text")}
                className={`flex-1 rounded-md py-1 transition-colors ${
                  uploadTab === "text" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
                }`}
              >
                粘贴文本
              </button>
            </div>

            {uploadTab === "file" ? (
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.md,.markdown,.txt"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileUpload(f);
                  }}
                />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-3 py-4 text-center transition-colors hover:border-indigo-400 hover:bg-indigo-50/40 disabled:opacity-60"
                >
                  {uploading ? (
                    <Loader2 className="mb-1 h-5 w-5 animate-spin text-indigo-600" />
                  ) : (
                    <Upload className="mb-1 h-5 w-5 text-indigo-500" />
                  )}
                  <span className="text-xs font-medium text-slate-700">
                    {uploading ? "正在解析切片…" : "点击上传 PDF / MD / TXT"}
                  </span>
                  <span className="mt-0.5 text-[10px] text-slate-400">
                    自动按页解析并保留章节元信息
                  </span>
                </button>
              </div>
            ) : (
              <form onSubmit={handleTextSubmit} className="space-y-1.5 text-xs">
                <input
                  type="text"
                  value={pasteTitle}
                  onChange={(e) => setPasteTitle(e.target.value)}
                  placeholder="文档标题（可选）"
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] focus:border-indigo-500 focus:outline-none"
                />
                <textarea
                  rows={3}
                  required
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder="粘贴 Markdown / 规范文档内容…"
                  className="w-full resize-none rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={uploading}
                  className="w-full rounded-lg bg-indigo-600 py-1.5 text-[11px] font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {uploading ? "入库中…" : "切片并加入知识库"}
                </button>
              </form>
            )}

            {uploadError && (
              <div className="mt-2 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700">
                {uploadError}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between px-3.5 py-2 text-[11px] text-slate-500">
            <span>
              文档列表（{selectedDocIds.length > 0 ? `已筛选 ${selectedDocIds.length}` : "默认全部检索"}）
            </span>
            {selectedDocIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedDocIds([])}
                className="text-indigo-600 hover:underline"
              >
                清空
              </button>
            )}
          </div>

          <div className="flex-1 space-y-2 overflow-y-auto px-3 pb-3">
            {loadingDocs ? (
              <div className="flex justify-center py-8 text-xs text-slate-400">
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> 加载中…
              </div>
            ) : documents.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">暂无文档，请先上传</div>
            ) : (
              documents.map((doc) => {
                const checked = selectedDocIds.includes(doc.id);
                return (
                  <div
                    key={doc.id}
                    className={`rounded-xl border p-2.5 transition-colors ${
                      checked
                        ? "border-indigo-300 bg-indigo-50/40"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelectDoc(doc.id)}
                        title="勾选后仅在该文档范围内检索"
                        className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold text-slate-800" title={doc.title}>
                          {doc.title}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px] text-slate-500">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 uppercase font-medium">
                            {doc.format}
                          </span>
                          <span>{doc.pageCount} 页</span>
                          <span>· {doc.chunkCount} 切片</span>
                          {doc.hasEmbeddings && (
                            <span className="rounded bg-emerald-50 px-1 py-0.5 text-emerald-700">
                              Vector
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="mt-2 flex items-center justify-end gap-1 border-t border-slate-100 pt-1.5">
                      <button
                        type="button"
                        onClick={() => handlePreviewDoc(doc)}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-100 hover:text-indigo-700"
                      >
                        <Eye className="h-3 w-3" />
                        切片
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteDoc(doc.id)}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3 w-3" />
                        删除
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Center Main Workspace */}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-slate-50">
          {/* Tabs Bar */}
          <div className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4">
            <div className="flex gap-1">
              {[
                { id: "chat" as const, label: "智能问答与溯源", icon: MessageSquare },
                { id: "analyze" as const, label: "结构化输出", icon: Sparkles },
                { id: "eval" as const, label: "检索评测 (Eval)", icon: FlaskConical },
              ].map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-medium transition-colors ${
                      active
                        ? "border-indigo-600 text-indigo-700"
                        : "border-transparent text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>
            {activeTab === "chat" && messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setInspectedCitations([]);
                }}
                className="text-[11px] text-slate-500 hover:text-rose-600"
              >
                清空对话
              </button>
            )}
          </div>

          {activeTab === "chat" && (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex-1 overflow-y-auto px-5 py-4">
                {messages.length === 0 ? (
                  <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center text-center">
                    <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
                      <Bot className="h-6 w-6" />
                    </div>
                    <h2 className="text-base font-semibold text-slate-900">
                      基于企业私有知识库的实时溯源问答
                    </h2>
                    <p className="mt-1.5 max-w-lg text-xs leading-relaxed text-slate-500">
                      已预置两份示例业务文档（《游戏运营大促活动风控与抽奖规范》《电商SCRM平台违规预警与处置手册》）。
                      每个回答均附带可点击的 <code>[1]</code> <code>[2]</code> 原文引用，右侧面板实时定位高亮切片。
                    </p>
                    <div className="mt-5 grid w-full grid-cols-1 gap-2 sm:grid-cols-2">
                      {SUGGESTED_QUESTIONS.map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => handleSend(q)}
                          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left text-xs text-slate-700 transition-all hover:border-indigo-300 hover:bg-indigo-50/40 hover:text-indigo-800"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="mx-auto max-w-3xl space-y-4">
                    {messages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                      >
                        {msg.role === "user" ? (
                          <div className="max-w-[82%] rounded-2xl rounded-tr-sm bg-indigo-600 px-4 py-2.5 text-sm text-white shadow-sm">
                            {msg.content}
                          </div>
                        ) : (
                          <div className="w-full rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2 text-[11px] text-slate-500">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                                  <Bot className="h-3.5 w-3.5 text-indigo-600" />
                                  {msg.mode === "llm" ? msg.model : "本地 BM25 溯源"}
                                </span>
                                {msg.retrievalMode && (
                                  <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700">
                                    {msg.retrievalMode === "hybrid" ? "Hybrid RRF" : "BM25"}
                                  </span>
                                )}
                                {msg.ttftMs != null && (
                                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px]">
                                    TTFT {msg.ttftMs}ms
                                  </span>
                                )}
                                {msg.latencyMs != null && (
                                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px]">
                                    总计 {msg.latencyMs}ms
                                  </span>
                                )}
                              </div>
                              {msg.citations && msg.citations.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => handleInspectCitations(msg.citations!)}
                                  className="text-[11px] font-medium text-indigo-600 hover:underline"
                                >
                                  查看全部 {msg.citations.length} 条引用 →
                                </button>
                              )}
                            </div>

                            {msg.error ? (
                              <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                                {msg.error}
                              </div>
                            ) : msg.content ? (
                              <MessageMarkdown
                                content={msg.content}
                                activeCitationIndex={activeCitationIndex}
                                onCitationClick={(idx) => {
                                  if (msg.citations) {
                                    handleInspectCitations(msg.citations, idx);
                                  }
                                }}
                              />
                            ) : (
                              <div className="flex items-center gap-2 text-xs text-slate-400">
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                正在检索知识库并建立流式连接…
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                    <div ref={chatEndRef} />
                  </div>
                )}
              </div>

              {/* Input Box */}
              <div className="shrink-0 border-t border-slate-200 bg-white px-5 py-3">
                <div className="mx-auto max-w-3xl">
                  <div className="flex items-end gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 focus-within:border-indigo-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-indigo-100">
                    <textarea
                      rows={2}
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          handleSend();
                        }
                      }}
                      placeholder="输入问题，Enter 发送（Shift+Enter 换行）…"
                      className="flex-1 resize-none bg-transparent text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none"
                    />
                    <div className="flex items-center gap-1.5 pb-0.5">
                      <select
                        value={topK}
                        onChange={(e) => setTopK(Number(e.target.value))}
                        title="召回切片数量 Top-K"
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600"
                      >
                        <option value={3}>Top-3</option>
                        <option value={4}>Top-4</option>
                        <option value={6}>Top-6</option>
                      </select>
                      {streaming ? (
                        <button
                          type="button"
                          onClick={handleStop}
                          className="inline-flex h-8 items-center gap-1 rounded-xl bg-rose-600 px-3 text-xs font-medium text-white hover:bg-rose-700"
                        >
                          <Square className="h-3 w-3 fill-current" />
                          停止
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!input.trim()}
                          onClick={() => handleSend()}
                          className="inline-flex h-8 items-center gap-1 rounded-xl bg-indigo-600 px-3.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-40"
                        >
                          <Send className="h-3.5 w-3.5" />
                          发送
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "analyze" && (
            <AnalyzePanel
              documents={documents}
              runtimeConfig={runtimeConfig}
              onInspectCitations={handleInspectCitations}
            />
          )}

          {activeTab === "eval" && (
            <EvalPanel
              runtimeConfig={runtimeConfig}
              onInspectCitations={handleInspectCitations}
            />
          )}
        </main>

        {/* Right Source Inspector Pane */}
        <aside className="hidden w-[340px] shrink-0 flex-col border-l border-slate-200 bg-white xl:flex">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 text-[11px] font-medium">
              <button
                type="button"
                onClick={() => setInspectorMode("citations")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 ${
                  inspectorMode === "citations"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-500"
                }`}
              >
                <FileText className="h-3 w-3" />
                原文溯源（{inspectedCitations.length}）
              </button>
              <button
                type="button"
                onClick={() => setInspectorMode("chunks")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 ${
                  inspectorMode === "chunks"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-500"
                }`}
              >
                <Layers className="h-3 w-3" />
                切片浏览
              </button>
            </div>
            {activeCitationIndex != null && inspectorMode === "citations" && (
              <button
                type="button"
                onClick={() => setActiveCitationIndex(null)}
                className="text-slate-400 hover:text-slate-600"
                title="取消高亮"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            {inspectorMode === "citations" ? (
              inspectedCitations.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center text-xs text-slate-400 px-4">
                  <FileText className="mb-2 h-8 w-8 text-slate-200" />
                  发起提问、生成结构化报告或运行评测后，命中的原文切片与高亮关键词将在这里展示。
                </div>
              ) : (
                inspectedCitations.map((c) => {
                  const isActive = activeCitationIndex === c.index;
                  return (
                    <div
                      key={`${c.chunkId}-${c.index}`}
                      ref={(el) => {
                        citationRefs.current[c.index] = el;
                      }}
                      onClick={() => setActiveCitationIndex(c.index)}
                      className={`cursor-pointer rounded-xl border p-3 text-xs transition-all ${
                        isActive
                          ? "border-indigo-500 bg-indigo-50/40 ring-2 ring-indigo-100"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <div className="mb-1.5 flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[11px] font-bold ${
                              isActive ? "bg-indigo-600 text-white" : "bg-slate-900 text-white"
                            }`}
                          >
                            {c.index}
                          </span>
                          <span className="truncate font-semibold text-slate-800" title={c.docTitle}>
                            {c.docTitle}
                          </span>
                        </div>
                        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                          P{c.pageNumber}
                        </span>
                      </div>

                      {c.sectionTitle && (
                        <div className="mb-1.5 text-[11px] font-medium text-indigo-700">
                          {c.sectionTitle}
                        </div>
                      )}

                      <p className="whitespace-pre-wrap leading-relaxed text-slate-700 text-[11.5px]">
                        {highlightMatchedText(c.content, c.matchedTerms)}
                      </p>

                      <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2 text-[10px] text-slate-500">
                        <span>得分 {c.score}</span>
                        <span>· BM25 {c.bm25Score}</span>
                        {c.vectorScore != null && <span>· Vec {c.vectorScore}</span>}
                      </div>
                    </div>
                  );
                })
              )
            ) : loadingPreview ? (
              <div className="flex items-center justify-center py-10 text-xs text-slate-400">
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> 读取切片…
              </div>
            ) : !previewDoc ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-xs text-slate-400 px-4">
                <Layers className="mb-2 h-8 w-8 text-slate-200" />
                点击左侧任意文档的「切片」按钮，可查看其分页切分结果与字符统计。
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="rounded-xl bg-slate-100 p-2.5 text-[11px] text-slate-700">
                  <div className="font-semibold text-slate-900">{previewDoc.doc.title}</div>
                  <div className="mt-0.5 text-slate-500">
                    {previewDoc.doc.pageCount} 页 · {previewDoc.chunks.length} 切片 · size={previewDoc.doc.chunkSize} / overlap={previewDoc.doc.chunkOverlap}
                  </div>
                </div>
                {previewDoc.chunks.map((chunk) => (
                  <div
                    key={chunk.id}
                    className="rounded-xl border border-slate-200 bg-white p-2.5 text-[11.5px]"
                  >
                    <div className="mb-1 flex items-center justify-between text-[10px] text-slate-500">
                      <span className="font-semibold text-slate-700">
                        Chunk #{chunk.chunkIndex + 1} · P{chunk.pageNumber}
                      </span>
                      <span>{chunk.charCount} 字</span>
                    </div>
                    {chunk.sectionTitle && (
                      <div className="mb-1 text-[10.5px] font-medium text-indigo-600">
                        {chunk.sectionTitle}
                      </div>
                    )}
                    <p className="whitespace-pre-wrap leading-relaxed text-slate-700">
                      {chunk.content}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        config={runtimeConfig}
        serverStatus={serverStatus}
        onSave={handleSaveConfig}
      />
    </div>
  );
}
