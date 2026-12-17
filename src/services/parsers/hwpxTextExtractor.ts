import JSZip from 'jszip';

export interface HwpxExtractionResult {
  markdown: string;
  paragraphCount: number;
  tableCount: number;
  sectionCount: number;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, '&');
}

/**
 * Extracts text inside <hp:t>...</hp:t> (or <t>...</t>) elements from an XML fragment.
 */
function extractTextRuns(xmlFragment: string): string {
  const matches = xmlFragment.matchAll(/<(?:[a-zA-Z0-9_-]+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?t>/g);
  const parts: string[] = [];
  for (const m of matches) {
    const cleaned = decodeXmlEntities(m[1]).replace(/\r?\n/g, ' ');
    if (cleaned.length > 0) {
      parts.push(cleaned);
    }
  }
  return parts.join('').replace(/\s+/g, ' ').trim();
}

/**
 * Finds top-level matching tags with nesting support (so tables inside paragraphs or nested tables parse cleanly).
 */
function extractTopLevelBlocks(
  sectionXml: string,
): Array<{ type: 'table' | 'paragraph'; xml: string }> {
  const blocks: Array<{ type: 'table' | 'paragraph'; xml: string }> = [];

  // Normalize self-closing tags and walk section children for hp:tbl and hp:p
  // Strategy: locate every <hp:tbl ...>...</hp:tbl> span first (outermost), then extract paragraphs outside tables.
  const tableRanges: Array<{ start: number; end: number; xml: string }> = [];
  const tblOpenRe = /<(?:[a-zA-Z0-9_-]+:)?tbl(?:\s[^>]*)?>/g;
  const tblTokenRe = /<(\/?)(?:[a-zA-Z0-9_-]+:)?tbl(?:\s[^>]*)?(\/?)>/g;

  let depth = 0;
  let startIdx = -1;
  for (const match of sectionXml.matchAll(tblTokenRe)) {
    const isClosing = match[1] === '/';
    const isSelfClosing = match[2] === '/';
    if (isSelfClosing) continue;
    if (!isClosing) {
      if (depth === 0) startIdx = match.index ?? 0;
      depth += 1;
    } else {
      depth = Math.max(0, depth - 1);
      if (depth === 0 && startIdx >= 0) {
        const endIdx = (match.index ?? 0) + match[0].length;
        tableRanges.push({ start: startIdx, end: endIdx, xml: sectionXml.slice(startIdx, endIdx) });
        startIdx = -1;
      }
    }
  }
  void tblOpenRe;

  // Collect paragraphs outside table ranges, preserving document order
  const pTokenRe = /<(\/?)(?:[a-zA-Z0-9_-]+:)?p(?:\s[^>]*)?(\/?)>/g;
  const pRanges: Array<{ start: number; end: number; xml: string }> = [];
  let pDepth = 0;
  let pStart = -1;
  for (const match of sectionXml.matchAll(pTokenRe)) {
    const idx = match.index ?? 0;
    const insideTable = tableRanges.some((tr) => idx >= tr.start && idx < tr.end);
    if (insideTable) continue;

    const isClosing = match[1] === '/';
    const isSelfClosing = match[2] === '/';
    if (isSelfClosing) continue;
    if (!isClosing) {
      if (pDepth === 0) pStart = idx;
      pDepth += 1;
    } else {
      pDepth = Math.max(0, pDepth - 1);
      if (pDepth === 0 && pStart >= 0) {
        const pEnd = idx + match[0].length;
        // Skip paragraphs that wrap an entire table (their non-table text will be extracted separately)
        const containsTable = tableRanges.some((tr) => tr.start >= pStart && tr.end <= pEnd);
        if (!containsTable) {
          pRanges.push({ start: pStart, end: pEnd, xml: sectionXml.slice(pStart, pEnd) });
        }
        pStart = -1;
      }
    }
  }

  const combined = [
    ...tableRanges.map((r) => ({ start: r.start, type: 'table' as const, xml: r.xml })),
    ...pRanges.map((r) => ({ start: r.start, type: 'paragraph' as const, xml: r.xml })),
  ].sort((a, b) => a.start - b.start);

  for (const item of combined) {
    blocks.push({ type: item.type, xml: item.xml });
  }
  return blocks;
}

function tableXmlToMarkdown(tableXml: string): string {
  const rowMatches = [...tableXml.matchAll(/<(?:[a-zA-Z0-9_-]+:)?tr(?:\s[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?tr>/g)];
  if (rowMatches.length === 0) return '';

  const matrix: string[][] = [];
  let maxCols = 0;

  for (const rowMatch of rowMatches) {
    const rowBody = rowMatch[1];
    const cellMatches = [...rowBody.matchAll(/<(?:[a-zA-Z0-9_-]+:)?tc(?:\s[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?tc>/g)];
    const cells = cellMatches.map((cm) => {
      // Join multiple paragraphs inside a cell with " / "
      const pMatches = [...cm[1].matchAll(/<(?:[a-zA-Z0-9_-]+:)?p(?:\s[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?p>/g)];
      const cellText =
        pMatches.length > 0
          ? pMatches
              .map((pm) => extractTextRuns(pm[1]))
              .filter(Boolean)
              .join(' / ')
          : extractTextRuns(cm[1]);
      return cellText.replace(/\|/g, '\\|');
    });
    if (cells.length > 0) {
      maxCols = Math.max(maxCols, cells.length);
      matrix.push(cells);
    }
  }

  if (matrix.length === 0 || maxCols === 0) return '';

  const normalized = matrix.map((row) => {
    const padded = [...row];
    while (padded.length < maxCols) padded.push('');
    return padded;
  });

  const headerLine = `| ${normalized[0].join(' | ')} |`;
  const sepLine = `| ${normalized[0].map(() => '---').join(' | ')} |`;
  const bodyLines = normalized.slice(1).map((row) => `| ${row.join(' | ')} |`);
  return [headerLine, sepLine, ...bodyLines].join('\n');
}

/**
 * Extracts paragraphs and tables from an OWPML (.hwpx) archive as clean Markdown.
 */
export async function extractHwpxToMarkdown(
  input: ArrayBuffer | Uint8Array | Blob,
): Promise<HwpxExtractionResult> {
  const zip = await JSZip.loadAsync(input);

  const sectionFiles = Object.keys(zip.files)
    .filter((name) => /^Contents\/section\d+\.xml$/i.test(name) && !zip.files[name].dir)
    .sort((a, b) => {
      const numA = parseInt(a.match(/section(\d+)\.xml/i)?.[1] ?? '0', 10);
      const numB = parseInt(b.match(/section(\d+)\.xml/i)?.[1] ?? '0', 10);
      return numA - numB;
    });

  if (sectionFiles.length === 0) {
    throw new Error('유효한 HWPX 문서가 아닙니다. (Contents/section0.xml을 찾을 수 없습니다.)');
  }

  const outputBlocks: string[] = [];
  let paragraphCount = 0;
  let tableCount = 0;

  for (const sectionPath of sectionFiles) {
    const xml = await zip.files[sectionPath].async('string');
    const blocks = extractTopLevelBlocks(xml);

    for (const block of blocks) {
      if (block.type === 'table') {
        const mdTable = tableXmlToMarkdown(block.xml);
        if (mdTable) {
          outputBlocks.push(mdTable);
          tableCount += 1;
        }
      } else {
        const pText = extractTextRuns(block.xml);
        if (pText) {
          outputBlocks.push(pText);
          paragraphCount += 1;
        }
      }
    }
  }

  return {
    markdown: outputBlocks.join('\n\n'),
    paragraphCount,
    tableCount,
    sectionCount: sectionFiles.length,
  };
}
