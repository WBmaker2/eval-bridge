import { escapeXml } from '../xmlEscape';

// A4 standard dimensions in HWPUNIT (1mm ≈ 283.465 hwpunit)
export const A4_WIDTH = 59528;
export const A4_HEIGHT = 84188;
export const MARGIN_LEFT = 5669; // 20mm
export const MARGIN_RIGHT = 5669; // 20mm
export const MARGIN_TOP = 5669; // 20mm
export const MARGIN_BOTTOM = 2835; // 10mm
export const PRINTABLE_WIDTH = A4_WIDTH - MARGIN_LEFT - MARGIN_RIGHT; // 48190

export interface TableCellSpec {
  text: string;
  charPrId?: number;
  paraPrId?: number;
  borderFillId?: number;
  colSpan?: number;
  rowSpan?: number;
}

export function buildSectionOpenXml(
  firstParagraphContent: string,
  options: { includePageNumberFooter?: boolean } = {},
): string {
  const footerCtrl = options.includePageNumberFooter
    ? `
      <hp:ctrl>
        <hp:footer id="1" applyPageType="BOTH">
          <hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="TOP" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">
            <hp:p id="9001" paraPrIDRef="1" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">
              <hp:run charPrIDRef="6">
                <hp:t>- </hp:t>
                <hp:ctrl>
                  <hp:autoNum num="1" numType="PAGE">
                    <hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar="" supscript="0"/>
                  </hp:autoNum>
                </hp:ctrl>
                <hp:t> -</hp:t>
              </hp:run>
            </hp:p>
          </hp:subList>
        </hp:footer>
      </hp:ctrl>`
    : '';

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<hs:sec xmlns:ha="http://www.hancom.co.kr/hwpml/2011/app" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hp10="http://www.hancom.co.kr/hwpml/2016/paragraph" xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core" xmlns:hh="http://www.hancom.co.kr/hwpml/2011/head" xmlns:hhs="http://www.hancom.co.kr/hwpml/2011/history" xmlns:hm="http://www.hancom.co.kr/hwpml/2011/master-page">
  <hp:p id="1" paraPrIDRef="1" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">
    <hp:run charPrIDRef="1">
      <hp:secPr id="" textDirection="HORIZONTAL" spaceColumns="1134" tabStop="8000" outlineShapeIDRef="1" memoShapeIDRef="0" textVerticalWidthHead="0">
        <hp:grid lineGrid="0" charGrid="0" wonggojiFormat="0"/>
        <hp:startNum pageStartsOn="BOTH" page="0" pic="0" tbl="0" equation="0"/>
        <hp:visibility hideFirstHeader="0" hideFirstFooter="0" hideFirstMasterPage="0" border="SHOW_ALL" fill="SHOW_ALL" hideFirstPageNum="0" hideFirstEmptyLine="0" showLineNumber="0"/>
        <hp:pagePr landscape="WIDELY" width="${A4_WIDTH}" height="${A4_HEIGHT}" gutterType="LEFT_ONLY">
          <hp:margin header="4252" footer="2835" gutter="0" left="${MARGIN_LEFT}" right="${MARGIN_RIGHT}" top="${MARGIN_TOP}" bottom="${MARGIN_BOTTOM}"/>
        </hp:pagePr>
      </hp:secPr>${footerCtrl}
      <hp:t>${escapeXml(firstParagraphContent)}</hp:t>
    </hp:run>
  </hp:p>`;
}

export function buildParagraphXml(
  text: string,
  options: { id: number; paraPrId?: number; charPrId?: number } = { id: 10 },
): string {
  const { id, paraPrId = 0, charPrId = 0 } = options;
  return `  <hp:p id="${id}" paraPrIDRef="${paraPrId}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">
    <hp:run charPrIDRef="${charPrId}">
      <hp:t>${escapeXml(text)}</hp:t>
    </hp:run>
  </hp:p>`;
}

/**
 * Normalizes column width proportions so their integer sum equals PRINTABLE_WIDTH (48190) exactly.
 */
export function normalizeColumnWidths(weights: number[], totalWidth = PRINTABLE_WIDTH): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  const widths = weights.map((w) => Math.floor((w / sum) * totalWidth));
  const diff = totalWidth - widths.reduce((a, b) => a + b, 0);
  widths[widths.length - 1] += diff;
  return widths;
}

export function buildTableXml(params: {
  tableId: number;
  pId: number;
  colWeights: number[];
  rows: TableCellSpec[][];
}): string {
  const { tableId, pId, colWeights, rows } = params;
  const colWidths = normalizeColumnWidths(colWeights, PRINTABLE_WIDTH);
  const rowCnt = rows.length;
  const colCnt = colWidths.length;

  const rowsXml = rows
    .map((cells, rowIdx) => {
      let colCursor = 0;
      const cellsXml = cells
        .map((cell, cellIndex) => {
          const colSpan = cell.colSpan ?? 1;
          const rowSpan = cell.rowSpan ?? 1;
          const colAddr = colCursor;
          colCursor += colSpan;

          let cellWidth = 0;
          for (let k = 0; k < colSpan; k++) {
            cellWidth += colWidths[colAddr + k] ?? 0;
          }
          const borderFillId = cell.borderFillId ?? (rowIdx === 0 ? 3 : 2);
          const charPrId = cell.charPrId ?? (rowIdx === 0 ? 3 : 4);
          const paraPrId = cell.paraPrId ?? (rowIdx === 0 ? 1 : 0);

          const lines = String(cell.text ?? '')
            .split('\n')
            .filter((l, _idx, arr) => l.length > 0 || arr.length === 1);

          // Guaranteed collision-free unique paragraph ID across table, row, cell, and line
          const cellParasXml = lines
            .map(
              (line, lineIdx) =>
                `            <hp:p id="${100000 + tableId * 10000 + rowIdx * 200 + cellIndex * 20 + lineIdx}" paraPrIDRef="${paraPrId}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">
              <hp:run charPrIDRef="${charPrId}">
                <hp:t>${escapeXml(line)}</hp:t>
              </hp:run>
            </hp:p>`,
            )
            .join('\n');

          return `        <hp:tc name="" header="${rowIdx === 0 ? 1 : 0}" hasMargin="1" protect="0" editable="0" dirty="0" borderFillIDRef="${borderFillId}">
          <hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">
${cellParasXml}
          </hp:subList>
          <hp:cellAddr colAddr="${colAddr}" rowAddr="${rowIdx}"/>
          <hp:cellSpan colSpan="${colSpan}" rowSpan="${rowSpan}"/>
          <hp:cellSz width="${cellWidth}" height="1800"/>
          <hp:cellMargin left="220" right="220" top="140" bottom="140"/>
        </hp:tc>`;
        })
        .join('\n');

      return `      <hp:tr>\n${cellsXml}\n      </hp:tr>`;
    })
    .join('\n');

  return `  <hp:p id="${pId}" paraPrIDRef="0" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">
    <hp:run charPrIDRef="0">
      <hp:tbl id="${tableId}" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="1" rowCnt="${rowCnt}" colCnt="${colCnt}" cellSpacing="0" borderFillIDRef="2" noAdjust="0">
        <hp:sz width="${PRINTABLE_WIDTH}" widthRelTo="ABSOLUTE" height="${rowCnt * 1900}" heightRelTo="ABSOLUTE" protect="0"/>
        <hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/>
        <hp:outMargin left="0" right="0" top="160" bottom="240"/>
        <hp:inMargin left="220" right="220" top="140" bottom="140"/>
${rowsXml}
      </hp:tbl>
    </hp:run>
  </hp:p>`;
}

/**
 * Builds an official Korean school approval sign-off box (결재: 담당 · 부장 · 교감 · 교장).
 */
export function buildApprovalBlockTableXml(tableId: number, pId: number): string {
  return buildTableXml({
    tableId,
    pId,
    colWeights: [44, 14, 14, 14, 14],
    rows: [
      [
        { text: '문서 구분: 학교교육과정 평가·개선 보고서', paraPrId: 0, charPrId: 3, borderFillId: 5 },
        { text: '담 당', paraPrId: 1, charPrId: 3, borderFillId: 3 },
        { text: '연구부장', paraPrId: 1, charPrId: 3, borderFillId: 3 },
        { text: '교 감', paraPrId: 1, charPrId: 3, borderFillId: 3 },
        { text: '교 장', paraPrId: 1, charPrId: 3, borderFillId: 3 },
      ],
      [
        { text: '보존 기한: 5년 / 내부결재 및 워크숍 배부용', paraPrId: 0, charPrId: 6, borderFillId: 2 },
        { text: '\n', paraPrId: 1, borderFillId: 2 },
        { text: '\n', paraPrId: 1, borderFillId: 2 },
        { text: '\n', paraPrId: 1, borderFillId: 2 },
        { text: '\n', paraPrId: 1, borderFillId: 2 },
      ],
    ],
  });
}

/**
 * Builds an OWPML `<hp:pic>` paragraph referencing an image registered in `BinData/` & `content.hpf`.
 */
export function buildImageParagraphXml(params: {
  pId: number;
  picId: number;
  binItemIdRef: string;
  widthPx: number;
  heightPx: number;
  maxWidthHwp?: number;
}): string {
  const { pId, picId, binItemIdRef, widthPx, heightPx, maxWidthHwp = PRINTABLE_WIDTH } = params;
  const targetWidth = Math.min(maxWidthHwp, PRINTABLE_WIDTH);
  const aspect = widthPx > 0 ? heightPx / widthPx : 0.45;
  const targetHeight = Math.max(4000, Math.round(targetWidth * aspect));
  // 1px ≈ 75 HWPUNIT (96 DPI -> 7200 HWPUNIT/inch)
  const orgWidth = Math.max(1000, Math.round(widthPx * 75));
  const orgHeight = Math.max(1000, Math.round(heightPx * 75));

  return `  <hp:p id="${pId}" paraPrIDRef="1" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">
    <hp:run charPrIDRef="0">
      <hp:pic id="${picId}" zOrder="0" numberingType="PICTURE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" href="" groupLevel="0" instid="${picId}" reverse="0">
        <hp:offset x="0" y="0"/>
        <hp:orgSz width="${orgWidth}" height="${orgHeight}"/>
        <hp:curSz width="${targetWidth}" height="${targetHeight}"/>
        <hp:flip horizontal="0" vertical="0"/>
        <hp:rotationInfo angle="0" centerX="${Math.round(targetWidth / 2)}" centerY="${Math.round(targetHeight / 2)}" rotateimage="1"/>
        <hp:renderingInfo>
          <hc:transMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/>
          <hc:scaMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/>
          <hc:rotMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/>
        </hp:renderingInfo>
        <hc:img binaryItemIDRef="${escapeXml(binItemIdRef)}" bright="0" contrast="0" effect="REAL_PIC" alpha="0"/>
        <hp:imgRect>
          <hc:pt0 x="0" y="0"/>
          <hc:pt1 x="${orgWidth}" y="0"/>
          <hc:pt2 x="${orgWidth}" y="${orgHeight}"/>
          <hc:pt3 x="0" y="${orgHeight}"/>
        </hp:imgRect>
        <hp:imgClip left="0" right="${orgWidth}" top="0" bottom="${orgHeight}"/>
        <hp:inMargin left="0" right="0" top="0" bottom="0"/>
        <hp:imgDim dimwidth="${orgWidth}" dimheight="${orgHeight}"/>
        <hp:effects/>
        <hp:sz width="${targetWidth}" widthRelTo="ABSOLUTE" height="${targetHeight}" heightRelTo="ABSOLUTE" protect="0"/>
        <hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="CENTER" vertOffset="0" horzOffset="0"/>
        <hp:outMargin left="0" right="0" top="120" bottom="120"/>
      </hp:pic>
    </hp:run>
  </hp:p>`;
}
