import type { CurriculumEvalReport, HwpxReportFormat } from '../../../types/evalBridge';
import {
  buildParagraphXml,
  buildSectionOpenXml,
  buildTableXml,
  type TableCellSpec,
} from './owpmlHelpers';

/**
 * Generates Contents/section0.xml for a parent & student feedback newsletter (가정통신문 .hwpx):
 * "You Said, We Did" — transparently sharing evaluation results and concrete next-year improvements.
 */
export function buildParentNoticeSectionXml(
  report: CurriculumEvalReport,
  format: HwpxReportFormat = 'OFFICIAL',
): string {
  const { schoolProfile, quantSummary, nextYearActionPlan, swotAnalysis } = report;
  const parts: string[] = [];
  let pId = 2;
  let tblId = 600;

  const title = `[가정통신문] ${schoolProfile.academicYear}학년도 교육과정 평가 결과 안내 및 ${schoolProfile.nextAcademicYear}학년도 이렇게 달라집니다`;
  parts.push(buildSectionOpenXml(title, { includePageNumberFooter: format === 'OFFICIAL' }));

  const dateStr = new Date().toLocaleDateString('ko-KR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  parts.push(
    buildParagraphXml(
      `발행: ${schoolProfile.schoolName} 교장 | 일자: ${dateStr} | 문의: 교육과정연구부`,
      { id: pId++, paraPrId: 2, charPrId: 6 },
    ),
  );

  parts.push(
    buildParagraphXml(
      `학부모님, 안녕하십니까? 올 한 해 ${schoolProfile.schoolName} 교육활동에 따뜻한 관심과 성원을 보내주신 학부모님과 학생 여러분께 깊이 감사드립니다. 지난 교육과정 평가 설문에 학생 ${quantSummary.respondentCounts.STUDENT}명, 학부모 ${quantSummary.respondentCounts.PARENT}명, 교직원 ${quantSummary.respondentCounts.TEACHER}명 등 총 ${quantSummary.totalRespondents}명의 교육공동체 구성원이 소중한 의견을 보내주셨습니다.`,
      { id: pId++, paraPrId: 0, charPrId: 0 },
    ),
  );

  // 1. Key Highlights
  parts.push(
    buildParagraphXml('1. 올해 교육과정 운영 주요 성과 (교육공동체 강점)', {
      id: pId++,
      paraPrId: 3,
      charPrId: 2,
    }),
  );

  const topDomains = [...quantSummary.domainScores]
    .sort((a, b) => b.overallMean - a.overallMean)
    .slice(0, 3);

  for (const s of swotAnalysis.strengths.slice(0, 3)) {
    parts.push(buildParagraphXml(`• ${s}`, { id: pId++, paraPrId: 4, charPrId: 0 }));
  }
  if (topDomains.length > 0) {
    parts.push(
      buildParagraphXml(
        `※ 특히 ${topDomains.map((d) => `'${d.domain}'(${d.overallMean}점)`).join(', ')} 영역에서 학생·학부모·교직원 모두 높은 만족도를 보였습니다.`,
        { id: pId++, paraPrId: 0, charPrId: 6 },
      ),
    );
  }

  // 2. You Said, We Did Table
  parts.push(
    buildParagraphXml(
      `2. 보내주신 소중한 의견, ${schoolProfile.nextAcademicYear}학년도에는 이렇게 달라집니다 (You Said, We Did)`,
      { id: pId++, paraPrId: 3, charPrId: 2 },
    ),
  );

  const yswdRows: TableCellSpec[][] = [
    [
      { text: '영역' },
      { text: '학생·학부모께서 주신 의견 (You Said)' },
      { text: `${schoolProfile.nextAcademicYear}학년도 우리 학교의 약속 (We Did)` },
      { text: '추진 시기 · 담당' },
    ],
    ...nextYearActionPlan.slice(0, 6).map((act) => [
      { text: act.domain, paraPrId: 1, charPrId: 3, borderFillId: 5 },
      { text: act.currentIssue },
      {
        text: `${act.nextYearGoal}\n${act.actionItems.slice(0, 2).map((a) => `· ${a}`).join('\n')}`,
      },
      { text: `${act.timeline}\n(${act.ownerDepartment})`, paraPrId: 1 },
    ]),
  ];

  parts.push(
    buildTableXml({
      tableId: tblId++,
      pId: pId++,
      colWeights: [16, 30, 36, 18],
      rows: yswdRows,
    }),
  );

  // 3. Closing
  parts.push(
    buildParagraphXml(
      `앞으로도 ${schoolProfile.schoolName}는 "${schoolProfile.visionOrGoal || '배움과 성장이 있는 행복한 학교'}"의 비전 아래 학생·학부모·교직원의 목소리를 경청하며, 더 신뢰받는 교육과정을 만들어 가겠습니다. 감사합니다.`,
      { id: pId++, paraPrId: 0, charPrId: 0 },
    ),
  );

  parts.push(
    buildParagraphXml(`${dateStr}`, { id: pId++, paraPrId: 1, charPrId: 0 }),
  );
  parts.push(
    buildParagraphXml(`${schoolProfile.schoolName}장`, { id: pId++, paraPrId: 1, charPrId: 1 }),
  );

  parts.push('</hs:sec>');
  return parts.join('\n');
}
