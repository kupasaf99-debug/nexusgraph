/**
 * Client-side PDF text extraction (pdf.js), one string per page so claims can
 * carry exact page numbers. Loaded lazily to keep the main bundle small.
 */
export async function extractPdfPages(file: File, maxPages = 60): Promise<{ title: string; pages: string[] }> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, maxPages); i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    let text = "";
    for (const item of content.items) {
      if ("str" in item) text += item.str + (item.hasEOL ? "\n" : " ");
    }
    pages.push(text.replace(/[ \t]+/g, " ").trim());
  }
  const meta = await doc.getMetadata().catch(() => null);
  const info = meta?.info as { Title?: string } | undefined;
  return { title: info?.Title?.trim() || file.name.replace(/\.pdf$/i, ""), pages };
}
