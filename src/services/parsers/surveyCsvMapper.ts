import Papa from 'papaparse';
import {
  DEFAULT_EVAL_DOMAINS,
  normalizeDomainList,
  type EvalDomain,
  type ParsedSurveyDataset,
  type RespondentGroup,
  type SurveyColumnMapping,
  type SurveyRow,
} from '../../types/evalBridge';

const METADATA_HEADER_PATTERNS = [
  /타임스탬프|timestamp|제출\s*시간|응답\s*일시|응답\s*시간|참여\s*일시/i,
  /^(?:번호|no|id|순번|연번|응답자|반)$/i,
];

const SEGMENT_HEADER_PATTERNS = [
  /^(?:학년|자녀\s*학년|학생\s*학년|소속|부서|직위|직책|담당|구분|교원\s*구분|성별|계열|학과)$/i,
  /(?:자녀\s*학년|담당\s*구분|소속\s*부서|교직원\s*구분)/i,
];

const OPEN_ENDED_HEADER_PATTERNS = [
  /의견|건의|바라는\s*점|자유\s*서술|기타\s*의견|개선\s*사항|느낀\s*점|좋았던\s*점|아쉬운\s*점|제안|서술|주관식|하고\s*싶은\s*말/i,
];

const SEMANTIC_KEYWORD_BUCKETS: Array<{ domainMatch: RegExp; columnPattern: RegExp }> = [
  {
    domainMatch: /수업|교과|학점제|개별화|IEP/,
    columnPattern:
      /수업|학습|교수|평가|수행평가|지필|성취|학력|기초학력|교과|교육과정|질문|탐구|디지털|에듀테크|독서|학점제|선택과목|IEP|개별화/,
  },
  {
    domainMatch: /자유학기|진로|진학|직업/,
    columnPattern: /자유학기|진로|진학|입시|대입|고입|직업|전공|면접|수시|정시|적성/,
  },
  {
    domainMatch: /생활|인성|자치|정서/,
    columnPattern:
      /생활|인성|학교폭력|교우|친구|존중|배려|상담|마음|정서|규칙|질서|민주시민|자치|학생회|인권|예절/,
  },
  {
    domainMatch: /체험|행사|창체|동아리/,
    columnPattern: /체험|행사|현장학습|수학여행|축제|운동회|체육대회|동아리|캠프|발표회|공연|봉사|창체/,
  },
  {
    domainMatch: /방과후|돌봄|늘봄/,
    columnPattern: /방과후|돌봄|늘봄|특기적성|야간자율|자율학습|보충/,
  },
  {
    domainMatch: /급식|시설|안전|보건|통학/,
    columnPattern:
      /급식|식단|시설|화장실|교실|냉난방|안전|보건|위생|청결|등하교|통학|환경|운동장|도서관|기숙사|편의/,
  },
  {
    domainMatch: /소통|행정|보호자/,
    columnPattern:
      /소통|알림장|가정통신문|홈페이지|문자|연락|행정|민원|공개수업|학부모\s*상담|보호자|참여|안내|투명|청렴|업무/,
  },
];

/**
 * Normalizes diverse Korean survey Likert strings (Google Forms, Naver Forms, Eureka)
 * into a 1..5 integer. Returns null if the cell does not represent a Likert response.
 */
export function normalizeLikertValue(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    if (Number.isInteger(raw) && raw >= 1 && raw <= 5) return raw;
    return null;
  }

  const trimmed = String(raw).trim();
  if (!trimmed) return null;

  // Pure single digit 1..5 (optionally followed by 점)
  const directNum = trimmed.match(/^([1-5])(?:\.0)?\s*점?$/);
  if (directNum) return Number(directNum[1]);

  // Parenthesized or trailing numeric score: "매우 그렇다(5)", "매우 만족 (5점)", "5 - 매우 그렇다"
  const parenNum = trimmed.match(/[([（]\s*([1-5])\s*점?\s*[)\]）]/);
  if (parenNum) return Number(parenNum[1]);

  const leadingNum = trimmed.match(/^([1-5])\s*[-.:점)]\s*\D+/);
  if (leadingNum) return Number(leadingNum[1]);

  // Canonical Korean 5-point scale phrases
  const compact = trimmed.replace(/\s+/g, '');

  // Check negative phrases FIRST so "매우 불만족" / "전혀 그렇지 않다" never match positive substrings
  if (
    /^(전혀그렇지않다|매우그렇지않다|매우불만족한다?|매우불만족|전혀아니다|전혀동의하지않는다?|매우부족|매우미흡|최하)$/.test(
      compact,
    ) ||
    ((compact.includes('전혀') || compact.includes('매우')) &&
      (compact.includes('그렇지않') ||
        compact.includes('불만족') ||
        compact.includes('아니다') ||
        compact.includes('미흡') ||
        compact.includes('부족')))
  ) {
    return 1;
  }

  if (
    /^(그렇지않다|그렇지않은편이다|약간그렇지않다|다소그렇지않다|불만족한다?|불만족|대체로그렇지않다|아니다|동의하지않는다?|미흡|부족)$/.test(
      compact,
    ) ||
    compact.includes('그렇지않') ||
    compact.includes('불만족')
  ) {
    return 2;
  }

  if (/^(보통이다|보통|그저그렇다|중간|어느쪽도아니다)$/.test(compact) || compact === '보통') {
    return 3;
  }

  if (
    /^(매우그렇다|매우만족한다?|매우만족|아주그렇다|아주만족|매우동의한다?|매우긍정적|매우우수|최상)$/.test(
      compact,
    ) ||
    ((compact.includes('매우') || compact.includes('아주')) &&
      (compact.includes('그렇다') || compact.includes('만족') || compact.includes('동의')))
  ) {
    return 5;
  }

  if (
    /^(그렇다|그런편이다|대체로그렇다|약간그렇다|다소그렇다|만족한다?|만족|동의한다?|긍정적|우수)$/.test(
      compact,
    ) ||
    compact.includes('만족') ||
    compact.includes('그렇다')
  ) {
    return 4;
  }

  return null;
}

/**
 * Normalizes a numeric score for 4-point scale conversion and optional reverse scoring.
 * 4-point scale maps linearly to 1..5: 1 -> 1.00, 2 -> 2.33, 3 -> 3.67, 4 -> 5.00.
 */
export function transformLikertScore(
  rawScore: number,
  options: { scaleMax?: 4 | 5; reverseScored?: boolean } = {},
): number {
  const { scaleMax = 5, reverseScored = false } = options;
  let scaled = rawScore;
  if (scaleMax === 4) {
    const clamped = Math.min(4, Math.max(1, rawScore));
    scaled = Math.round((1 + ((clamped - 1) / 3) * 4) * 100) / 100;
  }
  if (reverseScored) {
    scaled = Math.round((6 - scaled) * 100) / 100;
  }
  return scaled;
}

export function guessEvalDomain(columnName: string, activeDomains?: string[]): EvalDomain {
  const domains = normalizeDomainList(activeDomains ?? [...DEFAULT_EVAL_DOMAINS]);

  // 1. Direct bracketed tag or exact domain substring match (e.g., "[자유학기·진로] ...")
  for (const d of domains) {
    if (d === '기타') continue;
    if (columnName.includes(d)) {
      return d;
    }
    // Check sub-tokens split by middot/slash
    const tokens = d.split(/[·/\s]+/).filter((t) => t.length >= 2);
    if (tokens.some((t) => columnName.includes(t))) {
      return d;
    }
  }

  // 2. Semantic keyword bucket matching against currently active domains
  for (const rule of SEMANTIC_KEYWORD_BUCKETS) {
    if (rule.columnPattern.test(columnName)) {
      const target = domains.find((d) => d !== '기타' && rule.domainMatch.test(d));
      if (target) return target;
    }
  }

  return '기타';
}

/**
 * Decodes ArrayBuffer CSV bytes automatically handling UTF-8 (with BOM) and EUC-KR/CP949.
 */
export function decodeSurveyCsvBytes(buffer: ArrayBuffer): {
  text: string;
  encoding: 'UTF-8' | 'EUC-KR';
} {
  const bytes = new Uint8Array(buffer);

  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    const text = new TextDecoder('utf-8').decode(bytes.subarray(3));
    return { text, encoding: 'UTF-8' };
  }

  try {
    const utf8Strict = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { text: utf8Strict, encoding: 'UTF-8' };
  } catch {
    const eucKr = new TextDecoder('euc-kr').decode(bytes);
    return { text: eucKr, encoding: 'EUC-KR' };
  }
}

function buildDatasetFromRawRows(params: {
  headers: string[];
  rawRows: Array<Record<string, string>>;
  group: RespondentGroup;
  fileName: string;
  encoding: 'UTF-8' | 'EUC-KR' | 'XLSX';
  sheetName?: string;
  availableSheets?: string[];
  activeDomains?: string[];
}): ParsedSurveyDataset {
  const { headers, rawRows, group, fileName, encoding, sheetName, availableSheets, activeDomains } =
    params;

  const columns: SurveyColumnMapping[] = headers.map((col) => {
    const nonEmpty: string[] = [];
    const distinctValues = new Set<string>();
    const numericValues: number[] = [];
    let validLikertCount = 0;
    let totalLen = 0;
    let hasExplicit5 = false;
    let hasPureNumericOnly = true;

    for (const row of rawRows) {
      const val = (row[col] ?? '').trim();
      if (!val) continue;
      nonEmpty.push(val);
      distinctValues.add(val);
      totalLen += val.length;
      const parsedVal = normalizeLikertValue(val);
      if (parsedVal !== null) {
        validLikertCount += 1;
        numericValues.push(parsedVal);
        if (parsedVal === 5) hasExplicit5 = true;
        if (!/^[1-5](?:\.0)?\s*점?$/.test(val)) {
          hasPureNumericOnly = false;
        }
      }
    }

    const nonEmptyCount = nonEmpty.length;
    const likertRatio = nonEmptyCount > 0 ? validLikertCount / nonEmptyCount : 0;
    const avgLen = nonEmptyCount > 0 ? totalLen / nonEmptyCount : 0;
    const isMetaHeader = METADATA_HEADER_PATTERNS.some((p) => p.test(col));
    const isSegmentHeader = SEGMENT_HEADER_PATTERNS.some((p) => p.test(col));
    const isOpenHeader = OPEN_ENDED_HEADER_PATTERNS.some((p) => p.test(col));

    let kind: SurveyColumnMapping['kind'];
    if (isMetaHeader) {
      kind = 'METADATA';
    } else if (
      isSegmentHeader &&
      distinctValues.size >= 2 &&
      distinctValues.size <= 15 &&
      avgLen < 16
    ) {
      kind = 'SEGMENT';
    } else if (likertRatio >= 0.7 && validLikertCount >= 1) {
      kind = 'LIKERT';
    } else if (isOpenHeader || (avgLen >= 10 && likertRatio < 0.3)) {
      kind = 'OPEN_ENDED';
    } else if (likertRatio >= 0.5 && validLikertCount >= 1) {
      kind = 'LIKERT';
    } else {
      kind = 'METADATA';
    }

    // Detect 4-point scale when purely numeric 1..4 with >= 15 responses and zero 5s
    const maxObserved = numericValues.length > 0 ? Math.max(...numericValues) : 5;
    const scaleMax: 4 | 5 =
      kind === 'LIKERT' && hasPureNumericOnly && !hasExplicit5 && maxObserved === 4 && numericValues.length >= 15
        ? 4
        : 5;

    return {
      columnName: col,
      kind,
      domain: guessEvalDomain(col, activeDomains),
      sampleValues: nonEmpty.slice(0, 3),
      validLikertCount,
      nonEmptyCount,
      reverseScored: false,
      scaleMax,
    };
  });

  const baseDataset: ParsedSurveyDataset = {
    group,
    fileName,
    encoding,
    sheetName,
    availableSheets,
    rowCount: rawRows.length,
    columns,
    rows: [],
    rawRows,
  };

  return rebuildRowsWithMappings(baseDataset, columns);
}

export function parseSurveyCsvText(
  csvText: string,
  group: RespondentGroup,
  fileName: string,
  encoding: 'UTF-8' | 'EUC-KR' = 'UTF-8',
  activeDomains?: string[],
): ParsedSurveyDataset {
  const parsed = Papa.parse<Record<string, string>>(csvText.trim(), {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (header) => header.trim(),
  });

  const headers = (parsed.meta.fields ?? []).filter((h) => h.length > 0);
  const rawRows = parsed.data.map((row) => {
    const clean: Record<string, string> = {};
    for (const h of headers) {
      clean[h] = String(row[h] ?? '');
    }
    return clean;
  });

  return buildDatasetFromRawRows({
    headers,
    rawRows,
    group,
    fileName,
    encoding,
    activeDomains,
  });
}

/**
 * Detects respondent group from an Excel sheet name for multi-sheet unified workbooks.
 */
export function detectGroupFromSheetName(sheetName: string): RespondentGroup | null {
  const s = sheetName.trim();
  if (/학생|student/i.test(s) && !/학부모/.test(s)) return 'STUDENT';
  if (/학부모|보호자|parent/i.test(s)) return 'PARENT';
  if (/교직원|교원|교사|선생|teacher|staff/i.test(s)) return 'TEACHER';
  return null;
}

/**
 * Inspects sheet names in an `.xlsx`/`.xls` file without full parsing.
 */
export async function listExcelSheetNames(buffer: ArrayBuffer): Promise<string[]> {
  const XLSX = await import('xlsx');
  const workbook = XLSX.read(buffer, { type: 'array', bookSheets: true });
  return workbook.SheetNames ?? [];
}

/**
 * Lazily imports SheetJS (`xlsx`) to parse `.xlsx`/`.xls` survey exports from Eureka, NEIS, or Google Forms.
 * Supports explicit `targetSheetName`, skips summary-only sheets if an obvious raw-response sheet exists,
 * and returns `availableSheets` so the user can switch sheets in the UI.
 */
export async function parseSurveyExcelBytes(
  buffer: ArrayBuffer,
  group: RespondentGroup,
  fileName: string,
  activeDomains?: string[],
  targetSheetName?: string,
): Promise<ParsedSurveyDataset> {
  const XLSX = await import('xlsx');
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetNames = workbook.SheetNames ?? [];
  if (sheetNames.length === 0) {
    throw new Error('엑셀 파일에 유효한 시트가 없습니다.');
  }

  let selectedSheetName = targetSheetName && sheetNames.includes(targetSheetName)
    ? targetSheetName
    : undefined;

  if (!selectedSheetName) {
    // Prefer a sheet whose name matches the target respondent group
    const groupMatched = sheetNames.find((name) => detectGroupFromSheetName(name) === group);
    // Or prefer a raw response sheet over a summary sheet
    const rawMatched = sheetNames.find((name) => /원본|응답|설문|raw|response/i.test(name));
    selectedSheetName = groupMatched ?? rawMatched ?? sheetNames[0];
  }

  const sheet = workbook.Sheets[selectedSheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });

  // Locate first non-empty header row
  const headerRowIdx = matrix.findIndex(
    (row) => Array.isArray(row) && row.filter((cell) => String(cell ?? '').trim().length > 0).length >= 2,
  );
  if (headerRowIdx < 0) {
    throw new Error(`엑셀 시트("${selectedSheetName}")에서 설문 문항 헤더 행을 찾지 못했습니다.`);
  }

  const rawHeaders = (matrix[headerRowIdx] as unknown[]).map((h, i) => {
    const text = String(h ?? '').trim();
    return text || `열_${i + 1}`;
  });

  // Deduplicate identical header names cleanly
  const seen = new Map<string, number>();
  const headers = rawHeaders.map((h) => {
    const count = seen.get(h) ?? 0;
    seen.set(h, count + 1);
    return count === 0 ? h : `${h} (${count + 1})`;
  });

  const rawRows: Array<Record<string, string>> = [];
  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    const rowArr = matrix[r] as unknown[];
    if (!Array.isArray(rowArr)) continue;
    const obj: Record<string, string> = {};
    let hasValue = false;
    for (let c = 0; c < headers.length; c++) {
      const val = String(rowArr[c] ?? '').trim();
      if (val) hasValue = true;
      obj[headers[c]] = val;
    }
    if (hasValue) rawRows.push(obj);
  }

  return buildDatasetFromRawRows({
    headers,
    rawRows,
    group,
    fileName,
    encoding: 'XLSX',
    sheetName: selectedSheetName,
    availableSheets: sheetNames,
    activeDomains,
  });
}

/**
 * Parses a unified multi-sheet `.xlsx` workbook containing 학생 / 학부모 / 교직원 sheets at once.
 */
export async function parseMultiPartyExcelWorkbook(
  buffer: ArrayBuffer,
  fileName: string,
  activeDomains?: string[],
): Promise<Partial<Record<RespondentGroup, ParsedSurveyDataset>>> {
  const sheetNames = await listExcelSheetNames(buffer);
  const result: Partial<Record<RespondentGroup, ParsedSurveyDataset>> = {};

  for (const sheetName of sheetNames) {
    const group = detectGroupFromSheetName(sheetName);
    if (!group || result[group]) continue;
    try {
      const ds = await parseSurveyExcelBytes(buffer, group, fileName, activeDomains, sheetName);
      if (ds.rowCount > 0) {
        result[group] = ds;
      }
    } catch {
      // Skip unparseable auxiliary sheets
    }
  }
  return result;
}

export async function parseSurveyFile(
  file: File,
  group: RespondentGroup,
  activeDomains?: string[],
  targetSheetName?: string,
): Promise<ParsedSurveyDataset> {
  const lower = file.name.toLowerCase();
  const buffer = await file.arrayBuffer();
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
    return parseSurveyExcelBytes(buffer, group, file.name, activeDomains, targetSheetName);
  }
  const { text, encoding } = decodeSurveyCsvBytes(buffer);
  return parseSurveyCsvText(text, group, file.name, encoding, activeDomains);
}

/**
 * Re-synchronizes column domains when the user switches school-level presets or deletes/adds custom domains.
 */
export function resyncDatasetDomains(
  dataset: ParsedSurveyDataset,
  activeDomains: string[],
): ParsedSurveyDataset {
  const normalized = normalizeDomainList(activeDomains);
  const updatedColumns = dataset.columns.map((col) => {
    const stillValid = normalized.includes(col.domain) && col.domain !== '기타';
    const nextDomain = stillValid ? col.domain : guessEvalDomain(col.columnName, normalized);
    return { ...col, domain: nextDomain };
  });
  return rebuildRowsWithMappings(dataset, updatedColumns);
}

/**
 * Rebuilds parsed survey rows when a user changes column kind (LIKERT / OPEN_ENDED / SEGMENT / METADATA / EXCLUDED),
 * domain assignment, 4-point scale toggle, or reverse scoring.
 */
export function rebuildRowsWithMappings(
  dataset: ParsedSurveyDataset,
  updatedColumns: SurveyColumnMapping[],
  overrideRawRows?: Array<Record<string, string>>,
): ParsedSurveyDataset {
  const sourceRows = overrideRawRows ?? dataset.rawRows;

  if (!sourceRows || sourceRows.length === 0) {
    // Fallback if dataset came from a legacy snapshot without rawRows: only update column metadata
    return {
      ...dataset,
      columns: updatedColumns,
    };
  }

  const rows: SurveyRow[] = sourceRows.map((raw, idx) => {
    const likertScores: Record<string, number> = {};
    const openEndedTexts: Record<string, string> = {};
    const segments: Record<string, string> = {};

    for (const col of updatedColumns) {
      if (col.kind === 'METADATA' || col.kind === 'EXCLUDED') continue;
      const val = (raw[col.columnName] ?? '').trim();
      if (!val) continue;
      if (col.kind === 'LIKERT') {
        const rawScore = normalizeLikertValue(val);
        if (rawScore !== null) {
          likertScores[col.columnName] = transformLikertScore(rawScore, {
            scaleMax: col.scaleMax ?? 5,
            reverseScored: Boolean(col.reverseScored),
          });
        }
      } else if (col.kind === 'OPEN_ENDED') {
        if (val.length >= 2 && !/^[-.~!?\s]+$/.test(val)) {
          openEndedTexts[col.columnName] = val;
        }
      } else if (col.kind === 'SEGMENT') {
        segments[col.columnName] = val;
      }
    }

    return {
      rowIndex: idx + 1,
      group: dataset.group,
      likertScores,
      openEndedTexts,
      ...(Object.keys(segments).length > 0 ? { segments } : {}),
    };
  });

  return {
    ...dataset,
    columns: updatedColumns,
    rows,
    rowCount: rows.length,
    rawRows: sourceRows,
  };
}
