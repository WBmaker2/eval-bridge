import type { CurriculumEvalReport, HwpxReportFormat } from '../../../types/evalBridge';
import {
  buildParagraphXml,
  buildSectionOpenXml,
  buildTableXml,
  type TableCellSpec,
} from './owpmlHelpers';

/**
 * Generates Contents/section0.xml for the 1~2 page Staff Curriculum Workshop
 * Discussion Handout (.hwpx) ready for tabletop distribution.
 */
export function buildWorkshopSectionXml(
  report: CurriculumEvalReport,
  format: HwpxReportFormat = 'MODERN',
): string {
  const isOfficial = format === 'OFFICIAL';
  const { schoolProfile, quantSummary, blindSpots, workshopDiscussionPrompts } = report;
  const parts: string[] = [];
  let pId = 2;
  let tblId = 200;

  const title = `${schoolProfile.nextAcademicYear}학년도 교육과정 수립을 위한 교직원 대토론회 발제지`;
  parts.push(buildSectionOpenXml(title, { includePageNumberFooter: isOfficial }));

  parts.push(
    buildParagraphXml(
      `${schoolProfile.schoolName} | ${schoolProfile.academicYear}학년도 3주체 평가 기반 분임 토의 자료 | 분임: (     )분임`,
      { id: pId++, paraPrId: 1, charPrId: 6 },
    ),
  );

  // Part 1: Bidirectional Blind Spot TOP 3 Snapshot (includes both demand gap & teacher burnout)
  parts.push(
    buildParagraphXml('1. 우리 학교 3주체 양방향 인식 괴리(Blind Spot · 교직원 소진) TOP 3 핵심 수치', {
      id: pId++,
      paraPrId: 3,
      charPrId: 2,
    }),
  );

  const top3Domains = [...quantSummary.domainScores]
    .sort(
      (a, b) => Math.max(b.gapMax, Math.abs(b.gapMin)) - Math.max(a.gapMax, Math.abs(a.gapMin)),
    )
    .slice(0, 3);

  const top3Rows: TableCellSpec[][] = [
    [
      { text: '순위 / 영역' },
      { text: '교직원 평균' },
      { text: '학생 평균' },
      { text: '학부모 평균' },
      { text: '최대 인식 격차(Gap)' },
      { text: '현장 핵심 목소리' },
    ],
    ...top3Domains.map((d, idx) => {
      const matchedBs = blindSpots.find((b) => b.domain === d.domain);
      const voice = matchedBs?.studentParentVoice[0] ?? '주관식 개선 요청 집중';
      const isBurnout = d.isTeacherBurnoutGap && !d.isBlindSpot;
      const gapCellText = isBurnout
        ? `${d.gapMin.toFixed(2)}점 (교직원 소진)`
        : `${d.gapMax > 0 ? '+' : ''}${d.gapMax.toFixed(2)}점${d.isBlindSpot ? ' (경고)' : ''}`;
      return [
        {
          text: `${idx + 1}위. ${d.domain}`,
          charPrId: d.isBlindSpot ? 5 : 3,
          borderFillId: d.isBlindSpot ? 4 : 5,
        },
        { text: d.teacher ? `${d.teacher.mean.toFixed(2)}점` : '-', paraPrId: 1 },
        { text: d.student ? `${d.student.mean.toFixed(2)}점` : '-', paraPrId: 1 },
        { text: d.parent ? `${d.parent.mean.toFixed(2)}점` : '-', paraPrId: 1 },
        {
          text: gapCellText,
          paraPrId: 1,
          charPrId: d.isBlindSpot || isBurnout ? 5 : 4,
          borderFillId: d.isBlindSpot ? 4 : isBurnout ? 5 : 2,
        },
        { text: voice.slice(0, 75) },
      ];
    }),
  ];

  parts.push(
    buildTableXml({
      tableId: tblId++,
      pId: pId++,
      colWeights: [16, 11, 11, 12, 16, 34],
      rows: top3Rows,
    }),
  );

  // Part 2: Workshop Discussion Agendas & Questions
  parts.push(
    buildParagraphXml('2. 분임별 집중 토의 안건 및 발제 질문', {
      id: pId++,
      paraPrId: 3,
      charPrId: 2,
    }),
  );

  const prompts = workshopDiscussionPrompts.slice(0, 5);
  const promptRows: TableCellSpec[][] = [
    [
      { text: '안건 번호·영역' },
      { text: '발제 주제 및 근거 수치' },
      { text: '분임 토의 발제 질문' },
    ],
    ...prompts.map((prompt, idx) => [
      {
        text: `안건 ${idx + 1}\n[${prompt.relatedDomain}]`,
        paraPrId: 1,
        charPrId: 3,
        borderFillId: 5,
      },
      {
        text: `${prompt.agendaTitle}\n※ 근거: ${prompt.backgroundStat}`,
      },
      {
        text: prompt.guidingQuestions.map((q, qIdx) => `Q${qIdx + 1}. ${q}`).join('\n'),
      },
    ]),
  ];

  parts.push(
    buildTableXml({
      tableId: tblId++,
      pId: pId++,
      colWeights: [16, 36, 48],
      rows: promptRows,
    }),
  );

  // Part 3: Tabletop Agreement Note Sheet
  parts.push(
    buildParagraphXml(
      `3. 분임 협의 결과 기록란 (${schoolProfile.nextAcademicYear}학년도 교육계획 반영 제안)`,
      { id: pId++, paraPrId: 3, charPrId: 2 },
    ),
  );

  const noteRows: TableCellSpec[][] = [
    [
      { text: '개선 과제(무엇을 바꿀 것인가)' },
      { text: '덜어낼 업무/관행(무엇을 줄일 것인가)' },
      { text: '제안 부서 / 시기' },
    ],
    [{ text: '\n\n' }, { text: '\n\n' }, { text: '\n\n' }],
    [{ text: '\n\n' }, { text: '\n\n' }, { text: '\n\n' }],
  ];

  parts.push(
    buildTableXml({
      tableId: tblId++,
      pId: pId++,
      colWeights: [42, 38, 20],
      rows: noteRows,
    }),
  );

  parts.push('</hs:sec>');
  return parts.join('\n');
}
