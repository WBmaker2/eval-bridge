import type { CurriculumEvalReport } from '../../types/evalBridge';
import { renderReportChartsAsPng } from '../hwpx/svgChartRenderer';

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

const NAVY = '1B365D';
const SLATE_DARK = '1E293B';
const SLATE_MUTED = '64748B';
const BG_LIGHT = 'F6F5F0';
const WHITE = 'FFFFFF';
const RED = 'DC2626';
const VIOLET = '7C3AED';
const BLUE = '2563EB';
const TEAL = '0D9488';
const AMBER = 'D97706';
const EMERALD = '059669';

/**
 * Generates a 9-slide 16:9 workshop & School Steering Committee (학운위) presentation (.pptx)
 * entirely client-side using lazy-loaded `pptxgenjs` with embedded 2x PNG charts.
 */
export async function buildEvalReportPptxBlob(report: CurriculumEvalReport): Promise<Blob> {
  const PptxGenJS = (await import('pptxgenjs')).default;
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE'; // 13.333 x 7.5 in
  pptx.author = 'EvalBridge';
  pptx.title = `${report.schoolProfile.academicYear}학년도 ${report.schoolProfile.schoolName} 교육과정 평가 및 ${report.schoolProfile.nextAcademicYear} 개선안`;

  const {
    schoolProfile,
    quantSummary,
    blindSpots,
    topicClusters,
    swotAnalysis,
    nextYearActionPlan,
    workshopDiscussionPrompts,
  } = report;

  const fontFace = 'Malgun Gothic';
  const chartImages = await renderReportChartsAsPng(report);
  const barImg = chartImages.find((c) => c.id === 'chart_3party');
  const gapImg = chartImages.find((c) => c.id === 'chart_gap');

  const addSlideChrome = (slide: ReturnType<typeof pptx.addSlide>, title: string, pageNum: number) => {
    slide.background = { color: BG_LIGHT };
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.333, h: 0.9, fill: { color: NAVY } });
    slide.addText(title, {
      x: 0.55,
      y: 0.18,
      w: 10.5,
      h: 0.54,
      fontSize: 20,
      bold: true,
      color: WHITE,
      fontFace,
    });
    slide.addText(`${schoolProfile.schoolName} · ${schoolProfile.academicYear} 평가 → ${schoolProfile.nextAcademicYear} 개선안`, {
      x: 8.8,
      y: 7.05,
      w: 4.0,
      h: 0.3,
      fontSize: 9.5,
      color: SLATE_MUTED,
      align: 'right',
      fontFace,
    });
    slide.addText(`${pageNum} / 9`, {
      x: 0.55,
      y: 7.05,
      w: 1.5,
      h: 0.3,
      fontSize: 9.5,
      color: SLATE_MUTED,
      fontFace,
    });
  };

  // Slide 1: Cover
  const s1 = pptx.addSlide();
  s1.background = { color: NAVY };
  s1.addShape(pptx.ShapeType.rect, { x: 0, y: 6.55, w: 13.333, h: 0.95, fill: { color: '142947' } });
  s1.addText('ZERO-PII 3주체 교육과정 평가 · 차년도 개선 과제 보고', {
    x: 0.8,
    y: 1.4,
    w: 11.5,
    h: 0.4,
    fontSize: 13,
    bold: true,
    color: '93C5FD',
    fontFace,
  });
  s1.addText(
    `${schoolProfile.academicYear}학년도 교육과정 평가 결과 및\n${schoolProfile.nextAcademicYear}학년도 중점 개선안`,
    {
      x: 0.8,
      y: 2.0,
      w: 11.5,
      h: 1.8,
      fontSize: 34,
      bold: true,
      color: WHITE,
      fontFace,
    },
  );
  s1.addText(
    `${schoolProfile.schoolName} (${schoolProfile.schoolLevel})\n비전: ${schoolProfile.visionOrGoal || '학생과 공동체가 함께 성장하는 교육과정'}`,
    {
      x: 0.8,
      y: 4.1,
      w: 11.0,
      h: 1.0,
      fontSize: 16,
      color: 'E2E8F0',
      fontFace,
    },
  );
  s1.addText(
    `참여 인원: 총 ${quantSummary.totalRespondents}명 (학생 ${quantSummary.respondentCounts.STUDENT} · 학부모 ${quantSummary.respondentCounts.PARENT} · 교직원 ${quantSummary.respondentCounts.TEACHER})  |  작성일: ${new Date(report.createdAt).toLocaleDateString('ko-KR')}`,
    {
      x: 0.8,
      y: 6.75,
      w: 11.5,
      h: 0.45,
      fontSize: 12,
      color: 'CBD5E1',
      fontFace,
    },
  );

  // Slide 2: Executive Overview & KPI
  const s2 = pptx.addSlide();
  addSlideChrome(s2, '1. 평가 개요 및 3주체 참여 현황', 2);

  const overallAvg =
    quantSummary.domainScores.length > 0
      ? (
          quantSummary.domainScores.reduce((acc, d) => acc + d.overallMean, 0) /
          quantSummary.domainScores.length
        ).toFixed(2)
      : '-';

  const kpis = [
    {
      label: '3주체 총 참여',
      value: `${quantSummary.totalRespondents}명`,
      sub: `학생 ${quantSummary.respondentCounts.STUDENT} · 학부모 ${quantSummary.respondentCounts.PARENT} · 교직원 ${quantSummary.respondentCounts.TEACHER}`,
      accent: NAVY,
    },
    {
      label: '3주체 균등 평균',
      value: `${overallAvg} / 5.0`,
      sub: `분석 영역 ${quantSummary.domainScores.length}개`,
      accent: BLUE,
    },
    {
      label: '수요자 체감 괴리(+0.5↑)',
      value: `${quantSummary.blindSpotDomains.length}개 영역`,
      sub: quantSummary.blindSpotDomains[0]
        ? `최대: ${quantSummary.blindSpotDomains[0].domain} (+${quantSummary.blindSpotDomains[0].gapMax.toFixed(2)})`
        : '경고 영역 없음',
      accent: RED,
    },
    {
      label: '교직원 소진(-0.5↓) / 주관식',
      value: `${(quantSummary.teacherBurnoutDomains ?? []).length}개 / ${report.openEndedClassifications.length}건`,
      sub: `부서 반성자료 ${report.departmentDocNames.length}건 연계`,
      accent: VIOLET,
    },
  ];

  kpis.forEach((k, idx) => {
    const x = 0.55 + idx * 3.1;
    s2.addShape(pptx.ShapeType.roundRect, {
      x,
      y: 1.2,
      w: 2.9,
      h: 1.55,
      fill: { color: WHITE },
      line: { color: 'E2E8F0', pt: 1 },
    });
    s2.addText(k.label, { x: x + 0.18, y: 1.32, w: 2.55, h: 0.3, fontSize: 10.5, bold: true, color: SLATE_MUTED, fontFace });
    s2.addText(k.value, { x: x + 0.18, y: 1.65, w: 2.55, h: 0.5, fontSize: 21, bold: true, color: k.accent, fontFace });
    s2.addText(k.sub, { x: x + 0.18, y: 2.22, w: 2.55, h: 0.42, fontSize: 9.5, color: SLATE_MUTED, fontFace });
  });

  s2.addShape(pptx.ShapeType.roundRect, {
    x: 0.55,
    y: 3.05,
    w: 12.2,
    h: 3.7,
    fill: { color: WHITE },
    line: { color: 'CBD5E1', pt: 1 },
  });
  s2.addText('삼각검증 종합 평가 요약', {
    x: 0.85,
    y: 3.28,
    w: 11.6,
    h: 0.4,
    fontSize: 15,
    bold: true,
    color: NAVY,
    fontFace,
  });
  s2.addText(report.executiveSummary, {
    x: 0.85,
    y: 3.8,
    w: 11.6,
    h: 2.7,
    fontSize: 14,
    color: SLATE_DARK,
    fontFace,
    valign: 'top',
  });

  // Slide 3: 3-Party Satisfaction Bar Chart + Table
  const s3 = pptx.addSlide();
  addSlideChrome(s3, '2. 영역별 3주체 만족도 비교 (5점 척도)', 3);

  if (barImg) {
    s3.addImage({
      data: `data:image/png;base64,${uint8ToBase64(barImg.pngBytes)}`,
      x: 0.55,
      y: 1.15,
      w: 7.4,
      h: 2.95,
    });
  }
  const domainTableRows = [
    [
      { text: '평가 영역', options: { bold: true, fill: { color: NAVY }, color: WHITE } },
      { text: '학생', options: { bold: true, fill: { color: BLUE }, color: WHITE } },
      { text: '학부모', options: { bold: true, fill: { color: TEAL }, color: WHITE } },
      { text: '교직원', options: { bold: true, fill: { color: AMBER }, color: WHITE } },
      { text: '최대 Gap', options: { bold: true, fill: { color: NAVY }, color: WHITE } },
    ],
    ...quantSummary.domainScores.slice(0, 8).map((d) => [
      { text: d.domain, options: { bold: d.isBlindSpot || d.isTeacherBurnoutGap } },
      { text: d.student ? d.student.mean.toFixed(2) : '-', options: { align: 'center' as const } },
      { text: d.parent ? d.parent.mean.toFixed(2) : '-', options: { align: 'center' as const } },
      { text: d.teacher ? d.teacher.mean.toFixed(2) : '-', options: { align: 'center' as const } },
      {
        text:
          d.isTeacherBurnoutGap && !d.isBlindSpot
            ? `${d.gapMin.toFixed(2)} (소진)`
            : `${d.gapMax > 0 ? '+' : ''}${d.gapMax.toFixed(2)}`,
        options: {
          align: 'center' as const,
          bold: d.isBlindSpot || d.isTeacherBurnoutGap,
          color: d.isBlindSpot ? RED : d.isTeacherBurnoutGap ? VIOLET : SLATE_DARK,
        },
      },
    ]),
  ];
  s3.addTable(domainTableRows, {
    x: 0.55,
    y: barImg ? 4.25 : 1.3,
    w: 12.2,
    fontSize: 10.5,
    fontFace,
    border: { pt: 0.5, color: 'CBD5E1' },
    fill: { color: WHITE },
  });

  if (barImg) {
    s3.addShape(pptx.ShapeType.roundRect, {
      x: 8.15,
      y: 1.15,
      w: 4.6,
      h: 2.95,
      fill: { color: WHITE },
      line: { color: 'E2E8F0', pt: 1 },
    });
    s3.addText('정량 핵심 해석', { x: 8.35, y: 1.3, w: 4.2, h: 0.35, fontSize: 13, bold: true, color: NAVY, fontFace });
    const highlights = [
      `• 3주체 균등 평균: ${overallAvg}점`,
      `• 수요자 체감 괴리(+0.5↑): ${quantSummary.blindSpotDomains.map((d) => `${d.domain}(+${d.gapMax})`).join(', ') || '없음'}`,
      `• 교직원 소진 신호(-0.5↓): ${(quantSummary.teacherBurnoutDomains ?? []).map((d) => `${d.domain}(${d.gapMin})`).join(', ') || '없음'}`,
      `• 의견 양극화 문항: ${(quantSummary.polarizedQuestions ?? []).length}개`,
    ].join('\n\n');
    s3.addText(highlights, { x: 8.35, y: 1.75, w: 4.2, h: 2.2, fontSize: 11, color: SLATE_DARK, fontFace, valign: 'top' });
  }

  // Slide 4: Dumbbell Gap Chart
  const s4 = pptx.addSlide();
  addSlideChrome(s4, '3. 양방향 인식 괴리(Blind Spot · 교직원 소진) 진단', 4);
  if (gapImg) {
    s4.addImage({
      data: `data:image/png;base64,${uint8ToBase64(gapImg.pngBytes)}`,
      x: 0.55,
      y: 1.2,
      w: 8.4,
      h: Math.min(5.4, (8.4 * gapImg.heightPx) / gapImg.widthPx),
    });
  }
  s4.addShape(pptx.ShapeType.roundRect, {
    x: 9.15,
    y: 1.2,
    w: 3.6,
    h: 5.4,
    fill: { color: WHITE },
    line: { color: 'FCA5A5', pt: 1 },
  });
  s4.addText('최우선 주목 영역 TOP 3', {
    x: 9.35,
    y: 1.38,
    w: 3.2,
    h: 0.35,
    fontSize: 13,
    bold: true,
    color: RED,
    fontFace,
  });
  const top3Text = [...quantSummary.domainScores]
    .sort((a, b) => Math.max(b.gapMax, Math.abs(b.gapMin)) - Math.max(a.gapMax, Math.abs(a.gapMin)))
    .slice(0, 3)
    .map(
      (d, idx) =>
        `${idx + 1}. ${d.domain}\n   교 ${d.teacher?.mean.toFixed(2) ?? '-'} / 학 ${d.student?.mean.toFixed(2) ?? '-'} / 부 ${d.parent?.mean.toFixed(2) ?? '-'}\n   격차: ${d.isTeacherBurnoutGap && !d.isBlindSpot ? `${d.gapMin.toFixed(2)} (소진)` : `+${d.gapMax.toFixed(2)}`}`,
    )
    .join('\n\n');
  s4.addText(top3Text, { x: 9.35, y: 1.85, w: 3.2, h: 4.5, fontSize: 11, color: SLATE_DARK, fontFace, valign: 'top' });

  // Slide 5: Triangulation Blind Spot Insights
  const s5 = pptx.addSlide();
  addSlideChrome(s5, '4. 3주체 삼각검증(정량 + 주관식 + 부서반성) 핵심 진단', 5);
  const bsRows = [
    [
      { text: '영역 / 진단', options: { bold: true, fill: { color: NAVY }, color: WHITE } },
      { text: '정량 근거', options: { bold: true, fill: { color: NAVY }, color: WHITE } },
      { text: '현장 목소리 & 부서 맥락', options: { bold: true, fill: { color: NAVY }, color: WHITE } },
      { text: '근본 원인 진단', options: { bold: true, fill: { color: NAVY }, color: WHITE } },
    ],
    ...blindSpots.slice(0, 4).map((bs) => [
      { text: `[${bs.domain}]\n${bs.title}`, options: { bold: true, color: bs.severity === 'HIGH' ? RED : NAVY } },
      { text: bs.quantEvidence },
      { text: `• ${bs.studentParentVoice[0] ?? ''}\n• ${bs.departmentContext.slice(0, 80)}` },
      { text: bs.rootCause },
    ]),
  ];
  s5.addTable(bsRows, {
    x: 0.55,
    y: 1.15,
    w: 12.2,
    colW: [2.5, 2.3, 4.0, 3.4],
    fontSize: 9.8,
    fontFace,
    border: { pt: 0.5, color: 'CBD5E1' },
    fill: { color: WHITE },
  });

  // Slide 6: Open-ended Sentiment & Topics
  const s6 = pptx.addSlide();
  addSlideChrome(s6, `5. 비식별 주관식 여론 분석 (총 ${report.openEndedClassifications.length}건)`, 6);
  const topicRows = [
    [
      { text: '토픽 영역', options: { bold: true, fill: { color: NAVY }, color: WHITE } },
      { text: '언급 건수 (학/부/교)', options: { bold: true, fill: { color: NAVY }, color: WHITE } },
      { text: '감성 분포 (긍정/건의/우려)', options: { bold: true, fill: { color: NAVY }, color: WHITE } },
      { text: '주요 키워드 & 대표 의견', options: { bold: true, fill: { color: NAVY }, color: WHITE } },
    ],
    ...topicClusters.slice(0, 6).map((c) => [
      { text: c.topic, options: { bold: true } },
      {
        text: `${c.totalMentions}건 (${c.byGroupCounts.STUDENT}/${c.byGroupCounts.PARENT}/${c.byGroupCounts.TEACHER})`,
        options: { align: 'center' as const },
      },
      {
        text: `${c.sentimentRatio.POSITIVE}% / ${c.sentimentRatio.SUGGESTION}% / ${c.sentimentRatio.CONCERN}%`,
        options: { align: 'center' as const },
      },
      {
        text: `[${c.topKeywords.slice(0, 3).map((k) => k.keyword).join(', ')}]\n"${(c.sampleQuotes[0]?.text ?? '').slice(0, 65)}"`,
      },
    ]),
  ];
  s6.addTable(topicRows, {
    x: 0.55,
    y: 1.15,
    w: 12.2,
    colW: [2.2, 2.2, 2.4, 5.4],
    fontSize: 10,
    fontFace,
    border: { pt: 0.5, color: 'CBD5E1' },
    fill: { color: WHITE },
  });

  // Slide 7: SWOT 4-Quadrant
  const s7 = pptx.addSlide();
  addSlideChrome(s7, '6. 우리 학교 교육과정 SWOT 4분면 종합 분석', 7);
  const swotBoxes = [
    { title: '강점 (Strengths)', items: swotAnalysis.strengths, x: 0.55, y: 1.18, color: EMERALD },
    { title: '약점 (Weaknesses)', items: swotAnalysis.weaknesses, x: 6.75, y: 1.18, color: RED },
    { title: '기회 (Opportunities)', items: swotAnalysis.opportunities, x: 0.55, y: 4.15, color: BLUE },
    { title: '위협 (Threats)', items: swotAnalysis.threats, x: 6.75, y: 4.15, color: AMBER },
  ];
  swotBoxes.forEach((box) => {
    s7.addShape(pptx.ShapeType.roundRect, {
      x: box.x,
      y: box.y,
      w: 6.0,
      h: 2.72,
      fill: { color: WHITE },
      line: { color: box.color, pt: 1.5 },
    });
    s7.addText(box.title, {
      x: box.x + 0.22,
      y: box.y + 0.14,
      w: 5.5,
      h: 0.35,
      fontSize: 13.5,
      bold: true,
      color: box.color,
      fontFace,
    });
    s7.addText(box.items.slice(0, 4).map((t) => `• ${t}`).join('\n'), {
      x: box.x + 0.22,
      y: box.y + 0.55,
      w: 5.55,
      h: 2.05,
      fontSize: 10.8,
      color: SLATE_DARK,
      fontFace,
      valign: 'top',
    });
  });

  // Slide 8: Next-Year Action Plan Matrix
  const s8 = pptx.addSlide();
  addSlideChrome(s8, `7. ${schoolProfile.nextAcademicYear}학년도 학교교육계획 중점 개선 과제`, 8);
  const actRows = [
    [
      { text: '순위/영역', options: { bold: true, fill: { color: NAVY }, color: WHITE } },
      { text: '차년도 목표 (SMART)', options: { bold: true, fill: { color: NAVY }, color: WHITE } },
      { text: '핵심 추진 방안', options: { bold: true, fill: { color: NAVY }, color: WHITE } },
      { text: '담당 · 시기 · 예산', options: { bold: true, fill: { color: NAVY }, color: WHITE } },
    ],
    ...nextYearActionPlan.slice(0, 6).map((act) => [
      {
        text: `[${act.priority}]\n${act.domain}`,
        options: { bold: true, align: 'center' as const, color: act.priority === 'P1' ? RED : NAVY },
      },
      { text: `${act.nextYearGoal}\n(지표: ${act.successMetric})` },
      { text: act.actionItems.slice(0, 2).map((a) => `· ${a}`).join('\n') },
      { text: `${act.ownerDepartment}\n${act.timeline}\n(${act.budgetHint})` },
    ]),
  ];
  s8.addTable(actRows, {
    x: 0.55,
    y: 1.15,
    w: 12.2,
    colW: [1.55, 3.6, 4.45, 2.6],
    fontSize: 9.5,
    fontFace,
    border: { pt: 0.5, color: 'CBD5E1' },
    fill: { color: WHITE },
  });

  // Slide 9: Workshop Discussion Agendas
  const s9 = pptx.addSlide();
  addSlideChrome(s9, `8. ${schoolProfile.nextAcademicYear}학년도 교직원 교육과정 대토론회 분임 토의 안건`, 9);
  const wsRows = [
    [
      { text: '안건', options: { bold: true, fill: { color: NAVY }, color: WHITE } },
      { text: '발제 주제 및 근거 수치', options: { bold: true, fill: { color: NAVY }, color: WHITE } },
      { text: '분임 집중 토의 질문', options: { bold: true, fill: { color: NAVY }, color: WHITE } },
    ],
    ...workshopDiscussionPrompts.slice(0, 4).map((w, idx) => [
      { text: `안건 ${idx + 1}\n[${w.relatedDomain}]`, options: { bold: true, align: 'center' as const, color: NAVY } },
      { text: `${w.agendaTitle}\n※ ${w.backgroundStat}` },
      { text: w.guidingQuestions.map((q, qi) => `Q${qi + 1}. ${q}`).join('\n') },
    ]),
  ];
  s9.addTable(wsRows, {
    x: 0.55,
    y: 1.15,
    w: 12.2,
    colW: [1.8, 4.6, 5.8],
    fontSize: 10,
    fontFace,
    border: { pt: 0.5, color: 'CBD5E1' },
    fill: { color: WHITE },
  });

  const out = await pptx.write({ outputType: 'blob' });
  return out as Blob;
}
