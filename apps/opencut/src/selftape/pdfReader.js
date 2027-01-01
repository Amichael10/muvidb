import * as pdfjsLib from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

/** Extract reading-order text from a digital PDF file completely client-side */
export async function extractTextFromPdf(file, { maxPages = 15 } = {}) {
  const buf = await file.arrayBuffer();
  const doc = await pdfjsLib.getDocument({ data: buf }).promise;
  const pageCount = Math.min(doc.numPages, maxPages);
  const pages = [];

  for (let p = 1; p <= pageCount; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    // Group items by approximate Y coordinate to preserve screenplay line breaks
    const rows = new Map();
    for (const item of content.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const y = Math.round(item.transform[5] / 4) * 4;
      const x = item.transform[4];
      if (!rows.has(y)) rows.set(y, []);
      rows.get(y).push({ x, text: item.str });
    }
    const sortedYs = Array.from(rows.keys()).sort((a, b) => b - a);
    const pageLines = sortedYs.map((y) =>
      rows
        .get(y)
        .sort((a, b) => a.x - b.x)
        .map((c) => c.text)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
    );
    pages.push(pageLines.join('\n'));
  }

  return {
    text: pages.join('\n\n').trim(),
    totalPages: doc.numPages,
    extractedPages: pageCount,
  };
}
