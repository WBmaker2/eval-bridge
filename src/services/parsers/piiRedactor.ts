import type {
  OpenEndedItem,
  PiiAuditSummary,
  PiiCategory,
  PiiMatchDetail,
  PiiRedactionResult,
} from '../../types/evalBridge';

// Common Korean surnames to avoid false positives on ordinary nouns before "선생님" (e.g., "담임 선생님", "영어 선생님")
const KOREAN_SURNAMES =
  '김이박최정강조윤장임한오서신권황안송류전홍고문양손배조백허유남심노정하곽성차주우구신임나전민유진지엄채원천방공강현함변염양변여추노도소신석선설마길주연방위표명기반왕금옥육인맹제모장남탁국여진어은편구용';

// Common subject/role words that should NOT be mistaken for a person's name
const NON_NAME_WORDS = new Set([
  '담임',
  '부담임',
  '교과',
  '영어',
  '수학',
  '국어',
  '과학',
  '사회',
  '체육',
  '음악',
  '미술',
  '도덕',
  '역사',
  '정보',
  '기술',
  '가정',
  '보건',
  '영양',
  '사서',
  '상담',
  '특수',
  '전담',
  '방과후',
  '돌봄',
  '원어민',
  '교장',
  '교감',
  '부장',
  '연구',
  '교무',
  '학생',
  '학부모',
  '우리',
  '모든',
  '여러',
  '각반',
  '학년',
  '신규',
  '기간제',
  '모든반',
  '친절한',
  '열정적',
]);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export interface RedactOptions {
  staffNames?: string[];
}

/**
 * Redacts PII (phone numbers, emails, RRN/ID numbers, class/student numbers,
 * registered staff names, and Korean name patterns next to school titles)
 * strictly on the client before any data leaves the browser.
 */
export function redactPiiText(input: string, options: RedactOptions = {}): PiiRedactionResult {
  if (!input) {
    return { redactedText: '', matches: [], maskedCount: 0 };
  }

  let text = input;
  const matches: PiiMatchDetail[] = [];

  const applyReplace = (
    regex: RegExp,
    category: PiiCategory,
    replacer: (match: string, ...args: string[]) => string | null,
  ) => {
    text = text.replace(regex, (fullMatch, ...args) => {
      const replacement = replacer(fullMatch, ...args);
      if (replacement === null || replacement === fullMatch) {
        return fullMatch;
      }
      matches.push({ category, original: fullMatch, replacement });
      return replacement;
    });
  };

  // 1. Registered staff/teacher roster names (longest first)
  const cleanedStaff = (options.staffNames ?? [])
    .map((n) => n.trim())
    .filter((n) => n.length >= 2)
    .sort((a, b) => b.length - a.length);

  if (cleanedStaff.length > 0) {
    const staffRegex = new RegExp(cleanedStaff.map(escapeRegex).join('|'), 'g');
    applyReplace(staffRegex, 'STAFF_NAME', () => '[실명 비식별]');
  }

  // 2. Korean resident registration / long personal ID patterns
  applyReplace(/\b\d{6}[-\s]?\d{7}\b/g, 'ID_NUMBER', () => '[식별번호 비식별]');

  // 3. Phone numbers (mobile 010/011/etc. and Korean landlines 02, 031~064)
  applyReplace(
    /(?<!\d)(?:01[016789]|02|0[3-6][1-5])[-\s.]?\d{3,4}[-\s.]?\d{4}(?!\d)/g,
    'PHONE',
    () => '[연락처 비식별]',
  );

  // 4. Email addresses
  applyReplace(
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
    'EMAIL',
    () => '[이메일 비식별]',
  );

  // 5. Grade / Class / Student number combinations
  // e.g. "3학년 2반 15번", "3학년 2반", "2반 11번", "3-2반", "3-2 15번"
  applyReplace(
    /\d{1,2}\s*학년\s*\d{1,2}\s*반(?:\s*\d{1,2}\s*번)?/g,
    'CLASS_INFO',
    () => '[학급정보 비식별]',
  );
  applyReplace(
    /(?<!\d)\d{1,2}\s*반\s*\d{1,2}\s*번(?!\d)/g,
    'CLASS_INFO',
    () => '[학급정보 비식별]',
  );
  applyReplace(
    /(?<!\d)[1-6]\s*-\s*\d{1,2}\s*(?:반|\d{1,2}\s*번)(?!\d)/g,
    'CLASS_INFO',
    () => '[학급정보 비식별]',
  );

  // 6. Korean person names paired with school roles/titles
  // e.g., "김철수 담임선생님", "이영희 선생님", "박민수 교사", "최유진 학생", "홍길동 군", "김OO 쌤"
  const surnameClass = `[${KOREAN_SURNAMES}]`;
  const titlePattern =
    '(?:담임\\s*선생님|담임\\s*교사|담임\\s*쌤|선생님|교사|부장님|부장|교장님|교감님|쌤|학생|어린이|군|양|어머니|아버지|학부모님?)';
  const nameWithTitleRegex = new RegExp(
    `(${surnameClass}[가-힣○●O0*]{1,3})(\\s*)(${titlePattern})`,
    'g',
  );

  applyReplace(nameWithTitleRegex, 'NAME_PATTERN', (_full, namePart, spacePart, titlePart) => {
    if (NON_NAME_WORDS.has(namePart)) {
      return null;
    }
    // Avoid masking words like "학년" or "학생" if matched accidentally
    if (/(?:학년|반장|부반장|회장|교육|수업|평가|급식|학교|교실|운동|체험)$/.test(namePart)) {
      return null;
    }
    return `[실명 비식별]${spacePart}${titlePart}`;
  });

  // 7. Role followed by Korean 3-char name: "담임 김철수", "교사 이영희", "학생 박민수"
  const titleThenNameRegex = new RegExp(
    `(담임(?:선생님|교사)?|선생님|교사|학생)(\\s+)(${surnameClass}[가-힣]{2})(?![가-힣])`,
    'g',
  );
  applyReplace(titleThenNameRegex, 'NAME_PATTERN', (_full, titlePart, spacePart, namePart) => {
    if (NON_NAME_WORDS.has(namePart)) {
      return null;
    }
    return `${titlePart}${spacePart}[실명 비식별]`;
  });

  return {
    redactedText: text,
    matches,
    maskedCount: matches.length,
  };
}

export function auditAndRedactOpenEnded(
  items: Array<{ id: string; group: OpenEndedItem['group']; columnName: string; rawText: string }>,
  options: RedactOptions = {},
): { items: OpenEndedItem[]; summary: PiiAuditSummary } {
  const byCategory: Record<PiiCategory, number> = {
    PHONE: 0,
    EMAIL: 0,
    ID_NUMBER: 0,
    CLASS_INFO: 0,
    STAFF_NAME: 0,
    NAME_PATTERN: 0,
  };

  const samples: PiiAuditSummary['samples'] = [];
  let responsesWithPii = 0;
  let totalMaskedTokens = 0;

  const redactedItems: OpenEndedItem[] = items.map((item) => {
    const res = redactPiiText(item.rawText, options);
    if (res.maskedCount > 0) {
      responsesWithPii += 1;
      totalMaskedTokens += res.maskedCount;
      const cats = new Set<PiiCategory>();
      for (const m of res.matches) {
        byCategory[m.category] += 1;
        cats.add(m.category);
      }
      if (samples.length < 15) {
        samples.push({
          id: item.id,
          group: item.group,
          before: item.rawText,
          after: res.redactedText,
          categories: [...cats],
        });
      }
    }
    return {
      ...item,
      redactedText: res.redactedText,
      maskedCount: res.maskedCount,
    };
  });

  return {
    items: redactedItems,
    summary: {
      totalResponsesChecked: items.length,
      responsesWithPii,
      totalMaskedTokens,
      byCategory,
      samples,
    },
  };
}
