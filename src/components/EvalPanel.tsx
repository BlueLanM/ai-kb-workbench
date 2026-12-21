"use client";

import React from "react";
import {
  CheckCircle2,
  FlaskConical,
  Loader2,
  Play,
  Plus,
  Trash2,
  XCircle,
} from "lucide-react";
import {
  CitationItem,
  EvalCase,
  EvalCaseResult,
  EvalSummary,
  RuntimeLLMConfig,
} from "@/types/kb";

interface EvalPanelProps {
  runtimeConfig: RuntimeLLMConfig;
  onInspectCitations: (citations: CitationItem[], activeIndex?: number) => void;
}

export default function EvalPanel({
  runtimeConfig,
  onInspectCitations,
}: EvalPanelProps) {
  const [evalCases, setEvalCases] = React.useState<EvalCase[]>([]);
  const [summary, setSummary] = React.useState<EvalSummary | null>(null);
  const [topK, setTopK] = React.useState(3);
  const [running, setRunning] = React.useState(false);
  const [showAdd, setShowAdd] = React.useState(false);
  const [newQ, setNewQ] = React.useState("");
  const [newKws, setNewKws] = React.useState("");
  const [newDoc, setNewDoc] = React.useState("");

  const loadCases = React.useCallback(async () => {
    const res = await fetch("/api/eval");
    const data = await res.json();
    if (Array.isArray(data.evalCases)) setEvalCases(data.evalCases);
  }, []);

  React.useEffect(() => {
    loadCases();
  }, [loadCases]);

  const handleRun = async () => {
    setRunning(true);
    try {
      const res = await fetch("/api/eval", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "run", topK, runtimeConfig }),
      });
      const data = await res.json();
      if (res.ok) setSummary(data as EvalSummary);
    } finally {
      setRunning(false);
    }
  };

  const handleAddCase = async (e: React.FormEvent) => {
    e.preventDefault();
    const keywords = newKws
      .split(/[,，\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!newQ.trim() || keywords.length === 0) return;

    const res = await fetch("/api/eval", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "add",
        evalCase: {
          question: newQ.trim(),
          expectedKeywords: keywords,
          expectedDocTitle: newDoc.trim() || undefined,
        },
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setEvalCases(data.evalCases ?? []);
      setNewQ("");
      setNewKws("");
      setNewDoc("");
      setShowAdd(false);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await fetch("/api/eval", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete", id }),
    });
    if (res.ok) {
      const data = await res.json();
      setEvalCases(data.evalCases ?? []);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="border-b border-slate-200 bg-white px-5 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              RAG 检索评测基准（Hit@K / MRR / Latency）
            </h2>
            <p className="text-xs text-slate-500">
              量化评估当前切片策略与检索算法对业务标准问集的召回质量
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={topK}
              onChange={(e) => setTopK(Number(e.target.value))}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700"
            >
              <option value={1}>Top-1</option>
              <option value={3}>Top-3</option>
              <option value={5}>Top-5</option>
            </select>
            <button
              type="button"
              onClick={() => setShowAdd((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" />
              新增用例
            </button>
            <button
              type="button"
              onClick={handleRun}
              disabled={running || evalCases.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {running ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              运行评测（{evalCases.length} 题）
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {showAdd && (
          <form
            onSubmit={handleAddCase}
            className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-2.5 text-xs"
          >
            <div className="font-semibold text-indigo-900">添加自定义评测用例</div>
            <input
              type="text"
              required
              value={newQ}
              onChange={(e) => setNewQ(e.target.value)}
              placeholder="标准问题，例如：大促峰值超过预估150%时允许降级哪些功能？"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 focus:border-indigo-500 focus:outline-none"
            />
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                required
                value={newKws}
                onChange={(e) => setNewKws(e.target.value)}
                placeholder="期望命中关键词（逗号分隔，如：降级,动效,排行榜）"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 focus:border-indigo-500 focus:outline-none"
              />
              <input
                type="text"
                value={newDoc}
                onChange={(e) => setNewDoc(e.target.value)}
                placeholder="期望文档标题（可选）"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-slate-600"
              >
                取消
              </button>
              <button
                type="submit"
                className="rounded-lg bg-indigo-600 px-3 py-1 font-medium text-white hover:bg-indigo-700"
              >
                保存用例
              </button>
            </div>
          </form>
        )}

        {summary && (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-[11px] text-slate-500">Hit@{summary.topK} 召回命中率</div>
              <div className="mt-1 text-2xl font-bold text-indigo-600">{summary.hitRate}%</div>
              <div className="text-[11px] text-slate-500">
                {summary.hitCount} / {summary.totalCases} 命中
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-[11px] text-slate-500">MRR 平均倒数排名</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">{summary.mrr}</div>
              <div className="text-[11px] text-slate-500">越高越靠前（满分 1.0）</div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-[11px] text-slate-500">平均检索耗时</div>
              <div className="mt-1 text-2xl font-bold text-emerald-600">
                {summary.avgLatencyMs} <span className="text-xs font-normal">ms</span>
              </div>
              <div className="text-[11px] text-slate-500">纯检索层延迟</div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-[11px] text-slate-500">检索策略</div>
              <div className="mt-1 text-base font-bold text-slate-800">
                {summary.retrievalMode === "hybrid" ? "Hybrid RRF" : "BM25 中文"}
              </div>
              <div className="text-[11px] text-slate-500">
                {summary.retrievalMode === "hybrid"
                  ? "BM25 + Dense Embedding"
                  : "配置 Embedding 可升级混合检索"}
              </div>
            </div>
          </div>
        )}

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700">
            <FlaskConical className="h-3.5 w-3.5 text-indigo-600" />
            评测用例明细
          </div>
          <div className="divide-y divide-slate-100">
            {(summary ? summary.results : evalCases).map((item) => {
              const resItem: EvalCaseResult | null = "hitAtK" in item ? (item as EvalCaseResult) : null;
              return (
                <div
                  key={item.id}
                  className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 text-xs hover:bg-slate-50/70"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      {resItem ? (
                        resItem.hitAtK ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                        ) : (
                          <XCircle className="h-4 w-4 shrink-0 text-rose-500" />
                        )
                      ) : (
                        <span className="h-2 w-2 shrink-0 rounded-full bg-slate-300" />
                      )}
                      <span className="font-medium text-slate-900">{item.question}</span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 pl-6 text-[11px] text-slate-500">
                      {item.expectedDocTitle && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5">
                          期望文档：{item.expectedDocTitle}
                        </span>
                      )}
                      {item.expectedKeywords.map((kw) => {
                        const hit = resItem?.matchedKeywords.includes(kw);
                        return (
                          <span
                            key={kw}
                            className={`rounded px-1.5 py-0.5 ${
                              hit
                                ? "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {kw}
                          </span>
                        );
                      })}
                      {resItem && (
                        <span className="text-slate-400">
                          · Rank: {resItem.firstHitRank ?? "未命中"} · {resItem.latencyMs}ms
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {resItem && (
                      <button
                        type="button"
                        onClick={() => onInspectCitations(resItem.topCitations, resItem.firstHitRank ?? 1)}
                        className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100"
                      >
                        查看召回
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      title="删除用例"
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
