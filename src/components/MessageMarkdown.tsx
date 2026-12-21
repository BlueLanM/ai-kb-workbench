"use client";

import React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface MessageMarkdownProps {
  content: string;
  onCitationClick?: (index: number) => void;
  activeCitationIndex?: number | null;
}

/**
 * Splits inline text nodes containing `[1]` / `[2]` citations into interactive badges.
 */
function renderChildrenWithCitations(
  children: React.ReactNode,
  onCitationClick?: (index: number) => void,
  activeCitationIndex?: number | null
): React.ReactNode {
  return React.Children.map(children, (child) => {
    if (typeof child !== "string") return child;
    const parts = child.split(/(\[\d+\])/g);
    return parts.map((part, i) => {
      const match = part.match(/^\[(\d+)\]$/);
      if (!match) return <React.Fragment key={i}>{part}</React.Fragment>;
      const num = Number(match[1]);
      const isActive = activeCitationIndex === num;
      return (
        <button
          key={i}
          type="button"
          onClick={() => onCitationClick?.(num)}
          title={`点击定位并高亮原文引用 [${num}]`}
          className={`mx-0.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded px-1 align-middle text-[11px] font-semibold transition-colors ${
            isActive
              ? "bg-indigo-600 text-white shadow-sm"
              : "bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-200 hover:bg-indigo-600 hover:text-white"
          }`}
        >
          {num}
        </button>
      );
    });
  });
}

export default function MessageMarkdown({
  content,
  onCitationClick,
  activeCitationIndex,
}: MessageMarkdownProps) {
  return (
    <div className="citation-prose text-sm text-slate-800">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          p: ({ children }) => (
            <p>{renderChildrenWithCitations(children, onCitationClick, activeCitationIndex)}</p>
          ),
          li: ({ children }) => (
            <li>{renderChildrenWithCitations(children, onCitationClick, activeCitationIndex)}</li>
          ),
          td: ({ children }) => (
            <td>{renderChildrenWithCitations(children, onCitationClick, activeCitationIndex)}</td>
          ),
          strong: ({ children }) => (
            <strong className="font-semibold text-slate-900">
              {renderChildrenWithCitations(children, onCitationClick, activeCitationIndex)}
            </strong>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
