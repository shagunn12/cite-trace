declare module "pdf-parse/lib/pdf-parse.js" {
  type PdfData = { text: string; numpages: number; numrender: number; info: Record<string, unknown> };
  type PdfPageData = { getTextContent(options?: { normalizeWhitespace?: boolean; disableCombineTextItems?: boolean }): Promise<{ items: Array<{ str: string; transform: number[]; width: number }> }> };
  type PdfOptions = { pagerender?: (page: PdfPageData) => string | Promise<string> };
  function parse(buffer: Buffer, options?: PdfOptions): Promise<PdfData>;
  export default parse;
}
