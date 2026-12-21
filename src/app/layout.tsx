import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AI 知识库文档问答与溯源工作台",
  description:
    "基于 Next.js 14 + React 18 + TypeScript 的全栈 RAG 工作台：支持 PDF/MD/TXT 切片入库、BM25/向量混合检索、SSE 流式对话、原文引用溯源高亮、Structured Outputs 与检索评测。",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN">
      <body className="antialiased overflow-hidden">{children}</body>
    </html>
  );
}
