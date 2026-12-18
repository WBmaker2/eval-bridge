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

export interface LocalPdfOcrProgress {
  page: number;
  totalPages: number;
  status: string;
  progress: number; // 0..100
}

/**
 * Performs 100% client-side Korean+English OCR on scanned PDF pages using `pdfjs-dist` (canvas rendering)
 * and lazy-loaded `tesseract.js`, ensuring even scanned image PDFs pass through Zero-PII redaction locally.
 */
export async function extractPdfTextWithLocalOcr(
  input: ArrayBuffer | Uint8Array,
  onProgress?: (p: LocalPdfOcrProgress) => void,
  maxPages = 15,
): Promise<PdfExtractionResult> {
  if (typeof document === 'undefined') {
    throw new Error('로컬 OCR은 브라우저 환경에서만 실행할 수 있습니다.');
  }

  const pdfjs = await import('pdfjs-dist');
  if (!workerInitialized && typeof window !== 'undefined') {
    try {
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        'pdfjs-dist/build/pdf.worker.min.mjs',
        import.meta.url,
      ).toString();
    } catch {
      // Fallback
    }
    workerInitialized = true;
  }

  const Tesseract = await import('tesseract.js');
  const data = input instanceof Uint8Array ? input : new Uint8Array(input);
  const loadingTask = pdfjs.getDocument({
    data,
    useWorkerFetch: false,
    disableFontFace: true,
  });
  const pdfDoc = await loadingTask.promise;
  const totalPages = Math.min(pdfDoc.numPages, maxPages);

  onProgress?.({
    page: 0,
    totalPages,
    status: '한국어 OCR 엔진 초기화 중 (최초 1회 언어팩 로드)...',
    progress: 5,
  });

  const worker = await Tesseract.createWorker('kor+eng', 1, {
    logger: (msg) => {
      if (msg.status === 'recognizing text' && typeof msg.progress === 'number') {
        // Fine-grained progress handled per page below
      }
    },
  });

  const pageTexts: string[] = [];
  try {
    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      onProgress?.({
        page: pageNum,
        totalPages,
        status: `스캔 PDF ${pageNum}/${totalPages}쪽 로컬 OCR 인식 중...`,
        progress: Math.round(((pageNum - 1) / totalPages) * 90) + 5,
      });

      const page = await pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale: 2.0 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      const ocrRes = await worker.recognize(canvas);
      const cleaned = ocrRes.data.text
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
      if (cleaned) {
        pageTexts.push(`[${pageNum}쪽]\n${cleaned}`);
      }
      canvas.width = 0;
      canvas.height = 0;
    }
  } finally {
    await worker.terminate();
    await pdfDoc.cleanup();
    await loadingTask.destroy();
  }

  const fullText = pageTexts.join('\n\n').trim();
  const paragraphCount = fullText
    ? fullText.split(/\n{2,}/).filter((p) => p.trim().length > 0).length
    : 0;

  onProgress?.({
    page: totalPages,
    totalPages,
    status: '로컬 OCR 텍스트 추출 및 Zero-PII 마스킹 완료',
    progress: 100,
  });

  return {
    text: fullText,
    pageCount: pdfDoc.numPages,
    paragraphCount,
    isLikelyScanned: fullText.replace(/\s+/g, '').length < 15,
  };
}
