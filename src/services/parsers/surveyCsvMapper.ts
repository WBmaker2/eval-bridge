import Papa from 'papaparse';
import type {
  EvalDomain,
  ParsedSurveyDataset,
  RespondentGroup,
  SurveyColumnMapping,
  SurveyRow,
} from '../../types/evalBridge';

const METADATA_HEADER_PATTERNS = [
  /타임스탬프|timestamp|제출\s*시간|응답\s*일시|응답\s*시간|참여\s*일시/i,
  /^(?:번호|no|id|순번|연번|응답자|학년|반|성별|소속|직위|직책|담당|구분)$/i,
];

const OPEN_ENDED_HEADER_PATTERNS = [
  /의견|건의|바라는\s*점|자유\s*서술|기타\s*의견|개선\s*사항|느낀\s*점|좋았던\s*점|아쉬운\s*점|제안|서술|주관식|하고\s*싶은\s*말/i,
];

const DOMAIN_KEYWORD_RULES: Array<{ domain: EvalDomain; pattern: RegExp }> = [
  {
    domain: '수업·평가',
    pattern: /수업|학습|교수|평가|수행평가|지필|성취|학력|기초학력|교과|교육과정|질문|탐구|디지털|에듀테크|독서/,
  },
  {
    domain: '생활지도·인성',
    pattern: /생활|인성|학교폭력|교우|친구|존중|배려|상담|마음|정서|규칙|질서|민주시민|자치|학생회|인권|예절/,
  },
  {
    domain: '체험학습·행사',
    pattern: /체험|행사|현장학습|수학여행|축제|운동회|체육대회|동아리|진로|캠프|발표회|공연|봉사/,
  },
  {
    domain: '방과후·돌봄',
    pattern: /방과후|돌봄|늘봄|특기적성|야간자율|자율학습|보충/,
  },
  {
    domain: '급식·시설·안전',
    pattern: /급식|식단|시설|화장실|교실|냉난방|안전|보건|위생|청결|등하교|통학|환경|운동장|도서관/,
  },
  {
    domain: '가정소통·행정',
    pattern: /소통|알림장|가정통신문|홈페이지|문자|연락|행정|민원|공개수업|학부모\s*상담|참여|안내|투명|청렴|업무/,
  },
];

/**
 * Normalizes diverse Korean survey Likert strings (Google Forms, Naver Forms, Eureka)
 * into a 1..5 integer. Returns null if the cell does not represent a 5-point Likert response.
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

  // Check negative phrases FIRST so "매우 불만족" / "전혀 그렇지 않다" never match positive substrings ("만족", "그렇다")
  // 1 point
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

  // 2 points
  if (
    /^(그렇지않다|그렇지않은편이다|약간그렇지않다|다소그렇지않다|불만족한다?|불만족|대체로그렇지않다|아니다|동의하지않는다?|미흡|부족)$/.test(
      compact,
    ) ||
    compact.includes('그렇지않') ||
    compact.includes('불만족')
  ) {
    return 2;
  }

  // 3 points
  if (/^(보통이다|보통|그저그렇다|중간|어느쪽도아니다)$/.test(compact) || compact === '보통') {
    return 3;
  }

  // 5 points
  if (
    /^(매우그렇다|매우만족한다?|매우만족|아주그렇다|아주만족|매우동의한다?|매우긍정적|매우우수|최상)$/.test(
      compact,
    ) ||
    ((compact.includes('매우') || compact.includes('아주')) &&
      (compact.includes('그렇다') || compact.includes('만족') || compact.includes('동의')))
  ) {
    return 5;
  }

  // 4 points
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

export function guessEvalDomain(columnName: string): EvalDomain {
  for (const rule of DOMAIN_KEYWORD_RULES) {
    if (rule.pattern.test(columnName)) {
      return rule.domain;
    }
  }
  return '기타';
}

/**
 * Decodes ArrayBuffer CSV bytes automatically handling UTF-8 (with BOM) and EUC-KR/CP949.
 */
export function decodeSurveyCsvBytes(buffer: ArrayBuffer): { text: string; encoding: 'UTF-8' | 'EUC-KR' } {
  const bytes = new Uint8Array(buffer);

  // Strip UTF-8 BOM if present
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    const text = new TextDecoder('utf-8').decode(bytes.subarray(3));
    return { text, encoding: 'UTF-8' };
  }

  try {
    const utf8Strict = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { text: utf8Strict, encoding: 'UTF-8' };
  } catch {
    // Fallback to EUC-KR (standard Korean government / Eureka CSV export)
    const eucKr = new TextDecoder('euc-kr').decode(bytes);
    return { text: eucKr, encoding: 'EUC-KR' };
  }
}

export function parseSurveyCsvText(
  csvText: string,
  group: RespondentGroup,
  fileName: string,
  encoding: 'UTF-8' | 'EUC-KR' = 'UTF-8',
): ParsedSurveyDataset {
  const parsed = Papa.parse<Record<string, string>>(csvText.trim(), {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (header) => header.trim(),
  });

  const headers = (parsed.meta.fields ?? []).filter((h) => h.length > 0);
  const rawRows = parsed.data;

  // Analyze each column to classify as LIKERT, OPEN_ENDED, or METADATA
  const columns: SurveyColumnMapping[] = headers.map((col) => {
    const nonEmpty: string[] = [];
    let validLikertCount = 0;
    let totalLen = 0;

    for (const row of rawRows) {
      const val = (row[col] ?? '').trim();
      if (!val) continue;
      nonEmpty.push(val);
      totalLen += val.length;
      if (normalizeLikertValue(val) !== null) {
        validLikertCount += 1;
      }
    }

    const nonEmptyCount = nonEmpty.length;
    const likertRatio = nonEmptyCount > 0 ? validLikertCount / nonEmptyCount : 0;
    const avgLen = nonEmptyCount > 0 ? totalLen / nonEmptyCount : 0;
    const isMetaHeader = METADATA_HEADER_PATTERNS.some((p) => p.test(col));
    const isOpenHeader = OPEN_ENDED_HEADER_PATTERNS.some((p) => p.test(col));

    let kind: SurveyColumnMapping['kind'];
    if (isMetaHeader) {
      kind = 'METADATA';
    } else if (likertRatio >= 0.7 && validLikertCount >= 1) {
      kind = 'LIKERT';
    } else if (isOpenHeader || (avgLen >= 10 && likertRatio < 0.3)) {
      kind = 'OPEN_ENDED';
    } else if (likertRatio >= 0.5 && validLikertCount >= 1) {
      kind = 'LIKERT';
    } else {
      kind = 'METADATA';
    }

    return {
      columnName: col,
      kind,
      domain: guessEvalDomain(col),
      sampleValues: nonEmpty.slice(0, 3),
      validLikertCount,
      nonEmptyCount,
    };
  });

  const rows: SurveyRow[] = rawRows.map((raw, idx) => {
    const likertScores: Record<string, number> = {};
    const openEndedTexts: Record<string, string> = {};

    for (const col of columns) {
      const val = (raw[col.columnName] ?? '').trim();
      if (!val) continue;
      if (col.kind === 'LIKERT') {
        const score = normalizeLikertValue(val);
        if (score !== null) {
          likertScores[col.columnName] = score;
        }
      } else if (col.kind === 'OPEN_ENDED') {
        // Ignore trivial filler entries like ".", "-", "없음" only during extraction if desired,
        // or keep meaningful responses (>= 2 chars and not pure punctuation)
        if (val.length >= 2 && !/^[-.~!?\s]+$/.test(val)) {
          openEndedTexts[col.columnName] = val;
        }
      }
    }

    return {
      rowIndex: idx + 1,
      group,
      likertScores,
      openEndedTexts,
    };
  });

  return {
    group,
    fileName,
    encoding,
    rowCount: rows.length,
    columns,
    rows,
  };
}

export function rebuildRowsWithMappings(
  dataset: ParsedSurveyDataset,
  rawRowsTextMap: Array<Record<string, string>>,
  updatedColumns: SurveyColumnMapping[],
): ParsedSurveyDataset {
  const rows: SurveyRow[] = rawRowsTextMap.map((raw, idx) => {
    const likertScores: Record<string, number> = {};
    const openEndedTexts: Record<string, string> = {};

    for (const col of updatedColumns) {
      const val = (raw[col.columnName] ?? '').trim();
      if (!val) continue;
      if (col.kind === 'LIKERT') {
        const score = normalizeLikertValue(val);
        if (score !== null) likertScores[col.columnName] = score;
      } else if (col.kind === 'OPEN_ENDED') {
        if (val.length >= 2 && !/^[-.~!?\s]+$/.test(val)) {
          openEndedTexts[col.columnName] = val;
        }
      }
    }

    return {
      rowIndex: idx + 1,
      group: dataset.group,
      likertScores,
      openEndedTexts,
    };
  });

  return {
    ...dataset,
    columns: updatedColumns,
    rows,
  };
}
