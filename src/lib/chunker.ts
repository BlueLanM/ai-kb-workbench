import { DocumentChunk } from "@/types/kb";
import { ParsedPage } from "@/lib/sample-docs";
import crypto from "crypto";

export interface ChunkOptions {
  chunkSize?: number;
  chunkOverlap?: number;
}

const DEFAULT_CHUNK_SIZE = 380;
const DEFAULT_CHUNK_OVERLAP = 60;

/**
 * Extract Markdown heading if present in text block for better citation context.
 */
function detectHeading(text: string): string | undefined {
  const match = text.match(/^(#{1,4})\s+(.+)$/m);
  if (match) return match[2].trim();
  return undefined;
}

/**
 * Recursive separator-based splitter preserving page numbers & section titles.
 * Tuned for mixed Chinese / English enterprise docs.
 */
export function chunkPages(
  docId: string,
  docTitle: string,
  pages: ParsedPage[],
  options: ChunkOptions = {}
): DocumentChunk[] {
  const chunkSize = Math.max(120, Math.min(2000, options.chunkSize ?? DEFAULT_CHUNK_SIZE));
  const chunkOverlap = Math.max(0, Math.min(Math.floor(chunkSize / 2), options.chunkOverlap ?? DEFAULT_CHUNK_OVERLAP));

  const chunks: DocumentChunk[] = [];
  let currentSection: string | undefined;
  let globalIndex = 0;

  for (const page of pages) {
    const normalized = page.text
      .replace(/\r\n/g, "\n")
      .replace(/[ \t]+\n/g, "\n")
      .trim();

    if (!normalized) continue;

    // Split first by paragraph / heading boundaries
    const paragraphs = normalized.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    let buffer = "";

    const pushChunk = (content: string) => {
      const cleaned = content.trim();
      if (!cleaned) return;
      const heading = detectHeading(cleaned);
      if (heading) currentSection = heading;
      chunks.push({
        id: `${docId}-c${globalIndex}-${crypto.randomBytes(2).toString("hex")}`,
        docId,
        docTitle,
        pageNumber: page.pageNumber,
        sectionTitle: currentSection,
        chunkIndex: globalIndex,
        content: cleaned,
        charCount: cleaned.length,
      });
      globalIndex += 1;
    };

    for (const para of paragraphs) {
      const heading = detectHeading(para);
      if (heading) {
        // Flush previous buffer on new major section if it's already meaningful
        if (buffer.length >= Math.min(120, chunkSize * 0.35)) {
          pushChunk(buffer);
          buffer = "";
        }
        currentSection = heading;
      }

      if ((buffer + "\n\n" + para).trim().length <= chunkSize) {
        buffer = buffer ? `${buffer}\n\n${para}` : para;
        continue;
      }

      if (buffer) {
        pushChunk(buffer);
        const tail = chunkOverlap > 0 ? buffer.slice(-chunkOverlap) : "";
        buffer = tail ? `${tail}\n\n${para}` : para;
      } else {
        buffer = para;
      }

      // If single paragraph still exceeds chunkSize, slice on Chinese/English sentence boundaries
      while (buffer.length > chunkSize) {
        const window = buffer.slice(0, chunkSize);
        let splitIdx = -1;
        const sentencePunct = ["。", "！", "？", "；", "\n", ". ", "! ", "? "];
        for (const p of sentencePunct) {
          const idx = window.lastIndexOf(p);
          if (idx > chunkSize * 0.45 && idx > splitIdx) {
            splitIdx = idx + p.length;
          }
        }
        if (splitIdx === -1) {
          splitIdx = chunkSize;
        }
        const piece = buffer.slice(0, splitIdx);
        pushChunk(piece);
        const nextStart = Math.max(splitIdx - chunkOverlap, 1);
        buffer = buffer.slice(nextStart).trim();
        if (buffer.length <= chunkOverlap && buffer.length < chunkSize) {
          break;
        }
      }
    }

    if (buffer.trim()) {
      pushChunk(buffer);
    }
  }

  return chunks;
}
