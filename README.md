# AI 知识库文档问答与溯源工作台 (AI KB Workbench)

基于 **Next.js 14 (App Router) + React 18 + TypeScript + Tailwind CSS** 构建的企业级 **RAG（检索增强生成）全栈演示工作台**。支持开箱即用（内置两份真实业务示例文档 + 本地 BM25 混合检索溯源模式），也支持随时接入 **DeepSeek / 通义千问 DashScope / SiliconFlow / OpenAI** 等任意 OpenAI 兼容协议 API。

## 核心能力

- **多格式文档解析与可控切片**：支持上传 `.pdf`（按页提取文本）、`.md`、`.txt` 或直接粘贴文本；内置可调 `chunkSize` / `chunkOverlap` 的递归边界切片器，完整保留页码与章节标题元信息。
- **Hybrid Retrieval（BM25 + 向量 RRF 混合检索）**：内置面向中英文混合场景的 BM25（CJK bigram/trigram + ASCII 词元）检索引擎；配置 Embedding API 后自动生成稠密向量并启用 **Reciprocal Rank Fusion (RRF)** 融合排序。
- **SSE 流式对话与交互式原文溯源**：基于 Server-Sent Events（`meta` → `delta` → `done`）先推送召回来源再流式输出正文，支持 **TTFT / 总耗时监控**、`AbortController` 停止生成；点击回答中的 `[1]` `[2]` 引用徽章可在右侧面板**自动定位高亮原文切片与命中词**。
- **Structured Outputs（结构化输出）**：使用 **Zod Schema** 强校验将非结构化文档抽取为带引用编号的 JSON（核心摘要 / 关键事实 / 风险等级 / 责任待办），支持可视化卡片与原始 JSON 切换复制。
- **RAG 检索评测面板（Eval）**：内置标准问集评测器，支持自定义新增/删除用例，一键实时计算 **Hit@K 召回命中率**、**MRR 平均倒数排名** 与 **平均检索延迟**。
- **隐私友好**：无外部数据库强依赖，运行时通过弹窗填写的 API Key 仅存浏览器 `sessionStorage`，不落盘到服务端。

## 架构概览

```text
文档上传 (PDF / MD / TXT)
  └─> unpdf 按页解析 / 文本规范化
        └─> 递归边界切片 (chunkSize / overlap + sectionTitle / pageNumber)
              └─> 可选 Embedding 向量化 ─> data/store.json 持久化

用户提问 / 评测 / 结构化分析
  └─> 混合检索 (BM25 CJK-bigram + Optional Vector Cosine via RRF)
        ├─> /api/chat    : SSE 流式推送 (meta -> delta -> done) -> 前端 [n] 引用徽章高亮
        ├─> /api/analyze : json_object + Zod Schema 强校验结构化报告
        └─> /api/eval    : Hit@K / MRR / Latency 自动化召回基准评估
```

## 快速启动

```bash
# 1. 安装依赖
npm install

# 2. （可选）配置服务端大模型 Key
cp .env.example .env.local
# 填入 LLM_API_BASE_URL / LLM_API_KEY / LLM_MODEL

# 3. 启动开发环境
npm run dev
# 浏览器访问 http://localhost:3000
```

> 不配置 `.env.local` 也可以直接运行并演示完整流程！也可点击页面右上角 **「模型设置」** 在浏览器内临时填写 DeepSeek / 通义千问 / OpenAI 兼容 Key 立即启用真实流式生成。

## 生产构建与校验

```bash
npm run typecheck
npm run build
npm start
```

## 目录结构

```text
src/
├── app/
│   ├── api/
│   │   ├── documents/route.ts        # 上传解析入库 / 文档列表
│   │   ├── documents/[id]/route.ts   # 文档切片详情 / 删除
│   │   ├── chat/route.ts             # RAG 检索 + SSE 流式问答
│   │   ├── analyze/route.ts          # Structured Outputs 结构化提取
│   │   ├── eval/route.ts             # RAG Eval 基准评测
│   │   └── settings/route.ts         # 服务端环境变量状态
│   ├── globals.css
│   ├── layout.tsx
│   └── page.tsx
├── components/
│   ├── WorkbenchClient.tsx           # 三栏工作台主视图
│   ├── MessageMarkdown.tsx           # Markdown + 可点击 [n] 引用徽章
│   ├── AnalyzePanel.tsx              # 结构化分析面板
│   ├── EvalPanel.tsx                 # 检索评测面板
│   └── SettingsModal.tsx             # 运行时模型设置弹窗
├── lib/
│   ├── chunker.ts                    # 递归分片器（保留页码与标题）
│   ├── retriever.ts                  # BM25 + Cosine RRF 混合检索
│   ├── llm.ts                        # OpenAI 兼容 SSE / Zod / 本地兜底
│   ├── parser.ts                     # PDF/MD/TXT 解析器
│   ├── store.ts                      # JSON 持久化与示例种子
│   └── sample-docs.ts                # 示例知识库与默认评测集
└── types/kb.ts
```

## 面试高频可讲亮点

1. **为什么先发 `meta` 事件再推 `delta`？** —— 首屏立即把命中来源渲染给用户，降低大模型等待焦虑，同时解耦检索延迟与生成 TTFT。
2. **中文短词检索为什么用 bigram + trigram？** —— 纯空格分词对中文失效；不依赖重型 C++ 分词库的情况下，CJK bigram/trigram + ASCII 词元在工程复杂度和召回率之间取得很好平衡，同时通过 RRF 与稠密向量互补语义召回。
3. **如何防幻觉与保证溯源可信？** —— Prompt 严格限定仅依据参考片段作答并强制句末标 `[n]`；结构化输出通过 `response_format: json_object` + **Zod** 双重校验；无依据时允许拒答。
4. **后续生产化演进方向** —— 将 `store.json` 替换为 PostgreSQL + `pgvector`、接入 Reranker（如 BGE-Reranker）做二阶段精排、增加用户权限域（RBAC）检索前置过滤与异步解析队列。
