"use client";

import React from "react";
import { KeyRound, Sparkles, X, ShieldCheck } from "lucide-react";
import { RuntimeLLMConfig, ServerSettingsStatus } from "@/types/kb";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  config: RuntimeLLMConfig;
  serverStatus: ServerSettingsStatus | null;
  onSave: (cfg: RuntimeLLMConfig) => void;
}

const PRESETS = [
  {
    name: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
  },
  {
    name: "通义千问 DashScope",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    model: "qwen-plus",
  },
  {
    name: "SiliconFlow",
    baseUrl: "https://api.siliconflow.cn/v1",
    model: "Qwen/Qwen2.5-7B-Instruct",
  },
  {
    name: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
  },
];

export default function SettingsModal({
  open,
  onClose,
  config,
  serverStatus,
  onSave,
}: SettingsModalProps) {
  const [draft, setDraft] = React.useState<RuntimeLLMConfig>(config);

  React.useEffect(() => {
    setDraft(config);
  }, [config, open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">模型与检索配置</h2>
              <p className="text-xs text-slate-500">支持任意 OpenAI 兼容协议接口</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[75vh] space-y-4 overflow-y-auto px-5 py-4 text-sm">
          <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <div>
              <strong>安全说明：</strong>此处填写的 API Key 仅存储在当前浏览器{" "}
              <code>sessionStorage</code>，关闭标签页自动清除，不会写入服务端磁盘。
              {serverStatus?.hasServerLLMKey && (
                <div className="mt-1 text-emerald-700">
                  ✓ 服务端 <code>.env.local</code> 已配置 Key（默认模型：{serverStatus.serverModel}），可留空直接使用。
                </div>
              )}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600">快捷预设</label>
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      baseUrl: p.baseUrl,
                      model: p.model,
                    }))
                  }
                  className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-slate-200 p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
              对话大模型（Chat Completions · SSE 流式）
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">Base URL</label>
              <input
                type="text"
                value={draft.baseUrl ?? ""}
                onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
                placeholder={serverStatus?.serverBaseUrl || "https://api.deepseek.com/v1"}
                className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-xs text-slate-500">Model</label>
                <input
                  type="text"
                  value={draft.model ?? ""}
                  onChange={(e) => setDraft({ ...draft, model: e.target.value })}
                  placeholder={serverStatus?.serverModel || "deepseek-chat"}
                  className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">API Key</label>
                <input
                  type="password"
                  value={draft.apiKey ?? ""}
                  onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                  placeholder="sk-..."
                  className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
              </div>
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
            <div className="text-xs font-semibold text-slate-700">
              向量嵌入模型（可选 · 开启 BM25 + 向量 RRF 混合检索）
            </div>
            <p className="text-[11px] text-slate-500">
              不填时自动使用纯本地 BM25 中文 bigram 检索；填写后对新上传文档生成向量并启用 RRF 融合排序。
            </p>
            <div>
              <label className="mb-1 block text-xs text-slate-500">Embedding Base URL（留空复用上方）</label>
              <input
                type="text"
                value={draft.embeddingBaseUrl ?? ""}
                onChange={(e) => setDraft({ ...draft, embeddingBaseUrl: e.target.value })}
                placeholder="https://api.openai.com/v1"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-xs text-slate-500">Embedding Model</label>
                <input
                  type="text"
                  value={draft.embeddingModel ?? ""}
                  onChange={(e) => setDraft({ ...draft, embeddingModel: e.target.value })}
                  placeholder={serverStatus?.serverEmbeddingModel || "text-embedding-3-small"}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">Embedding API Key</label>
                <input
                  type="password"
                  value={draft.embeddingApiKey ?? ""}
                  onChange={(e) => setDraft({ ...draft, embeddingApiKey: e.target.value })}
                  placeholder="sk-..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3.5">
          <button
            type="button"
            onClick={() => {
              const cleared: RuntimeLLMConfig = {};
              setDraft(cleared);
              onSave(cleared);
              onClose();
            }}
            className="text-xs text-slate-500 hover:text-rose-600"
          >
            清空浏览器配置
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              取消
            </button>
            <button
              type="button"
              onClick={() => {
                onSave(draft);
                onClose();
              }}
              className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
            >
              保存并应用
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
