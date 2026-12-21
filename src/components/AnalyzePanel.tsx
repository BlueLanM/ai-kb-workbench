"use client";

import React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  Copy,
  FileText,
  Loader2,
  Sparkles,
} from "lucide-react";
import {
  CitationItem,
  KBDocument,
  RuntimeLLMConfig,
  StructuredAnalysis,
} from "@/types/kb";

interface AnalyzePanelProps {
  documents: KBDocument[];
  runtimeConfig: RuntimeLLMConfig;
  onInspectCitations: (citations: CitationItem[], activeIndex?: number) => void;
}

const SEVERITY_MAP = {
  high: { label: "高风险", className: "bg-rose-50 text-rose-700 ring-rose-200" },
  medium: { label: "中风险", className: "bg-amber-50 text-amber-700 ring-amber-200" },
  low: { label: "低风险", className: "bg-sky-50 text-sky-700 ring-sky-200" },
};

export default function AnalyzePanel({
  documents,
  runtimeConfig,
  onInspectCitations,
}: AnalyzePanelProps) {
  const [selectedDocId, setSelectedDocId] = React.useState<string>("");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<StructuredAnalysis | null>(null);
  const [showJson, setShowJson] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  const handleAnalyze = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          docId: selectedDocId || undefined,
          runtimeConfig,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "分析失败");
      setResult(data as StructuredAnalysis);
      onInspectCitations(data.citations ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "分析失败");
    } finally {
      setLoading(false);
    }
  };

  const renderCitationChips = (nums: number[]) => {
    if (!result) return null;
    return (
      <span className="ml-1.5 inline-flex flex-wrap gap-1">
        {nums.map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onInspectCitations(result.citations, n)}
            className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded bg-indigo-50 px-1 text-[11px] font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-200 hover:bg-indigo-600 hover:text-white"
          >
            {n}
          </button>
        ))}
      </span>
    );
  };

  const rawJsonPayload = result
    ? JSON.stringify(
        {
          docTitle: result.docTitle,
          summary: result.summary,
          keyFacts: result.keyFacts,
          risks: result.risks,
          actionItems: result.actionItems,
        },
        null,
        2
      )
    : "";

  const handleCopyJson = async () => {
    await navigator.clipboard.writeText(rawJsonPayload);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="border-b border-slate-200 bg-white px-5 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              结构化输出分析（Structured Outputs · Zod 校验）
            </h2>
            <p className="text-xs text-slate-500">
              将非结构化文档一键抽取为带原文引用的 JSON：摘要、关键事实、风险红线与执行待办
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={selectedDocId}
              onChange={(e) => setSelectedDocId(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="">全部知识库文档</option>
              {documents.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleAnalyze}
              disabled={loading || documents.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              生成结构化报告
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-5">
        {error && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
            {error}
          </div>
        )}

        {!result && !loading && (
          <div className="flex h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white text-center">
            <FileText className="mb-2 h-8 w-8 text-slate-300" />
            <p className="text-sm font-medium text-slate-700">选择文档并点击「生成结构化报告」</p>
            <p className="mt-1 max-w-md text-xs text-slate-500">
              未配置 API Key 时自动运行本地规则提取演示；配置 DeepSeek/Qwen/OpenAI Key 后启用 LLM{" "}
              <code>json_object</code> 模式 + Zod Schema 强校验输出。
            </p>
          </div>
        )}

        {loading && (
          <div className="flex h-64 flex-col items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
            正在抽取结构化 JSON 与原文引用映射…
          </div>
        )}

        {result && !loading && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-medium text-indigo-700 ring-1 ring-inset ring-indigo-200">
                  {result.mode === "llm" ? `LLM · ${result.model}` : "本地规则提取模式"}
                </span>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-600">
                  耗时 {result.latencyMs} ms
                </span>
                <span className="text-slate-500">目标：《{result.docTitle}》</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowJson((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50"
                >
                  <Code2 className="h-3.5 w-3.5" />
                  {showJson ? "可视化卡片" : "查看原始 JSON"}
                </button>
                <button
                  type="button"
                  onClick={handleCopyJson}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {copied ? "已复制" : "复制 JSON"}
                </button>
              </div>
            </div>

            {showJson ? (
              <pre className="overflow-x-auto rounded-2xl bg-slate-900 p-4 text-xs leading-relaxed text-slate-100">
                {rawJsonPayload}
              </pre>
            ) : (
              <>
                <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4">
                  <div className="mb-1 text-xs font-semibold text-indigo-900">核心摘要</div>
                  <p className="text-sm leading-relaxed text-slate-800">{result.summary}</p>
                </div>

                <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                  <div className="rounded-2xl border border-slate-200 bg-white p-4">
                    <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      关键事实（{result.keyFacts.length}）
                    </div>
                    <ul className="space-y-2 text-xs leading-relaxed text-slate-700">
                      {result.keyFacts.map((item, idx) => (
                        <li
                          key={idx}
                          className="rounded-lg bg-slate-50 px-3 py-2"
                        >
                          {item.fact}
                          {renderCitationChips(item.citations)}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-4">
                    <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                      <AlertTriangle className="h-4 w-4 text-rose-600" />
                      风险与合规红线（{result.risks.length}）
                    </div>
                    <ul className="space-y-2 text-xs leading-relaxed text-slate-700">
                      {result.risks.map((item, idx) => {
                        const sev = SEVERITY_MAP[item.severity] ?? SEVERITY_MAP.medium;
                        return (
                          <li
                            key={idx}
                            className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2"
                          >
                            <span
                              className={`mr-1.5 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${sev.className}`}
                            >
                              {sev.label}
                            </span>
                            {item.risk}
                            {renderCitationChips(item.citations)}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="mb-2.5 text-xs font-semibold text-slate-900">
                    可执行待办与责任分工（{result.actionItems.length}）
                  </div>
                  <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                    {result.actionItems.map((item, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs text-slate-700"
                      >
                        <div className="mb-1 flex items-center justify-between">
                          <span className="rounded bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 ring-1 ring-slate-200">
                            责任方：{item.owner || "待指定"}
                          </span>
                          {renderCitationChips(item.citations)}
                        </div>
                        <p className="leading-relaxed">{item.action}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
