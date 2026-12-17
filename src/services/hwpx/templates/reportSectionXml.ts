import type { CurriculumEvalReport, HwpxReportFormat } from '../../../types/evalBridge';
import type { HwpxEmbeddedImage } from '../svgChartRenderer';
import {
  buildApprovalBlockTableXml,
  buildImageParagraphXml,
  buildParagraphXml,
  buildSectionOpenXml,
  buildTableXml,
  type TableCellSpec,
} from './owpmlHelpers';

export interface BuildReportSectionOptions {
  format?: HwpxReportFormat;
  chartImages?: HwpxEmbeddedImage[];
  includeApprovalBox?: boolean;
}

/**
 * Generates Contents/section0.xml for the formal End-of-Year Curriculum Evaluation
 * & Next-Year Improvement Plan Report (.hwpx) with optional embedded charts and official Korean document formatting.
 */
export function buildReportSectionXml(
  report: CurriculumEvalReport,
  options: BuildReportSectionOptions = {},
): string {
  const {
    format = 'MODERN',
    chartImages = [],
    includeApprovalBox = format === 'OFFICIAL',
  } = options;
  const isOfficial = format === 'OFFICIAL';

  const { schoolProfile, quantSummary, topicClusters, blindSpots, swotAnalysis, nextYearActionPlan } =
    report;
  const parts: string[] = [];
  let pId = 2;
  let tblId = 100;
  let picId = 500;

  const h = (idx: number, text: string) => {
    const prefixes = isOfficial ? ['1.', '2.', '3.', '4.', '5.'] : ['Ⅰ.', 'Ⅱ.', 'Ⅲ.', 'Ⅳ.', 'Ⅴ.'];
    return `${prefixes[idx]} ${text}`;
  };

  const title = `${schoolProfile.academicYear}학년도 학교교육과정 평가 결과 및 ${schoolProfile.nextAcademicYear}학년도 개선 과제 보고서`;
  parts.push(buildSectionOpenXml(title, { includePageNumberFooter: isOfficial }));

  parts.push(
    buildParagraphXml(
      `${schoolProfile.schoolName} (${schoolProfile.schoolLevel}) | 작성일: ${new Date(report.createdAt).toLocaleDateString('ko-KR')} | 총 참여 ${quantSummary.totalRespondents}명`,
      { id: pId++, paraPrId: 2, charPrId: 6 },
    ),
  );

  if (includeApprovalBox) {
    parts.push(buildApprovalBlockTableXml(tblId++, pId++));
  }

  // Section 1: Overview & 3-party response status
  parts.push(
    buildParagraphXml(h(0, '평가 개요 및 3주체 설문 참여 현황'), {
      id: pId++,
      paraPrId: 3,
      charPrId: 2,
    }),
  );

  parts.push(
    buildParagraphXml(report.executiveSummary, {
      id: pId++,
      paraPrId: 0,
      charPrId: 0,
    }),
  );

  const overviewRows: TableCellSpec[][] = [
    [
      { text: '구분' },
      { text: '학생' },
      { text: '학부모' },
      { text: '교직원' },
      { text: '합계' },
    ],
    [
      { text: '설문 참여 인원(명)', paraPrId: 1, charPrId: 3, borderFillId: 5 },
      { text: `${quantSummary.respondentCounts.STUDENT}명`, paraPrId: 1 },
      { text: `${quantSummary.respondentCounts.PARENT}명`, paraPrId: 1 },
      { text: `${quantSummary.respondentCounts.TEACHER}명`, paraPrId: 1 },
      { text: `${quantSummary.totalRespondents}명`, paraPrId: 1, charPrId: 3 },
    ],
    [
      { text: '비식별 주관식 분석(건)', paraPrId: 1, charPrId: 3, borderFillId: 5 },
      {
        text: `${report.openEndedClassifications.filter((c) => c.group === 'STUDENT').length}건`,
        paraPrId: 1,
      },
      {
        text: `${report.openEndedClassifications.filter((c) => c.group === 'PARENT').length}건`,
        paraPrId: 1,
      },
      {
        text: `${report.openEndedClassifications.filter((c) => c.group === 'TEACHER').length}건`,
        paraPrId: 1,
      },
      { text: `${report.openEndedClassifications.length}건`, paraPrId: 1, charPrId: 3 },
    ],
  ];

  parts.push(
    buildTableXml({
      tableId: tblId++,
      pId: pId++,
      colWeights: [28, 18, 18, 18, 18],
      rows: overviewRows,
    }),
  );

  // Section 2: 3-Party Satisfaction & Blind Spot Gap Comparison Table (+ Embedded Charts)
  parts.push(
    buildParagraphXml(h(1, '영역별 3주체 만족도 및 인식 격차(Blind Spot Gap) 비교'), {
      id: pId++,
      paraPrId: 3,
      charPrId: 2,
    }),
  );

  parts.push(
    buildParagraphXml(
      '※ 인식 격차(Gap) = 교직원 평균 - 학생/학부모 평균 (+0.50점↑ 수요자 체감 저조 경고 / -0.50점↓ 교직원 소진 신호, 긍정률은 3주체 균등 가중)',
      { id: pId++, paraPrId: 0, charPrId: 6 },
    ),
  );

  for (const img of chartImages) {
    parts.push(
      buildImageParagraphXml({
        pId: pId++,
        picId: picId++,
        binItemIdRef: img.id,
        widthPx: img.widthPx,
        heightPx: img.heightPx,
      }),
    );
    if (img.caption) {
      parts.push(
        buildParagraphXml(img.caption, {
          id: pId++,
          paraPrId: 1,
          charPrId: 6,
        }),
      );
    }
  }

  const scoreRows: TableCellSpec[][] = [
    [
      { text: '평가 영역' },
      { text: '학생 평균' },
      { text: '학부모 평균' },
      { text: '교직원 평균' },
      { text: '균등 긍정률' },
      { text: '최대 Gap' },
      { text: '전년 대비' },
    ],
    ...quantSummary.domainScores.map((d) => {
      const gapStr = d.isTeacherBurnoutGap && !d.isBlindSpot
        ? `${d.gapMin.toFixed(2)} (소진)`
        : d.gapMax > 0
          ? `+${d.gapMax.toFixed(2)}`
          : d.gapMax.toFixed(2);
      const yoyStr =
        d.yoyDelta !== undefined
          ? `${d.yoyDelta > 0 ? '+' : ''}${d.yoyDelta.toFixed(2)}`
          : '-';
      return [
        { text: d.domain, charPrId: d.isBlindSpot ? 5 : 3, borderFillId: d.isBlindSpot ? 4 : 5 },
        { text: d.student ? `${d.student.mean.toFixed(2)}` : '-', paraPrId: 1 },
        { text: d.parent ? `${d.parent.mean.toFixed(2)}` : '-', paraPrId: 1 },
        { text: d.teacher ? `${d.teacher.mean.toFixed(2)}` : '-', paraPrId: 1 },
        { text: `${d.overallPositiveRate.toFixed(1)}%`, paraPrId: 1 },
        {
          text: d.isBlindSpot ? `${gapStr} (경고)` : gapStr,
          paraPrId: 1,
          charPrId: d.isBlindSpot ? 5 : 4,
          borderFillId: d.isBlindSpot ? 4 : 2,
        },
        { text: yoyStr, paraPrId: 1 },
      ];
    }),
  ];

  parts.push(
    buildTableXml({
      tableId: tblId++,
      pId: pId++,
      colWeights: [22, 12, 13, 13, 13, 15, 12],
      rows: scoreRows,
    }),
  );

  // Section 3: Open-ended summary + SWOT 4-Quadrant Table
  parts.push(
    buildParagraphXml(h(2, '주관식 핵심 여론 요약 및 SWOT 종합 분석'), {
      id: pId++,
      paraPrId: 3,
      charPrId: 2,
    }),
  );

  if (topicClusters.length > 0) {
    const topicRows: TableCellSpec[][] = [
      [
        { text: '분류 토픽' },
        { text: '언급 건수' },
        { text: '감성 분포(긍정/건의/불만)' },
        { text: '주요 핵심 쟁점' },
      ],
      ...topicClusters.slice(0, 7).map((c) => [
        { text: c.topic, charPrId: 3, borderFillId: 5 },
        {
          text: `총 ${c.totalMentions}건\n(학${c.byGroupCounts.STUDENT}/부${c.byGroupCounts.PARENT}/교${c.byGroupCounts.TEACHER})`,
          paraPrId: 1,
        },
        {
          text: `긍정 ${c.sentimentRatio.POSITIVE}% / 건의 ${c.sentimentRatio.SUGGESTION}% / 우려 ${c.sentimentRatio.CONCERN}%`,
          paraPrId: 1,
        },
        {
          text: c.topKeywords.slice(0, 4).map((k) => `${k.keyword}(${k.count})`).join(', ') || '-',
        },
      ]),
    ];

    parts.push(
      buildTableXml({
        tableId: tblId++,
        pId: pId++,
        colWeights: [20, 18, 28, 34],
        rows: topicRows,
      }),
    );
  }

  const swotRows: TableCellSpec[][] = [
    [{ text: '강점 (Strengths)' }, { text: '약점 (Weaknesses)' }],
    [
      { text: swotAnalysis.strengths.map((s) => `• ${s}`).join('\n') },
      { text: swotAnalysis.weaknesses.map((w) => `• ${w}`).join('\n'), borderFillId: 4 },
    ],
    [
      { text: '기회 (Opportunities)', charPrId: 3, paraPrId: 1, borderFillId: 3 },
      { text: '위협 (Threats)', charPrId: 3, paraPrId: 1, borderFillId: 3 },
    ],
    [
      { text: swotAnalysis.opportunities.map((o) => `• ${o}`).join('\n') },
      { text: swotAnalysis.threats.map((t) => `• ${t}`).join('\n') },
    ],
  ];

  parts.push(
    buildTableXml({
      tableId: tblId++,
      pId: pId++,
      colWeights: [50, 50],
      rows: swotRows,
    }),
  );

  // Section 4: Blind Spots Triangulation Diagnosis
  parts.push(
    buildParagraphXml(h(3, '3주체 삼각검증 기반 최우선 인식 괴리(Blind Spot) 진단'), {
      id: pId++,
      paraPrId: 3,
      charPrId: 2,
    }),
  );

  const subPrefixes = ['가.', '나.', '다.', '라.', '마.', '바.', '사.'];
  for (let i = 0; i < blindSpots.length; i++) {
    const bs = blindSpots[i];
    const itemPrefix = isOfficial ? subPrefixes[i] ?? `${i + 1})` : `${i + 1}.`;
    parts.push(
      buildParagraphXml(`${itemPrefix} [${bs.domain}] ${bs.title}`, {
        id: pId++,
        paraPrId: 0,
        charPrId: 3,
      }),
    );
    parts.push(
      buildParagraphXml(
        `  - 정량 근거: ${bs.quantEvidence}\n  - 현장 목소리: ${bs.studentParentVoice.join(' / ')}\n  - 부서 반성 연계: ${bs.departmentContext}\n  - 근본 원인 진단: ${bs.rootCause}`,
        { id: pId++, paraPrId: isOfficial ? 4 : 0, charPrId: 4 },
      ),
    );
  }

  // Section 5: Next-Year Action Plan Matrix
  parts.push(
    buildParagraphXml(
      h(4, `${schoolProfile.nextAcademicYear}학년도 학교교육계획 반영 중점 개선 과제 매트릭스`),
      { id: pId++, paraPrId: 3, charPrId: 2 },
    ),
  );

  const actionRows: TableCellSpec[][] = [
    [
      { text: '영역/순위' },
      { text: '현행 문제점' },
      { text: '차년도 개선 방안 및 성과 지표' },
      { text: '담당 부서' },
      { text: '예산·추진 시기' },
    ],
    ...nextYearActionPlan.map((act) => [
      {
        text: `[${act.priority}]\n${act.domain}`,
        paraPrId: 1,
        charPrId: act.priority === 'P1' ? 5 : 3,
        borderFillId: act.priority === 'P1' ? 4 : 5,
      },
      { text: act.currentIssue },
      {
        text: `목표: ${act.nextYearGoal}\n${act.actionItems.map((a) => `· ${a}`).join('\n')}\n[성과지표] ${act.successMetric}`,
      },
      { text: act.ownerDepartment, paraPrId: 1 },
      { text: `${act.timeline}\n(${act.budgetHint})` },
    ]),
  ];

  parts.push(
    buildTableXml({
      tableId: tblId++,
      pId: pId++,
      colWeights: [13, 21, 35, 13, 18],
      rows: actionRows,
    }),
  );

  parts.push(
    buildParagraphXml('끝.', {
      id: pId++,
      paraPrId: 2,
      charPrId: 3,
    }),
  );

  parts.push('</hs:sec>');
  return parts.join('\n');
}
