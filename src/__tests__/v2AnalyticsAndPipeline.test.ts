import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { generateDemoEvalBundle } from '../services/demo/sampleEvalData';
import { buildEvalReportPptxBlob } from '../services/export/pptxReportBuilder';
import {
  buildGoogleFormsAppsScript,
  buildNextYearSurveyCsv,
  buildNextYearSurveyHwpxBlob,
  generateNextYearSurveyBlueprint,
} from '../services/export/surveyDesigner';
import {
  mergeWorkshopConsensusIntoPlan,
  runEvalCopilotQuery,
  runLocalDemoSynthesis,
} from '../services/gemini/evalSynthesisPipeline';
import { preClassifyTrivialResponse } from '../services/gemini/openEndedBatchQueue';
import {
  buildEvalReportHwpxBytes,
  buildParentNoticeHwpxBytes,
  buildWorkshopHandoutHwpxBytes,
} from '../services/hwpx/evalReportHwpxBuilder';
import {
  buildStarterHwpxTemplateBlob,
  inspectHwpxTemplatePlaceholders,
  patchHwpxTemplateWithReport,
} from '../services/hwpx/hwpxTemplatePatcher';
import { auditAndRedactOpenEnded, redactPiiText } from '../services/parsers/piiRedactor';
import {
  parseMultiPartyExcelWorkbook,
  parseSurveyCsvText,
  resyncDatasetDomains,
} from '../services/parsers/surveyCsvMapper';
import { computeQuantSummary, computeWelchSignificance } from '../services/stats/likertStats';
import {
  buildFullExcelWorkbookBlob,
  mergeOpenEndedKeywords,
  normalizeAndMergeSimilarKeywords,
} from '../services/stats/topicAggregator';
import {
  loadApiKeyStorageMode,
  loadStoredApiKey,
  saveStoredApiKey,
} from '../services/storage/evalSessionDb';
import type { OpenEndedClassification } from '../types/evalBridge';

function assertUniqueParagraphIds(sectionXml: string) {
  const ids = [...sectionXml.matchAll(/<hp:p\s+id="(\d+)"/g)].map((m) => m[1]);
  const unique = new Set(ids);
  expect(unique.size).toBe(ids.length);
}

describe('EvalBridge v2.0 & v3.0 full suite', () => {
  it('enforces collision-free HWPX paragraph IDs, official workshop format, parent notice HWPX, template patcher, PPTX 9 slides, and next-year survey designer', async () => {
    const demo = await generateDemoEvalBundle();
    const quantSummary = computeQuantSummary(demo.datasets, demo.previousYearBaseline);
    const rawOpen = (['STUDENT', 'PARENT', 'TEACHER'] as const).flatMap((group) => {
      const ds = demo.datasets[group];
      return ds.rows.flatMap((r, idx) =>
        Object.entries(r.openEndedTexts).map(([col, txt]) => ({
          id: `${group[0]}-${idx + 1}`,
          group,
          columnName: col,
          rawText: txt,
        })),
      );
    });
    const { items: openEndedItems, redactedDepartmentDocs } = auditAndRedactOpenEnded(
      rawOpen,
      { staffNames: demo.staffNames },
      demo.departmentDocs,
    );
    const report = runLocalDemoSynthesis({
      schoolProfile: demo.schoolProfile,
      quantSummary,
      openEndedItems,
      departmentDocs: redactedDepartmentDocs,
    });

    // 1. Report & Official Workshop & Parent Notice HWPX unique paragraph IDs
    const reportBytes = await buildEvalReportHwpxBytes(report, { format: 'OFFICIAL', includeCharts: false });
    const reportZip = await JSZip.loadAsync(reportBytes);
    assertUniqueParagraphIds(await reportZip.file('Contents/section0.xml')!.async('string'));

    const workshopBytes = await buildWorkshopHandoutHwpxBytes(report, 'OFFICIAL');
    const workshopZip = await JSZip.loadAsync(workshopBytes);
    const workshopXml = await workshopZip.file('Contents/section0.xml')!.async('string');
    assertUniqueParagraphIds(workshopXml);
    expect(workshopXml).toContain('<hp:footer');

    const noticeBytes = await buildParentNoticeHwpxBytes(report, 'OFFICIAL');
    const noticeZip = await JSZip.loadAsync(noticeBytes);
    const noticeXml = await noticeZip.file('Contents/section0.xml')!.async('string');
    assertUniqueParagraphIds(noticeXml);
    expect(noticeXml).toContain('You Said, We Did');
    expect(noticeXml).toContain(report.schoolProfile.schoolName);

    // 2. School HWPX Template Patcher round-trip
    const starterBlob = await buildStarterHwpxTemplateBlob();
    const starterBuf = await starterBlob.arrayBuffer();
    const detected = await inspectHwpxTemplatePlaceholders(starterBuf);
    expect(detected).toContain('{{학교명}}');
    expect(detected).toContain('{{종합요약}}');

    const patched = await patchHwpxTemplateWithReport(starterBuf, report);
    expect(patched.replacedTokens).toContain('{{학교명}}');
    const patchedZip = await JSZip.loadAsync(patched.bytes);
    const patchedXml = await patchedZip.file('Contents/section0.xml')!.async('string');
    expect(patchedXml).toContain(report.schoolProfile.schoolName);
    expect(patchedXml).not.toContain('{{학교명}}');

    // 3. PPTX 9-slide presentation builder
    const pptxBlob = await buildEvalReportPptxBlob(report);
    const pptxZip = await JSZip.loadAsync(await pptxBlob.arrayBuffer());
    const slideFiles = Object.keys(pptxZip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n));
    expect(slideFiles.length).toBe(9);

    // 4. Integrated multi-sheet Excel workbook export
    const xlsxBlob = await buildFullExcelWorkbookBlob(report);
    const wb = XLSX.read(await xlsxBlob.arrayBuffer(), { type: 'array' });
    expect(wb.SheetNames).toContain('3주체_영역통계');
    expect(wb.SheetNames).toContain('차년도_개선과제');
    expect(wb.SheetNames).toContain('하위집단_교차분석');

    // 5. Next-Year Survey Designer (.hwpx, .csv, Google Apps Script .gs)
    const blueprint = generateNextYearSurveyBlueprint(report);
    expect(blueprint.questions.length).toBeGreaterThanOrEqual(6);
    const surveyHwpx = await buildNextYearSurveyHwpxBlob(blueprint);
    expect(surveyHwpx.size).toBeGreaterThan(1000);
    const surveyCsv = buildNextYearSurveyCsv(blueprint);
    expect(surveyCsv).toContain('학생용문항');
    const gsScript = buildGoogleFormsAppsScript(blueprint);
    expect(gsScript).toContain('function createEvalBridgeForms()');

    // 6. Eval Copilot deterministic local fallback
    const copilotAns = await runEvalCopilotQuery({
      report,
      question: '학운위 3분 요약 발표 멘트 작성해 줘',
      history: [],
    });
    expect(copilotAns).toContain(report.schoolProfile.schoolName);
  });

  it('supports multi-sheet unified Excel auto-assignment, k-anonymity subgroup cross-tab, Welch t-test, polarization, and domain resync', async () => {
    const wb = XLSX.utils.book_new();
    const studentSheet = XLSX.utils.aoa_to_sheet([
      ['학년', '[수업·평가] 수행평가 적절', '[급식·시설·안전] 화장실 청결'],
      // 1학년: 6 rows (public), 2학년: 3 rows (suppressed under N < 5!)
      ['1학년', '5', '1'],
      ['1학년', '5', '1'],
      ['1학년', '5', '1'],
      ['1학년', '1', '5'],
      ['1학년', '1', '5'],
      ['1학년', '1', '5'],
      ['2학년', '3', '3'],
      ['2학년', '3', '3'],
      ['2학년', '3', '3'],
    ]);
    const teacherSheet = XLSX.utils.aoa_to_sheet([
      ['구분', '[수업·평가] 수행평가 적절', '[급식·시설·안전] 화장실 청결'],
      ['담임', '5', '5'],
      ['담임', '5', '5'],
      ['담임', '4', '5'],
      ['담임', '5', '4'],
      ['담임', '5', '5'],
    ]);
    XLSX.utils.book_append_sheet(wb, studentSheet, '학생응답');
    XLSX.utils.book_append_sheet(wb, teacherSheet, '교직원응답');
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

    const assigned = await parseMultiPartyExcelWorkbook(buf, '통합설문.xlsx');
    expect(assigned.STUDENT?.rowCount).toBe(9);
    expect(assigned.TEACHER?.rowCount).toBe(5);
    expect(assigned.STUDENT?.availableSheets).toEqual(['학생응답', '교직원응답']);

    const summary = computeQuantSummary(assigned, {}, undefined, { kAnonymityThreshold: 5 });
    // Polarization: 50% positive (5s) and 50% negative (1s) in student sheet
    expect((summary.polarizedQuestions ?? []).length).toBeGreaterThanOrEqual(1);
    // Item-to-Item Alignment
    expect((summary.alignedQuestions ?? []).length).toBe(2);
    // k-Anonymity: 1학년 (6) visible, 2학년 (3) suppressed!
    const g1 = summary.subgroupStats?.find((s) => s.group === 'STUDENT' && s.segmentValue === '1학년');
    const g2 = summary.subgroupStats?.find((s) => s.group === 'STUDENT' && s.segmentValue === '2학년');
    expect(g1?.suppressed).toBe(false);
    expect(g2?.suppressed).toBe(true);
    expect(Object.keys(g2?.domainMeans ?? {}).length).toBe(0);

    // Welch significance check (N=9 polarized student SD=1.63 vs N=5 teacher -> t≈3.14, p≈0.011 -> P05 + lowSampleWarning)
    const domainStat = summary.domainScores.find((d) => d.domain === '수업·평가')!;
    const sig = computeWelchSignificance(domainStat.teacher, domainStat.student);
    expect(['P01', 'P05']).toContain(sig?.significant);
    expect(sig?.pValue).toBeLessThan(0.05);
    expect(sig?.lowSampleWarning).toBe(true);

    // Domain resync removes orphaned domains cleanly
    const resynced = resyncDatasetDomains(assigned.STUDENT!, ['교과·고교학점제', '기타']);
    expect(resynced.columns.find((c) => c.columnName.includes('수행평가'))?.domain).toBe('교과·고교학점제');
  });

  it('masks shorthand classes, chosung/masked names, SNS handles, audits dept docs, pre-filters trivial noise, merges keywords, and merges workshop consensus', () => {
    const pii = redactPiiText(
      '3-2 담임 김ㅇㅇ 선생님과 ㄱㅊㅅ 학생이 카톡ID: school_123 및 @insta_user 로 연락했습니다.',
    );
    expect(pii.redactedText).toContain('[학급정보 비식별]');
    expect(pii.redactedText).toContain('[실명 비식별]');
    expect(pii.redactedText).toContain('[SNS/ID 비식별]');
    expect(pii.redactedText).not.toContain('김ㅇㅇ');
    expect(pii.redactedText).not.toContain('ㄱㅊㅅ');
    expect(pii.redactedText).not.toContain('@insta_user');

    // Unified department doc audit
    const audited = auditAndRedactOpenEnded(
      [],
      { staffNames: ['홍길동'] },
      [
        {
          id: 'doc-1',
          fileName: '연구부.hwpx',
          departmentName: '연구부',
          fileType: 'hwpx',
          rawText: '담당자 홍길동 교사 (010-9999-8888) 제출',
          redactedText: '',
          maskedCount: 0,
          tableCount: 0,
          paragraphCount: 1,
        },
      ],
    );
    expect(audited.summary.departmentMaskedTokens).toBeGreaterThanOrEqual(2);
    expect(audited.summary.samples[0].sourceType).toBe('DEPARTMENT_DOC');

    // Trivial short-answer pre-classifier
    expect(
      preClassifyTrivialResponse({
        id: 'S-1',
        group: 'STUDENT',
        columnName: '의견',
        rawText: '없습니다.',
        redactedText: '없습니다.',
        maskedCount: 0,
      })?.sentiment,
    ).toBe('NEUTRAL');
    expect(
      preClassifyTrivialResponse({
        id: 'S-2',
        group: 'PARENT',
        columnName: '의견',
        rawText: '항상 감사합니다!',
        redactedText: '항상 감사합니다!',
        maskedCount: 0,
      })?.sentiment,
    ).toBe('POSITIVE');

    // Keyword auto-normalization & manual merge
    const items: OpenEndedClassification[] = [
      { id: '1', group: 'STUDENT', topic: '급식·시설·안전', sentiment: 'CONCERN', subKeyword: '화장실 청결', isRepresentativeQuote: false, redactedText: 'a' },
      { id: '2', group: 'STUDENT', topic: '급식·시설·안전', sentiment: 'CONCERN', subKeyword: '화장실 청결', isRepresentativeQuote: false, redactedText: 'b' },
      { id: '3', group: 'PARENT', topic: '급식·시설·안전', sentiment: 'SUGGESTION', subKeyword: '화장실 청결 개선', isRepresentativeQuote: false, redactedText: 'c' },
    ];
    const autoNorm = normalizeAndMergeSimilarKeywords(items);
    expect(autoNorm[2].subKeyword).toBe('화장실 청결');

    const manuallyMerged = mergeOpenEndedKeywords(items, ['화장실 청결', '화장실 청결 개선'], '화장실 위생관리');
    expect(manuallyMerged.every((x) => x.subKeyword === '화장실 위생관리')).toBe(true);

    // Workshop consensus merge
    const mergedPlan = mergeWorkshopConsensusIntoPlan(
      [],
      [
        {
          id: 'CON-1',
          groupLabel: '1분임',
          relatedDomain: '수업·평가',
          whatToChange: '수행평가 통합 달력 운영',
          whatToDrop: '중복 가정통신문 종이 배부 축소',
          ownerDepartment: '교무기획부',
          timeline: '2027. 3월',
        },
      ],
      2027,
    );
    expect(mergedPlan.length).toBe(1);
    expect(mergedPlan[0].actionItems.some((a) => a.includes('수행평가 통합 달력'))).toBe(true);
    expect(mergedPlan[0].actionItems.some((a) => a.includes('업무경감'))).toBe(true);

    // Quick sanity check on CSV segment parsing
    const csvDs = parseSurveyCsvText('학년,[수업·평가] 만족도\n1학년,5\n2학년,4', 'STUDENT', 't.csv');
    expect(csvDs.columns[0].kind).toBe('SEGMENT');
    expect(csvDs.rows[0].segments?.['학년']).toBe('1학년');
  });

  it('defaults API key storage to localStorage and supports switching to sessionStorage for public PCs', () => {
    const createMemStorage = () => {
      const store = new Map<string, string>();
      return {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      };
    };
    const mockLocal = createMemStorage();
    const mockSession = createMemStorage();
    Object.defineProperty(globalThis, 'localStorage', { value: mockLocal, configurable: true });
    Object.defineProperty(globalThis, 'sessionStorage', { value: mockSession, configurable: true });

    // Default mode is LOCAL
    expect(loadApiKeyStorageMode()).toBe('LOCAL');
    saveStoredApiKey('AIza-local-key', 'LOCAL');
    expect(loadStoredApiKey()).toBe('AIza-local-key');
    expect(mockLocal.getItem('eval_bridge_gemini_api_key')).toBe('AIza-local-key');
    expect(mockSession.getItem('eval_bridge_gemini_api_key')).toBeNull();

    // Switching to SESSION (Public PC) moves key to sessionStorage and wipes localStorage
    saveStoredApiKey('AIza-session-key', 'SESSION');
    expect(loadApiKeyStorageMode()).toBe('SESSION');
    expect(loadStoredApiKey()).toBe('AIza-session-key');
    expect(mockSession.getItem('eval_bridge_gemini_api_key')).toBe('AIza-session-key');
    expect(mockLocal.getItem('eval_bridge_gemini_api_key')).toBeNull();
  });
});
