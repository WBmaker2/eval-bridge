export interface PdfExtractionResult {
  text: string;
  pageCount: number;
  paragraphCount: number;
  isLikelyScanned: boolean;
}

let workerInitialized = false;

/**
 * Extracts text from a PDF file entirely in the browser using lazy-loaded `pdfjs-dist`
 * so department reflection PDFs pass through client-side Zero-PII redaction before Gemini API calls.
 * If extracted text is nearly empty (scanned image PDF), flags `isLikelyScanned: true`.
 */
export async function extractPdfTextClientSide(
  input: ArrayBuffer | Uint8Array,
): Promise<PdfExtractionResult> {
  const pdfjs = await import('pdfjs-dist');

  if (!workerInitialized && typeof window !== 'undefined') {
    try {
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        'pdfjs-dist/build/pdf.worker.min.mjs',
        import.meta.url,
      ).toString();
    } catch {
      // Graceful fallback when running in non-bundled environments
    }
    workerInitialized = true;
  }

  const data = input instanceof Uint8Array ? input : new Uint8Array(input);
  const loadingTask = pdfjs.getDocument({
    data,
    useWorkerFetch: false,
    disableFontFace: true,
  });

  const pdfDoc = await loadingTask.promise;
  const pageCount = pdfDoc.numPages;
  const pageTexts: string[] = [];

  for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
    const page = await pdfDoc.getPage(pageNum);
    const content = await page.getTextContent();
    const lines: string[] = [];
    let currentLine = '';

    for (const item of content.items) {
      if ('str' in item) {
        const str = item.str;
        currentLine += str;
        if ('hasEOL' in item && item.hasEOL) {
          if (currentLine.trim()) {
            lines.push(currentLine.trim());
          }
          currentLine = '';
        } else if (str && !str.endsWith(' ')) {
          currentLine += ' ';
        }
      }
    }
    if (currentLine.trim()) {
      lines.push(currentLine.trim());
    }
    const cleanedPage = lines.join('\n').replace(/[ \t]{2,}/g, ' ').trim();
    if (cleanedPage) {
      pageTexts.push(cleanedPage);
    }
  }

  await pdfDoc.cleanup();
  await loadingTask.destroy();

  const fullText = pageTexts.join('\n\n').trim();
  const nonSpaceChars = fullText.replace(/\s+/g, '').length;
  const isLikelyScanned = nonSpaceChars < Math.max(20, pageCount * 15);
  const paragraphCount = fullText
    ? fullText.split(/\n{2,}/).filter((p) => p.trim().length > 0).length
    : 0;

  return {
    text: fullText,
    pageCount,
    paragraphCount,
    isLikelyScanned,
  };
}
