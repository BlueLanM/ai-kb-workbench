import { NextRequest, NextResponse } from "next/server";
import { addDocumentRecord, listDocuments } from "@/lib/store";
import { parseRawText, parseUploadedBuffer } from "@/lib/parser";
import { chunkPages } from "@/lib/chunker";
import { fetchEmbeddings } from "@/lib/llm";
import { RuntimeLLMConfig } from "@/types/kb";

export const runtime = "nodejs";

export async function GET() {
  try {
    const documents = listDocuments();
    return NextResponse.json({ documents });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "读取文档列表失败" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") ?? "";
    let title = "";
    let fileName = "pasted-note.md";
    let format: "pdf" | "md" | "txt" = "md";
    let pages: Array<{ pageNumber: number; text: string }> = [];
    let chunkSize = 380;
    let chunkOverlap = 60;
    let runtimeConfig: RuntimeLLMConfig | undefined;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json({ error: "请上传有效的 PDF / MD / TXT 文件" }, { status: 400 });
      }
      if (file.size > 15 * 1024 * 1024) {
        return NextResponse.json({ error: "单文件大小请控制在 15MB 以内" }, { status: 400 });
      }
      fileName = file.name;
      title =
        String(formData.get("title") || "").trim() ||
        fileName.replace(/\.[^.]+$/, "");
      chunkSize = Number(formData.get("chunkSize") || 380);
      chunkOverlap = Number(formData.get("chunkOverlap") || 60);
      const rawCfg = formData.get("runtimeConfig");
      if (typeof rawCfg === "string" && rawCfg.trim()) {
        try {
          runtimeConfig = JSON.parse(rawCfg) as RuntimeLLMConfig;
        } catch {
          // ignore malformed optional runtime config
        }
      }

      const arrayBuffer = await file.arrayBuffer();
      const parsed = await parseUploadedBuffer(Buffer.from(arrayBuffer), fileName);
      format = parsed.format;
      pages = parsed.pages;
    } else {
      const body = (await req.json()) as {
        title?: string;
        text?: string;
        fileName?: string;
        chunkSize?: number;
        chunkOverlap?: number;
        runtimeConfig?: RuntimeLLMConfig;
      };
      if (!body.text?.trim()) {
        return NextResponse.json({ error: "文本内容不能为空" }, { status: 400 });
      }
      title = body.title?.trim() || "未命名知识文档";
      fileName = body.fileName?.trim() || `${title}.md`;
      format = "md";
      pages = parseRawText(body.text);
      chunkSize = Number(body.chunkSize || 380);
      chunkOverlap = Number(body.chunkOverlap || 60);
      runtimeConfig = body.runtimeConfig;
    }

    // Optional: compute dense embeddings if Embedding API key is configured
    const previewChunks = chunkPages("preview", title, pages, { chunkSize, chunkOverlap });
    const embeddings =
      previewChunks.length <= 80
        ? await fetchEmbeddings(
            previewChunks.map((c) => `${c.sectionTitle ?? ""}\n${c.content}`),
            runtimeConfig
          )
        : null;

    const record = addDocumentRecord({
      title,
      fileName,
      format,
      pages,
      chunkSize,
      chunkOverlap,
      embeddings: embeddings ?? undefined,
    });

    return NextResponse.json(record, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "文档解析入库失败" },
      { status: 500 }
    );
  }
}
