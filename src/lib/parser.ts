import { FileFormat } from "@/types/kb";
import { ParsedPage } from "@/lib/sample-docs";

export async function parseUploadedBuffer(
  buffer: Buffer,
  fileName: string
): Promise<{ format: FileFormat; pages: ParsedPage[] }> {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "txt";

  if (ext === "pdf") {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const { text } = await extractText(pdf, { mergePages: false });
    const pageTexts = Array.isArray(text) ? text : [String(text ?? "")];
    const pages: ParsedPage[] = pageTexts
      .map((pageText, idx) => ({
        pageNumber: idx + 1,
        text: pageText.trim(),
      }))
      .filter((p) => p.text.length > 0);

    if (pages.length === 0) {
      throw new Error("PDF 中未提取到可选中文本（可能是扫描件图片 PDF，请上传含文字层的 PDF 或 Markdown/TXT）");
    }
    return { format: "pdf", pages };
  }

  const rawText = buffer.toString("utf-8").replace(/^\uFEFF/, "").trim();
  if (!rawText) {
    throw new Error("文件内容为空");
  }

  const format: FileFormat = ext === "md" || ext === "markdown" ? "md" : "txt";
  // Split long plain text into logical ~2000-char virtual pages for clean page citations
  const pageSize = 2000;
  if (rawText.length <= pageSize) {
    return { format, pages: [{ pageNumber: 1, text: rawText }] };
  }

  const paragraphs = rawText.split(/\n{2,}/);
  const pages: ParsedPage[] = [];
  let current = "";
  let pageNumber = 1;

  for (const para of paragraphs) {
    if (current && (current + "\n\n" + para).length > pageSize) {
      pages.push({ pageNumber: pageNumber++, text: current.trim() });
      current = para;
    } else {
      current = current ? `${current}\n\n${para}` : para;
    }
  }
  if (current.trim()) {
    pages.push({ pageNumber, text: current.trim() });
  }

  return { format, pages };
}

export function parseRawText(text: string): ParsedPage[] {
  const cleaned = text.trim();
  if (!cleaned) throw new Error("文本内容不能为空");
  return [{ pageNumber: 1, text: cleaned }];
}
