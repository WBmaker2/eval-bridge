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

function extractTextRuns(xmlFragment: string): string {
  const matches = xmlFragment.matchAll(
    /<(?:[a-zA-Z0-9_-]+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?t>/g,
  );
  const parts: string[] = [];
  for (const m of matches) {
    const cleaned = decodeXmlEntities(m[1]).replace(/\r?\n/g, ' ');
    if (cleaned.length > 0) {
      parts.push(cleaned);
    }
  }
  return parts.join('').replace(/\s+/g, ' ').trim();
}

function extractTopLevelBlocks(
  sectionXml: string,
): Array<{ type: 'table' | 'paragraph'; xml: string }> {
  const blocks: Array<{ type: 'table' | 'paragraph'; xml: string }> = [];

  const tableRanges: Array<{ start: number; end: number; xml: string }> = [];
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

/**
 * Reconstructs OWPML tables into a 2D Markdown grid with full support for
 * `<hp:cellAddr colAddr="..." rowAddr="..."/>` and `<hp:cellSpan colSpan="..." rowSpan="..."/>`
 * so merged cells in real school department reflection tables never shift columns.
 */
function tableXmlToMarkdown(tableXml: string): string {
  const rowMatches = [
    ...tableXml.matchAll(/<(?:[a-zA-Z0-9_-]+:)?tr(?:\s[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?tr>/g),
  ];
  if (rowMatches.length === 0) return '';

  interface ParsedCell {
    row: number;
    col: number;
    rowSpan: number;
    colSpan: number;
    text: string;
  }

  const parsedCells: ParsedCell[] = [];
  const occupied = new Set<string>();
  let maxRow = 0;
  let maxCol = 0;

  rowMatches.forEach((rowMatch, trIdx) => {
    const rowBody = rowMatch[1];
    const cellMatches = [
      ...rowBody.matchAll(
        /<(?:[a-zA-Z0-9_-]+:)?tc(?:\s[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?tc>/g,
      ),
    ];

    let fallbackCol = 0;
    for (const cm of cellMatches) {
      const cellXml = cm[1];

      const pMatches = [
        ...cellXml.matchAll(
          /<(?:[a-zA-Z0-9_-]+:)?p(?:\s[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?p>/g,
        ),
      ];
      const cellText = (
        pMatches.length > 0
          ? pMatches
              .map((pm) => extractTextRuns(pm[1]))
              .filter(Boolean)
              .join(' / ')
          : extractTextRuns(cellXml)
      ).replace(/\|/g, '\\|');

      const addrMatch = cellXml.match(
        /<(?:[a-zA-Z0-9_-]+:)?cellAddr[^>]*colAddr="(\d+)"[^>]*rowAddr="(\d+)"|<(:?[a-zA-Z0-9_-]+:)?cellAddr[^>]*rowAddr="(\d+)"[^>]*colAddr="(\d+)"/,
      );
      const spanMatch = cellXml.match(
        /<(?:[a-zA-Z0-9_-]+:)?cellSpan[^>]*colSpan="(\d+)"[^>]*rowSpan="(\d+)"|<(?:[a-zA-Z0-9_-]+:)?cellSpan[^>]*rowSpan="(\d+)"[^>]*colSpan="(\d+)"/,
      );

      let col: number;
      let row: number;
      if (addrMatch) {
        if (addrMatch[1] !== undefined && addrMatch[2] !== undefined) {
          col = Number(addrMatch[1]);
          row = Number(addrMatch[2]);
        } else {
          row = Number(addrMatch[4]);
          col = Number(addrMatch[5]);
        }
      } else {
        row = trIdx;
        while (occupied.has(`${row}:${fallbackCol}`)) {
          fallbackCol += 1;
        }
        col = fallbackCol;
      }

      let colSpan = 1;
      let rowSpan = 1;
      if (spanMatch) {
        if (spanMatch[1] !== undefined && spanMatch[2] !== undefined) {
          colSpan = Math.max(1, Number(spanMatch[1]));
          rowSpan = Math.max(1, Number(spanMatch[2]));
        } else if (spanMatch[3] !== undefined && spanMatch[4] !== undefined) {
          rowSpan = Math.max(1, Number(spanMatch[3]));
          colSpan = Math.max(1, Number(spanMatch[4]));
        }
      }

      for (let r = row; r < row + rowSpan; r++) {
        for (let c = col; c < col + colSpan; c++) {
          occupied.add(`${r}:${c}`);
        }
      }
      fallbackCol = col + colSpan;
      maxRow = Math.max(maxRow, row + rowSpan);
      maxCol = Math.max(maxCol, col + colSpan);

      parsedCells.push({ row, col, rowSpan, colSpan, text: cellText });
    }
  });

  if (maxRow === 0 || maxCol === 0) return '';

  const grid: string[][] = Array.from({ length: maxRow }, () => Array(maxCol).fill(''));
  for (const cell of parsedCells) {
    for (let r = cell.row; r < cell.row + cell.rowSpan; r++) {
      for (let c = cell.col; c < cell.col + cell.colSpan; c++) {
        if (r === cell.row && c === cell.col) {
          grid[r][c] = cell.text;
        } else if (cell.rowSpan > 1 && c === cell.col && !grid[r][c]) {
          // Carry vertical merged group header (e.g. department / category name) cleanly for LLM context
          grid[r][c] = cell.text ? `(${cell.text})` : '';
        }
      }
    }
  }

  const nonEmptyRows = grid.filter((row) => row.some((c) => c.trim().length > 0));
  if (nonEmptyRows.length === 0) return '';

  const headerLine = `| ${nonEmptyRows[0].join(' | ')} |`;
  const sepLine = `| ${nonEmptyRows[0].map(() => '---').join(' | ')} |`;
  const bodyLines = nonEmptyRows.slice(1).map((row) => `| ${row.join(' | ')} |`);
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
