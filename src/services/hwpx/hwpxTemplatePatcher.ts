import JSZip from 'jszip';
import type { CurriculumEvalReport } from '../../types/evalBridge';
import { buildSimpleHwpxBytes } from './evalReportHwpxBuilder';
import { MIMETYPE_CONTENT } from './templates/containerXml';
import { escapeXml } from './xmlEscape';

export interface TemplatePlaceholderSpec {
  token: string;
  label: string;
  description: string;
}

export const SUPPORTED_HWPX_PLACEHOLDERS: TemplatePlaceholderSpec[] = [
  { token: '{{학교명}}', label: '학교명', description: '학교 이름 (예: 한빛중학교)' },
  { token: '{{학교급}}', label: '학교급', description: '초등학교 / 중학교 / 고등학교 / 특수학교' },
  { token: '{{학년도}}', label: '평가 학년도', description: '평가 대상 학년도 (예: 2026)' },
  { token: '{{차년도}}', label: '차년도', description: '개선계획 적용 학년도 (예: 2027)' },
  { token: '{{작성일}}', label: '작성일', description: '오늘 날짜 (YYYY. M. D.)' },
  { token: '{{교육비전}}', label: '중점 교육목표', description: '학교 중점 교육목표/비전' },
  { token: '{{참여인원}}', label: '3주체 참여 현황', description: '학생·학부모·교직원 참여 인원 요약' },
  { token: '{{종합요약}}', label: '삼각검증 종합 요약', description: '평가 결과 핵심 요약문' },
  { token: '{{영역통계요약}}', label: '영역별 3주체 점수', description: '영역별 3주체 평균 및 Gap 요약 텍스트' },
  { token: '{{인식괴리요약}}', label: '인식 괴리 TOP 진단', description: '삼각검증 인식 괴리 진단 목록' },
  { token: '{{SWOT강점}}', label: 'SWOT 강점', description: '강점(Strengths) 항목 목록' },
  { token: '{{SWOT약점}}', label: 'SWOT 약점', description: '약점(Weaknesses) 항목 목록' },
  { token: '{{SWOT기회}}', label: 'SWOT 기회', description: '기회(Opportunities) 항목 목록' },
  { token: '{{SWOT위협}}', label: 'SWOT 위협', description: '위협(Threats) 항목 목록' },
  { token: '{{개선과제}}', label: '차년도 개선 과제', description: '차년도 중점 개선 과제(SMART) 목록' },
  { token: '{{대토론회안건}}', label: '대토론회 발제 안건', description: '교직원 워크숍 분임 토의 질문 목록' },
];

export function buildPlaceholderValueMap(report: CurriculumEvalReport): Record<string, string> {
  const { schoolProfile, quantSummary, blindSpots, swotAnalysis, nextYearActionPlan, workshopDiscussionPrompts } =
    report;
  const dateStr = new Date().toLocaleDateString('ko-KR');

  const domainLines = quantSummary.domainScores
    .map((d) => {
      const flag = d.isBlindSpot
        ? ` [괴리 +${d.gapMax.toFixed(2)}]`
        : d.isTeacherBurnoutGap
          ? ` [교직원소진 ${d.gapMin.toFixed(2)}]`
          : '';
      return `• ${d.domain}: 학생 ${d.student?.mean.toFixed(2) ?? '-'} / 학부모 ${d.parent?.mean.toFixed(2) ?? '-'} / 교직원 ${d.teacher?.mean.toFixed(2) ?? '-'} (균등 긍정률 ${d.overallPositiveRate.toFixed(1)}%)${flag}`;
    })
    .join('\n');

  const blindSpotLines = blindSpots
    .map(
      (bs, idx) =>
        `${idx + 1}. [${bs.domain}] ${bs.title} — ${bs.quantEvidence} / 원인: ${bs.rootCause}`,
    )
    .join('\n');

  const actionLines = nextYearActionPlan
    .map(
      (a, idx) =>
        `${idx + 1}. [${a.priority}/${a.domain}] ${a.nextYearGoal} (담당: ${a.ownerDepartment}, 시기: ${a.timeline}, 지표: ${a.successMetric})`,
    )
    .join('\n');

  const workshopLines = workshopDiscussionPrompts
    .map(
      (w, idx) =>
        `안건 ${idx + 1}. [${w.relatedDomain}] ${w.agendaTitle} — ${w.guidingQuestions.join(' / ')}`,
    )
    .join('\n');

  return {
    '{{학교명}}': schoolProfile.schoolName,
    '{{학교급}}': schoolProfile.schoolLevel,
    '{{학년도}}': String(schoolProfile.academicYear),
    '{{차년도}}': String(schoolProfile.nextAcademicYear),
    '{{작성일}}': dateStr,
    '{{교육비전}}': schoolProfile.visionOrGoal || '',
    '{{참여인원}}': `총 ${quantSummary.totalRespondents}명 (학생 ${quantSummary.respondentCounts.STUDENT}명, 학부모 ${quantSummary.respondentCounts.PARENT}명, 교직원 ${quantSummary.respondentCounts.TEACHER}명)`,
    '{{종합요약}}': report.executiveSummary,
    '{{영역통계요약}}': domainLines,
    '{{인식괴리요약}}': blindSpotLines,
    '{{SWOT강점}}': swotAnalysis.strengths.map((s) => `• ${s}`).join('\n'),
    '{{SWOT약점}}': swotAnalysis.weaknesses.map((w) => `• ${w}`).join('\n'),
    '{{SWOT기회}}': swotAnalysis.opportunities.map((o) => `• ${o}`).join('\n'),
    '{{SWOT위협}}': swotAnalysis.threats.map((t) => `• ${t}`).join('\n'),
    '{{개선과제}}': actionLines,
    '{{대토론회안건}}': workshopLines,
  };
}

/**
 * Coalesces split `<hp:t>` runs inside a paragraph when a placeholder like `{{학교명}}`
 * was fragmented by Hancom Hangul into `<hp:t>{{</hp:t>...<hp:t>학교명</hp:t>...<hp:t>}}</hp:t>`.
 */
function replacePlaceholdersInSectionXml(
  sectionXml: string,
  valueMap: Record<string, string>,
): { xml: string; replacedTokens: string[] } {
  const replacedSet = new Set<string>();

  // First pass: direct replacement inside single <hp:t> nodes
  let updatedXml = sectionXml;
  for (const [token, value] of Object.entries(valueMap)) {
    if (updatedXml.includes(token)) {
      updatedXml = updatedXml.split(token).join(escapeXml(value));
      replacedSet.add(token);
    }
  }

  // Second pass: handle fragmented runs inside <hp:p>...</hp:p> that contain "{{" and "}}"
  updatedXml = updatedXml.replace(
    /<(?:[a-zA-Z0-9_-]+:)?p\b[^>]*>[\s\S]*?<\/(?:[a-zA-Z0-9_-]+:)?p>/g,
    (paraXml) => {
      if (!paraXml.includes('{{') || !paraXml.includes('}}')) {
        return paraXml;
      }
      const tMatches = [
        ...paraXml.matchAll(
          /(<(?:[a-zA-Z0-9_-]+:)?t(?:\s[^>]*)?>)([\s\S]*?)(<\/(?:[a-zA-Z0-9_-]+:)?t>)/g,
        ),
      ];
      if (tMatches.length <= 1) return paraXml;

      const joined = tMatches.map((m) => m[2]).join('');
      let replacedJoined = joined;
      let changed = false;
      for (const [token, value] of Object.entries(valueMap)) {
        if (replacedJoined.includes(token)) {
          replacedJoined = replacedJoined.split(token).join(escapeXml(value));
          replacedSet.add(token);
          changed = true;
        }
      }
      if (!changed) return paraXml;

      // Put merged text into the first <hp:t> and clear subsequent <hp:t> runs in this paragraph
      let tIndex = 0;
      return paraXml.replace(
        /(<(?:[a-zA-Z0-9_-]+:)?t(?:\s[^>]*)?>)([\s\S]*?)(<\/(?:[a-zA-Z0-9_-]+:)?t>)/g,
        (_full, openTag, _inner, closeTag) => {
          const idx = tIndex++;
          return idx === 0 ? `${openTag}${replacedJoined}${closeTag}` : `${openTag}${closeTag}`;
        },
      );
    },
  );

  return { xml: updatedXml, replacedTokens: [...replacedSet] };
}

/**
 * Inspects an uploaded `.hwpx` template and lists all `{{...}}` placeholders found across its sections.
 */
export async function inspectHwpxTemplatePlaceholders(
  input: ArrayBuffer | Uint8Array,
): Promise<string[]> {
  const zip = await JSZip.loadAsync(input);
  const found = new Set<string>();
  const sectionFiles = Object.keys(zip.files).filter(
    (n) => /^Contents\/section\d+\.xml$/i.test(n) && !zip.files[n].dir,
  );
  for (const name of sectionFiles) {
    const xml = await zip.files[name].async('string');
    const plain = [...xml.matchAll(/<(?:[a-zA-Z0-9_-]+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?t>/g)]
      .map((m) => m[1])
      .join('');
    for (const m of plain.matchAll(/\{\{[가-힣a-zA-Z0-9_]+\}\}/g)) {
      found.add(m[0]);
    }
  }
  return [...found];
}

/**
 * Patches a school's existing `.hwpx` form template with EvalBridge report values,
 * preserving all original fonts, margins, tables, and KS X 6101 `mimetype` STORE ordering.
 */
export async function patchHwpxTemplateWithReport(
  templateBuffer: ArrayBuffer | Uint8Array,
  report: CurriculumEvalReport,
): Promise<{ bytes: Uint8Array; replacedTokens: string[] }> {
  const srcZip = await JSZip.loadAsync(templateBuffer);
  const outZip = new JSZip();
  const valueMap = buildPlaceholderValueMap(report);
  const allReplaced = new Set<string>();

  // Write mimetype FIRST and UNCOMPRESSED (STORE)
  const mimeEntry = srcZip.file('mimetype');
  const mimeContent = mimeEntry ? await mimeEntry.async('string') : MIMETYPE_CONTENT;
  outZip.file('mimetype', mimeContent, { compression: 'STORE' });

  for (const [path, fileObj] of Object.entries(srcZip.files)) {
    if (path === 'mimetype' || fileObj.dir) continue;
    if (/^Contents\/section\d+\.xml$/i.test(path)) {
      const xml = await fileObj.async('string');
      const patched = replacePlaceholdersInSectionXml(xml, valueMap);
      patched.replacedTokens.forEach((t) => allReplaced.add(t));
      outZip.file(path, patched.xml, { compression: 'DEFLATE' });
    } else if (/^BinData\//i.test(path)) {
      const bin = await fileObj.async('uint8array');
      outZip.file(path, bin, { compression: 'STORE' });
    } else {
      const data = await fileObj.async('uint8array');
      outZip.file(path, data, { compression: 'DEFLATE' });
    }
  }

  const bytes = await outZip.generateAsync({
    type: 'uint8array',
    mimeType: MIMETYPE_CONTENT,
    compression: 'DEFLATE',
  });
  return { bytes, replacedTokens: [...allReplaced] };
}

/**
 * Generates a starter `.hwpx` template pre-populated with `{{placeholder}}` tokens
 * that schools can customize in Hancom Hangul and upload back into EvalBridge.
 */
export async function buildStarterHwpxTemplateBlob(): Promise<Blob> {
  const bytes = await buildSimpleHwpxBytes({
    title: '{{학년도}}학년도 {{학교명}} 교육과정 평가 및 {{차년도}}학년도 개선 계획 (학교 자체 양식 견본)',
    paragraphs: [
      '학교급: {{학교급}} | 작성일: {{작성일}} | 중점 교육목표: {{교육비전}}',
      '1. 참여 현황: {{참여인원}}',
      '2. 종합 평가 요약: {{종합요약}}',
      '3. 영역별 3주체 만족도 요약:\n{{영역통계요약}}',
      '4. 인식 괴리(Blind Spot) 진단:\n{{인식괴리요약}}',
      '5. 차년도 중점 개선 과제:\n{{개선과제}}',
      '6. 교직원 대토론회 발제 안건:\n{{대토론회안건}}',
    ],
    table: {
      headers: ['강점(S)', '약점(W)', '기회(O)', '위협(T)'],
      rows: [['{{SWOT강점}}', '{{SWOT약점}}', '{{SWOT기회}}', '{{SWOT위협}}']],
    },
  });
  return new Blob([bytes.buffer as ArrayBuffer], { type: MIMETYPE_CONTENT });
}
