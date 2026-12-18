import type {
  DepartmentReflectionDoc,
  OpenEndedItem,
  PiiAuditSample,
  PiiAuditSummary,
  PiiCategory,
  PiiMatchDetail,
  PiiRedactionResult,
} from '../../types/evalBridge';

// Common Korean surnames to avoid false positives on ordinary nouns before "선생님"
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
  '늘봄',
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
  customBlocklist?: string[];
  allowlist?: string[];
}

export function parseKeywordList(raw: string): string[] {
  return raw
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);
}

/**
 * Redacts PII (phone numbers, emails, RRN/ID numbers, class/student numbers,
 * registered staff names, custom blocklist terms, and Korean name patterns next to school titles)
 * strictly on the client before any data leaves the browser.
 * Supports allowlist tokens to prevent false-positive masking on school program names.
 */
export function redactPiiText(input: string, options: RedactOptions = {}): PiiRedactionResult {
  if (!input) {
    return { redactedText: '', matches: [], maskedCount: 0 };
  }

  // Temporarily protect allowlisted phrases using unique placeholders
  const cleanedAllow = (options.allowlist ?? [])
    .map((n) => n.trim())
    .filter((n) => n.length >= 2)
    .sort((a, b) => b.length - a.length);

  const allowPlaceholders: Array<{ token: string; original: string }> = [];
  let text = input;

  if (cleanedAllow.length > 0) {
    cleanedAllow.forEach((phrase, idx) => {
      const re = new RegExp(escapeRegex(phrase), 'g');
      if (re.test(text)) {
        const token = `\uE000ALLOW_${idx}\uE001`;
        allowPlaceholders.push({ token, original: phrase });
        text = text.replace(re, token);
      }
    });
  }

  const matches: PiiMatchDetail[] = [];

  const applyReplace = (
    regex: RegExp,
    category: PiiCategory,
    replacer: (match: string, ...args: string[]) => string | null,
  ) => {
    text = text.replace(regex, (fullMatch, ...args) => {
      if (fullMatch.includes('\uE000ALLOW_')) {
        return fullMatch;
      }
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

  // 1b. Custom blocklist terms (e.g., academy names, nicknames, apartment/location identifiers)
  const cleanedBlock = (options.customBlocklist ?? [])
    .map((n) => n.trim())
    .filter((n) => n.length >= 2)
    .sort((a, b) => b.length - a.length);

  if (cleanedBlock.length > 0) {
    const blockRegex = new RegExp(cleanedBlock.map(escapeRegex).join('|'), 'g');
    applyReplace(blockRegex, 'CUSTOM_BLOCK', () => '[민감어 비식별]');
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

  // 5. Grade / Class / Student number combinations (including shorthand "3-2 담임", "2-5 학생")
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
  applyReplace(
    /(?<!\d)([1-6]\s*-\s*\d{1,2})(\s*)(?=담임|선생님|교사|쌤|학생|교실|어머니|학부모)/g,
    'CLASS_INFO',
    (_full, _cls, sp) => `[학급정보 비식별]${sp}`,
  );

  // 5b. SNS / KakaoTalk / Instagram handles
  applyReplace(
    /(?:카톡|카카오톡|인스타|인스타그램|아이디|ID)\s*[:：]?\s*@?[a-zA-Z0-9._-]{3,24}/gi,
    'SNS_HANDLE',
    () => '[SNS/ID 비식별]',
  );
  applyReplace(
    /(?<![a-zA-Z0-9._%+-])@[a-zA-Z0-9._-]{3,24}\b/g,
    'SNS_HANDLE',
    () => '[SNS/ID 비식별]',
  );

  // 6. Korean person names paired with school roles/titles (including masked forms like 김ㅇㅇ, 박○○, 이**)
  const surnameClass = `[${KOREAN_SURNAMES}]`;
  const titlePattern =
    '(?:담임\\s*선생님|담임\\s*교사|담임\\s*쌤|선생님|교사|부장님|부장|교장님|교감님|쌤|학생|어린이|군|양|어머니|아버지|학부모님?)';
  const nameWithTitleRegex = new RegExp(
    `(${surnameClass}[가-힣○●O0*ㅇㄱ-ㅎ]{1,3})(\\s*)(${titlePattern})`,
    'g',
  );

  applyReplace(nameWithTitleRegex, 'NAME_PATTERN', (_full, namePart, spacePart, titlePart) => {
    if (NON_NAME_WORDS.has(namePart)) {
      return null;
    }
    if (/(?:학년|반장|부반장|회장|교육|수업|평가|급식|학교|교실|운동|체험)$/.test(namePart)) {
      return null;
    }
    return `[실명 비식별]${spacePart}${titlePart}`;
  });

  // 6b. Hangul initial-consonant 3-char names next to school titles (e.g., "ㄱㅊㅅ 선생님", "ㄱㅊㅅ 학생")
  const chosungWithTitleRegex = new RegExp(
    `([ㄱ-ㅎ]{2,3})(\\s*)(${titlePattern})`,
    'g',
  );
  applyReplace(chosungWithTitleRegex, 'NAME_PATTERN', (_full, _initials, spacePart, titlePart) => {
    return `[실명 비식별]${spacePart}${titlePart}`;
  });

  // 7. Role followed by Korean 3-char name: "담임 김철수", "교사 이영희", "학생 박민수"
  const titleThenNameRegex = new RegExp(
    `(담임(?:선생님|교사)?|선생님|교사|학생)(\\s+)(${surnameClass}[가-힣○●O0*ㅇ]{2})(?![가-힣])`,
    'g',
  );
  applyReplace(titleThenNameRegex, 'NAME_PATTERN', (_full, titlePart, spacePart, namePart) => {
    if (NON_NAME_WORDS.has(namePart)) {
      return null;
    }
    return `${titlePart}${spacePart}[실명 비식별]`;
  });

  // Restore allowlisted phrases
  for (const entry of allowPlaceholders) {
    text = text.split(entry.token).join(entry.original);
  }

  return {
    redactedText: text,
    matches,
    maskedCount: matches.length,
  };
}

export function auditAndRedactOpenEnded(
  items: Array<{ id: string; group: OpenEndedItem['group']; columnName: string; rawText: string }>,
  options: RedactOptions = {},
  departmentDocs: DepartmentReflectionDoc[] = [],
): {
  items: OpenEndedItem[];
  redactedDepartmentDocs: DepartmentReflectionDoc[];
  summary: PiiAuditSummary;
} {
  const byCategory: Record<PiiCategory, number> = {
    PHONE: 0,
    EMAIL: 0,
    ID_NUMBER: 0,
    CLASS_INFO: 0,
    STAFF_NAME: 0,
    NAME_PATTERN: 0,
    SNS_HANDLE: 0,
    CUSTOM_BLOCK: 0,
  };

  const samples: PiiAuditSample[] = [];
  let responsesWithPii = 0;
  let totalMaskedTokens = 0;
  let departmentMaskedTokens = 0;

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
      samples.push({
        id: item.id,
        group: item.group,
        sourceType: 'SURVEY',
        before: item.rawText,
        after: res.redactedText,
        categories: [...cats],
      });
    }
    return {
      ...item,
      redactedText: res.redactedText,
      maskedCount: res.maskedCount,
    };
  });

  // Dynamically redact and audit uploaded department reflection docs as well
  const redactedDepartmentDocs: DepartmentReflectionDoc[] = departmentDocs.map((doc) => {
    if (doc.fileType === 'pdf' && doc.pdfMode === 'SCANNED_MULTIMODAL') {
      return doc;
    }
    const res = redactPiiText(doc.rawText, options);
    if (res.maskedCount > 0) {
      totalMaskedTokens += res.maskedCount;
      departmentMaskedTokens += res.maskedCount;
      const rawLines = doc.rawText.split('\n');
      const redLines = res.redactedText.split('\n');
      for (const m of res.matches) {
        byCategory[m.category] += 1;
      }
      // Capture line-level before/after diffs from department docs for full Zero-PII transparency
      rawLines.forEach((line, lineIdx) => {
        const afterLine = redLines[lineIdx] ?? line;
        if (line !== afterLine) {
          const lineRes = redactPiiText(line, options);
          samples.push({
            id: `DOC-${doc.departmentName}-${lineIdx + 1}`,
            group: 'TEACHER',
            sourceType: 'DEPARTMENT_DOC',
            sourceLabel: `${doc.departmentName} (${doc.fileName})`,
            before: line.trim().slice(0, 220),
            after: afterLine.trim().slice(0, 220),
            categories: [...new Set(lineRes.matches.map((m) => m.category))],
          });
        }
      });
    }
    return {
      ...doc,
      redactedText: res.redactedText,
      maskedCount: res.maskedCount,
    };
  });

  return {
    items: redactedItems,
    redactedDepartmentDocs,
    summary: {
      totalResponsesChecked: items.length,
      responsesWithPii,
      totalMaskedTokens,
      departmentDocsChecked: departmentDocs.length,
      departmentMaskedTokens,
      byCategory,
      samples,
    },
  };
}
