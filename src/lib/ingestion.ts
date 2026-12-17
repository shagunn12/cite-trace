import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import pdf from "pdf-parse/lib/pdf-parse.js";
import mammoth from "mammoth";

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  md: "text/markdown",
  txt: "text/plain",
};

export type ExtractedPage = { page: number | null; text: string };
export type TextChunk = { index: number; text: string; pageStart: number | null; pageEnd: number | null; headingPath: string[]; charStart: number; charEnd: number };
export type CleanedText = { pages: ExtractedPage[]; metrics: { sourceCharacters: number; cleanedCharacters: number; removedCharacters: number; blankPages: number; cleaningVersion: string } };

export function getFileType(filename: string) {
  const extension = filename.split(".").pop()?.toLowerCase() ?? "";
  return MIME_BY_EXTENSION[extension] ? { extension, mediaType: MIME_BY_EXTENSION[extension] } : null;
}

export async function verifyAndExtract(buffer: Buffer, extension: string): Promise<ExtractedPage[]> {
  if (extension === "pdf") {
    if (buffer.subarray(0, 5).toString() !== "%PDF-") throw new Error("INVALID_FILE");
    const pageTexts: string[] = [];
    const data = await pdf(buffer, {
      pagerender: async (pageData) => {
        const content = await pageData.getTextContent({ normalizeWhitespace: true, disableCombineTextItems: false });
        let lastY: number | undefined;
        let lastRight: number | undefined;
        let text = "";
        for (const item of content.items) {
          const x = item.transform[4];
          const y = item.transform[5];
          if (lastY === undefined) text += item.str;
          else if (Math.abs(lastY - y) > 1.5) text += `\n${item.str}`;
          else if (lastRight !== undefined && x - lastRight > 1.5) text += `${x - lastRight > 36 ? "\n" : " "}${item.str}`;
          else text += item.str;
          lastY = y;
          lastRight = x + item.width;
        }
        pageTexts.push(text);
        return text;
      },
    });
    const pages = Array.from({ length: data.numpages }, (_, i) => ({ page: i + 1, text: pageTexts[i] ?? "" }));
    if (!pages.some((page) => normalizeText(page.text))) throw new Error("NO_EXTRACTABLE_TEXT");
    return pages;
  }
  if (extension === "docx") {
    if (buffer.length < 4 || buffer.subarray(0, 2).toString() !== "PK") throw new Error("INVALID_FILE");
    const { value } = await mammoth.extractRawText({ buffer });
    if (!normalizeText(value)) throw new Error("NO_EXTRACTABLE_TEXT");
    return [{ page: null, text: value }];
  }
  const text = buffer.toString("utf8");
  if (text.includes("\u0000") || !Buffer.from(text, "utf8").equals(buffer)) throw new Error("INVALID_FILE");
  if (!normalizeText(text)) throw new Error("NO_EXTRACTABLE_TEXT");
  return [{ page: null, text }];
}

export function cleanExtractedPages(sourcePages: ExtractedPage[]): CleanedText {
  const sourceCharacters = sourcePages.reduce((total, page) => total + page.text.length, 0);
  const pages = sourcePages.map(({ page, text }) => ({ page, text: normalizeText(text) }));
  const cleanedCharacters = pages.reduce((total, page) => total + page.text.length, 0);
  return {
    pages,
    metrics: {
      sourceCharacters,
      cleanedCharacters,
      removedCharacters: Math.max(0, sourceCharacters - cleanedCharacters),
      blankPages: pages.filter((page) => !page.text).length,
      cleaningVersion: "unicode-whitespace-dehyphen-v1",
    },
  };
}

function normalizeText(value: string) {
  return value.normalize("NFKC")
    .replace(/\u0000/g, " ")
    .replace(/[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
    .replace(/\r\n?/g, "\n")
    .replace(/([\p{L}]{2,})-\n(?=[\p{Ll}])/gu, "$1")
    .replace(/[\t\u00a0 ]+/g, " ")
    .replace(/\n[ ]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function chunkPages(pages: ExtractedPage[]): TextChunk[] {
  const maxChars = 3200; // approximately 800 tokens
  const overlap = 480; // approximately 120 tokens
  const chunks: TextChunk[] = [];
  let globalOffset = 0;
  for (const page of pages) {
    const text = page.text;
    const headings: Array<{ offset: number; title: string; level: number }> = [];
    for (const match of text.matchAll(/^\s*(#{1,6})\s+(.+?)\s*#*\s*$/gm)) headings.push({ offset: match.index ?? 0, title: match[2], level: match[1].length });
    let start = 0;
    while (start < text.length) {
      const end = findChunkEnd(text, start, Math.min(start + maxChars, text.length), start + maxChars * 0.6);
      const chunkText = text.slice(start, end).trim();
      if (chunkText) {
        const headingPath: string[] = [];
        for (const heading of headings) {
          if (heading.offset > start) break;
          headingPath[heading.level - 1] = heading.title;
        }
        chunks.push({ index: chunks.length, text: chunkText, pageStart: page.page, pageEnd: page.page, headingPath: headingPath.filter(Boolean), charStart: globalOffset + start, charEnd: globalOffset + end });
      }
      if (end >= text.length) break;
      start = alignChunkStart(text, Math.max(start + 1, end - overlap), end);
    }
    globalOffset += text.length + 1;
  }
  return chunks;
}

function findChunkEnd(text: string, start: number, targetEnd: number, minimumEnd: number) {
  if (targetEnd >= text.length) return text.length;
  const paragraph = text.lastIndexOf("\n\n", targetEnd);
  if (paragraph >= minimumEnd) return paragraph + 2;
  const line = text.lastIndexOf("\n", targetEnd);
  if (line >= minimumEnd) return line + 1;
  const prefix = text.slice(start, targetEnd);
  const sentenceMatches = [...prefix.matchAll(/[.!?][\"'”’)]?\s+/g)];
  const sentence = sentenceMatches.at(-1);
  if (sentence?.index !== undefined && start + sentence.index >= minimumEnd) return start + sentence.index + sentence[0].trimEnd().length;
  const word = text.lastIndexOf(" ", targetEnd);
  if (word >= minimumEnd) return word;
  const nextWordEnd = text.indexOf(" ", targetEnd);
  return nextWordEnd >= 0 ? nextWordEnd : text.length;
}

function alignChunkStart(text: string, target: number, previousEnd: number) {
  let start = Math.min(target, text.length);
  while (start > 0 && start < previousEnd && !/\s/.test(text[start - 1])) start--;
  while (start < previousEnd && /\s/.test(text[start])) start++;
  return start;
}

export async function storeOriginal(ownerId: string, documentId: string, filename: string, bytes: Buffer) {
  const root = path.join(process.cwd(), ".local-storage");
  const objectKey = `${createHash("sha256").update(ownerId).digest("hex").slice(0, 24)}/${documentId}/${randomUUID()}-${path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, "_")}`;
  const destination = path.resolve(root, objectKey);
  if (!destination.startsWith(`${root}${path.sep}`)) throw new Error("INVALID_STORAGE_PATH");
  await mkdir(path.dirname(destination), { recursive: true, mode: 0o700 });
  await writeFile(destination, bytes, { flag: "wx", mode: 0o600 });
  return { objectKey, absolutePath: destination };
}

export function safeDisplayName(name: string) {
  return path.basename(name).replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 180) || "document";
}
