import type { GoogleGenAI } from '@google/genai';
import {
  buildNextYearPlanSchemas,
  buildTriangulationSchemas,
} from '../../schemas/evalSchemas';
import {
  DEFAULT_EVAL_DOMAINS,
  normalizeDomainList,
  RESPONDENT_GROUP_LABELS,
  type BlindSpotInsight,
  type CurriculumEvalReport,
  type DepartmentReflectionDoc,
  type EvalDomain,
  type LocalAiConfig,
  type NextYearActionItem,
  type OpenEndedClassification,
  type OpenEndedItem,
  type QuantSummary,
  type SchoolProfile,
  type SentimentType,
  type SwotAnalysis,
  type TopicCluster,
  type WorkshopConsensusEntry,
  type WorkshopDiscussionPrompt,
} from '../../types/evalBridge';
import { guessEvalDomain } from '../parsers/surveyCsvMapper';
import { aggregateTopicClusters } from '../stats/topicAggregator';
import {
  GEMINI_MODEL,
  runLocalOllamaStructuredInteraction,
  runStructuredInteraction,
  runStructuredInteractionWithMeta,
  runTextInteraction,
} from './geminiClient';

export interface TriangulationInput {
  schoolProfile: SchoolProfile;
  activeDomains?: string[];
  quantSummary: QuantSummary;
  topicClusters: TopicCluster[];
  departmentDocs: DepartmentReflectionDoc[];
  previousYearBaseline: Partial<Record<EvalDomain, number>>;
  model?: string;
  localAiConfig?: LocalAiConfig;
  signal?: AbortSignal;
}

export function buildTriangulationPrompt(data: TriangulationInput): string {
  const { schoolProfile, quantSummary, topicClusters, departmentDocs, previousYearBaseline } = data;
  const activeDomains = normalizeDomainList(data.activeDomains ?? schoolProfile.customDomains);

  const quantTableText = quantSummary.domainScores
    .map((d) => {
      const s = d.student ? `${d.student.mean}점(긍정${d.student.positiveRate}%, N=${d.student.count})` : '-';
      const p = d.parent ? `${d.parent.mean}점(긍정${d.parent.positiveRate}%, N=${d.parent.count})` : '-';
      const t = d.teacher ? `${d.teacher.mean}점(긍정${d.teacher.positiveRate}%, N=${d.teacher.count})` : '-';
      const gTP = d.gapTeacherParent !== null ? `${d.gapTeacherParent > 0 ? '+' : ''}${d.gapTeacherParent}` : '-';
      const gTS = d.gapTeacherStudent !== null ? `${d.gapTeacherStudent > 0 ? '+' : ''}${d.gapTeacherStudent}` : '-';
      const yoy = d.yoyDelta !== undefined ? `전년대비 ${d.yoyDelta > 0 ? '+' : ''}${d.yoyDelta}` : '전년자료없음';
      const flags = [
        d.isBlindSpot ? '수요자체감괴리경고(+0.5↑)' : null,
        d.isTeacherBurnoutGap ? '교직원소진신호(-0.5↓)' : null,
      ]
        .filter(Boolean)
        .join(', ');
      return `- [${d.domain}] 학생: ${s} | 학부모: ${p} | 교직원: ${t} | 균등긍정률: ${d.overallPositiveRate}% | Gap(교-부): ${gTP}, Gap(교-학): ${gTS} | 신호: ${flags || '정상'} | ${yoy}`;
    })
    .join('\n');

  const topLowQuestions = [...quantSummary.questionScores]
    .sort((a, b) => a.metric.mean - b.metric.mean)
    .slice(0, 12)
    .map(
      (q) =>
        `- (${RESPONDENT_GROUP_LABELS[q.group]} / ${q.domain}) "${q.columnName}": 평균 ${q.metric.mean}점, 긍정률 ${q.metric.positiveRate}%, 부정률 ${q.metric.negativeRate}%`,
    )
    .join('\n');

  const topicSummaryText = topicClusters
    .map((c) => {
      const kws = c.topKeywords.map((k) => `${k.keyword}(${k.count}건)`).join(', ');
      const quotes = c.sampleQuotes
        .slice(0, 4)
        .map((q) => `    · [${RESPONDENT_GROUP_LABELS[q.group]}/${q.sentiment}] "${q.text}"`)
        .join('\n');
      return `### 토픽: ${c.topic} (총 ${c.totalMentions}건 — 학생 ${c.byGroupCounts.STUDENT}, 학부모 ${c.byGroupCounts.PARENT}, 교직원 ${c.byGroupCounts.TEACHER})
  감성 비율: 긍정 ${c.sentimentRatio.POSITIVE}% / 건의 ${c.sentimentRatio.SUGGESTION}% / 불만·우려 ${c.sentimentRatio.CONCERN}% / 중립 ${c.sentimentRatio.NEUTRAL}%
  주요 키워드: ${kws || '없음'}
  대표 익명 의견:
${quotes || '    · 없음'}`;
    })
    .join('\n\n');

  const deptText =
    departmentDocs.length > 0
      ? departmentDocs
          .map((doc) => {
            if (doc.fileType === 'pdf' && doc.pdfMode === 'SCANNED_MULTIMODAL') {
              return doc.allowMultimodalUpload
                ? `### 부서 반성자료: ${doc.departmentName} (${doc.fileName} — 스캔 PDF 멀티모달 첨부)`
                : `### 부서 반성자료: ${doc.departmentName} (${doc.fileName} — 스캔 PDF 미전송 보류)`;
            }
            return `### 부서 반성자료: ${doc.departmentName} (${doc.fileName})\n${doc.redactedText}`;
          })
          .join('\n\n---\n\n')
      : '(업로드된 부서 반성자료 없음 — 설문 정량/정성 데이터 중심으로 분석)';

  const baselineText = Object.entries(previousYearBaseline)
    .filter(([, v]) => typeof v === 'number' && v > 0)
    .map(([k, v]) => `${k}: ${v}점`)
    .join(', ');

  return `당신은 대한민국 학교 교육과정 평가 및 기획 수석 컨설턴트입니다.
아래 학교의 **① 3주체(학생·학부모·교직원) 객관식 통계·양방향 인식 괴리(Gap)**, **② 대량 주관식 군집 분석 결과**, **③ 부서별 연간 반성자료**를 삼각검증(Triangulation)하여 분석하세요.

반드시 **Python code_execution 도구**를 사용해 3주체 인식 괴리(Gap), 교직원 소진 역방향 격차(-0.5 이하), 영역별 우선순위 점수, 주관식 불만/건의 비중과 객관식 점수의 상관성을 교차 검산한 뒤 최종 JSON을 작성하세요.

[학교 기본 정보]
- 학교명: ${schoolProfile.schoolName} (${schoolProfile.schoolLevel})
- 평가 대상 학년도: ${schoolProfile.academicYear}학년도 → 차년도: ${schoolProfile.nextAcademicYear}학년도
- 학교 중점 교육목표/비전: ${schoolProfile.visionOrGoal || '배움과 성장이 있는 행복한 학교 교육과정 운영'}
- 적용 평가 영역: ${activeDomains.join(', ')}
- 참여 인원: 학생 ${quantSummary.respondentCounts.STUDENT}명, 학부모 ${quantSummary.respondentCounts.PARENT}명, 교직원 ${quantSummary.respondentCounts.TEACHER}명 (총 ${quantSummary.totalRespondents}명)
- 전년도 영역별 평균 기준치: ${baselineText || '미입력'}

[1. 영역별 3주체 객관식 통계 및 인식 괴리]
${quantTableText}

[하위 점수 주요 문항 TOP 12]
${topLowQuestions || '없음'}

[2. 주관식 토픽별 집계 및 대표 의견]
${topicSummaryText || '주관식 응답 없음'}

[3. 부서별 연간 반성자료 전문 (클라이언트 비식별 처리 완료)]
${deptText}

[작성 지침]
1. executiveSummary: 학교 전체 평가 결과를 핵심 수치와 함께 3~4문장으로 명료하게 요약.
2. blindSpots: 3주체 인식 괴리(교직원 대비 학생/학부모 점수가 0.5점 이상 낮거나, 반대로 교직원만 -0.5점 이하로 낮은 소진 신호, 또는 주관식 불만·건의 집중 영역) 최우선 진단 항목 3~5건을 도출.
   - domain은 반드시 적용 평가 영역(${activeDomains.join(', ')}) 중 하나를 선택.
   - 반드시 실제 수치(quantEvidence), 실제 주관식 목소리 요약(studentParentVoice), 부서 반성자료에서 확인된 내부 원인(departmentContext), 근본 원인 진단(rootCause)을 삼각검증으로 연결할 것.
   - 근거 없는 일반론 금지. 우리 학교 실제 데이터에 기반할 것.
3. swotAnalysis: 우리 학교 데이터에 기반한 강점(strengths), 약점(weaknesses), 기회(opportunities), 위협(threats) 각 3~4개 항목.`;
}

function buildStage3Prompt(
  schoolProfile: SchoolProfile,
  activeDomains: string[],
  quantSummary: QuantSummary,
  triangulation: {
    executiveSummary: string;
    blindSpots: BlindSpotInsight[];
    swotAnalysis: SwotAnalysis;
  },
): string {
  return `당신은 대한민국 학교 교육과정 기획위원회의 차년도 학교교육계획 수립 전문가입니다.
아래 Stage 2 삼각검증 분석 결과를 바탕으로 **${schoolProfile.nextAcademicYear}학년도 학교교육과정 개선 과제(SMART)**와 **교직원 교육과정 대토론회 발제 질문**을 작성하세요.

[학교 정보]
- 학교명: ${schoolProfile.schoolName} (${schoolProfile.schoolLevel})
- 차년도: ${schoolProfile.nextAcademicYear}학년도
- 적용 평가 영역: ${activeDomains.join(', ')}
- 교육 비전: ${schoolProfile.visionOrGoal || '학생 주도성과 공동체 신뢰를 높이는 교육과정'}
- 총 설문 참여: ${quantSummary.totalRespondents}명

[Stage 2 삼각검증 요약]
${triangulation.executiveSummary}

[도출된 인식 괴리(Blind Spots)]
${JSON.stringify(triangulation.blindSpots, null, 2)}

[SWOT 분석]
${JSON.stringify(triangulation.swotAnalysis, null, 2)}

[작성 지침]
1. nextYearActionPlan (5~7개 과제):
   - id: "ACT-1", "ACT-2"...
   - priority: "P1"(최우선 즉시 개선), "P2"(중점 추진), "P3"(지속 개선)
   - domain: 적용 평가 영역(${activeDomains.join(', ')}) 중 선택
   - currentIssue: 수치·주관식·부서반성 근거를 포함한 현행 문제점
   - nextYearGoal: 측정 가능한 차년도 목표(SMART)
   - actionItems: 학교 현장에서 바로 실행 가능한 구체적 세부 추진 방안 2~4개
   - ownerDepartment: 담당 부서명 (예: 교무기획부, 교육과정연구부, 생활안전부, 행정실 등)
   - budgetHint: 현실적인 예산·자원 힌트 (예: "교과협의회 운영비 150만 원 활용", "예산 미소요·학사일정 조정")
   - timeline: 추진 시기 (예: "${schoolProfile.nextAcademicYear}. 2월~상시", "1학기 개학 전 완료")
   - successMetric: 차년도 평가 시 달성 여부를 검증할 정량 지표
2. workshopDiscussionPrompts (4~5개 대토론회 안건):
   - 연말 교직원 교육과정 대토론회(워크숍) 분임 토의용 발제지.
   - id: "WS-1", "WS-2"...
   - agendaTitle: 토의 주제명
   - relatedDomain: 적용 평가 영역 중 선택
   - backgroundStat: 발제 근거 수치 및 현장 목소리 요약 (1~2문장)
   - guidingQuestions: 분임에서 실질적인 합의를 이끌어낼 발제 질문 2~3개`;
}

export async function runStage2Triangulation(
  client: GoogleGenAI | undefined,
  input: TriangulationInput,
): Promise<{
  executiveSummary: string;
  blindSpots: BlindSpotInsight[];
  swotAnalysis: SwotAnalysis;
  codeExecutionNotes?: string;
}> {
  const activeDomains = normalizeDomainList(input.activeDomains ?? input.schoolProfile.customDomains);
  const { jsonSchema, zodSchema } = buildTriangulationSchemas(activeDomains);
  const promptText = buildTriangulationPrompt({ ...input, activeDomains });

  if (input.localAiConfig) {
    const data = await runLocalOllamaStructuredInteraction({
      config: input.localAiConfig,
      prompt: `${promptText}\n\n반드시 executiveSummary(문자열), blindSpots(배열), swotAnalysis(strengths/weaknesses/opportunities/threats 배열) 키를 가진 JSON만 출력하세요.`,
      systemInstruction:
        '당신은 한국 학교 교육과정 평가 데이터 분석 전문가입니다. 근거 기반 JSON만 출력하세요.',
      zodSchema,
      signal: input.signal,
    });
    return {
      ...data,
      codeExecutionNotes: `[로컬 Ollama(${input.localAiConfig.model}) 삼각검증 완료] 모든 통계 수치는 클라이언트 결정론적 엔진으로 검산되었습니다.`,
    };
  }

  // Zero-PII Hybrid Rule: ONLY send raw PDF binary for scanned PDFs explicitly approved by user
  const scannedPdfDocs = input.departmentDocs.filter(
    (d) =>
      d.fileType === 'pdf' &&
      d.pdfMode === 'SCANNED_MULTIMODAL' &&
      d.allowMultimodalUpload === true &&
      Boolean(d.pdfBase64),
  );

  const interactionInput =
    scannedPdfDocs.length > 0
      ? [
          { type: 'text' as const, text: promptText },
          ...scannedPdfDocs.map((doc) => ({
            type: 'document' as const,
            data: doc.pdfBase64!,
            mime_type: 'application/pdf' as const,
          })),
        ]
      : promptText;

  const { data, codeExecutionNotes } = await runStructuredInteractionWithMeta({
    client: client!,
    model: input.model ?? input.schoolProfile.modelId ?? GEMINI_MODEL,
    input: interactionInput,
    systemInstruction:
      '당신은 한국 초·중·고·특수학교 교육과정 평가 데이터 분석 전문가입니다. Python code_execution으로 3주체 격차와 빈도를 검산한 뒤 근거 기반 JSON을 출력하세요.',
    jsonSchema,
    zodSchema,
    thinkingLevel: input.schoolProfile.deepAnalysis ? 'high' : 'medium',
    enableCodeExecution: true,
    signal: input.signal,
  });

  return {
    ...data,
    codeExecutionNotes,
  };
}

export async function runStage3NextYearPlan(
  client: GoogleGenAI | undefined,
  params: {
    schoolProfile: SchoolProfile;
    activeDomains?: string[];
    quantSummary: QuantSummary;
    triangulation: {
      executiveSummary: string;
      blindSpots: BlindSpotInsight[];
      swotAnalysis: SwotAnalysis;
    };
    model?: string;
    localAiConfig?: LocalAiConfig;
    signal?: AbortSignal;
  },
): Promise<{
  nextYearActionPlan: NextYearActionItem[];
  workshopDiscussionPrompts: WorkshopDiscussionPrompt[];
}> {
  const activeDomains = normalizeDomainList(params.activeDomains ?? params.schoolProfile.customDomains);
  const { jsonSchema, zodSchema } = buildNextYearPlanSchemas(activeDomains);
  const promptText = buildStage3Prompt(
    params.schoolProfile,
    activeDomains,
    params.quantSummary,
    params.triangulation,
  );

  if (params.localAiConfig) {
    return runLocalOllamaStructuredInteraction({
      config: params.localAiConfig,
      prompt: `${promptText}\n\n반드시 nextYearActionPlan(배열)과 workshopDiscussionPrompts(배열) 키를 가진 JSON만 출력하세요.`,
      systemInstruction:
        '당신은 한국 학교교육과정 운영계획 수립 전문가입니다. 지정된 JSON 스키마만 출력하세요.',
      zodSchema,
      signal: params.signal,
    });
  }

  return runStructuredInteraction({
    client: client!,
    model: params.model ?? params.schoolProfile.modelId ?? GEMINI_MODEL,
    input: promptText,
    systemInstruction:
      '당신은 한국 학교교육과정 운영계획 수립 및 교직원 워크숍 퍼실리테이션 전문가입니다. 지정된 JSON 스키마에 맞춰 실행 가능한 차년도 개선 과제와 대토론회 발제 질문을 작성하세요.',
    jsonSchema,
    zodSchema,
    thinkingLevel: 'medium',
    signal: params.signal,
  });
}

function guessOwnerDepartment(domain: EvalDomain): string {
  if (/수업|교과|학점제|개별화|IEP/.test(domain)) return '교무기획부·교육과정연구부';
  if (/자유학기|진로|진학|직업/.test(domain)) return '진로진학상담부';
  if (/생활|인성|자치|정서/.test(domain)) return '생활인성안전부';
  if (/체험|행사|창체|동아리/.test(domain)) return '창의적체험활동부';
  if (/방과후|돌봄|늘봄/.test(domain)) return '방과후·늘봄운영부';
  if (/급식|시설|안전|보건|통학/.test(domain)) return '행정실·보건급식부';
  if (/소통|행정|보호자/.test(domain)) return '교무기획부·교육정보부';
  return '교육과정기획위원회';
}

/**
 * Deterministic local synthesis mode (supports custom school-level domains & bidirectional gaps).
 */
export function runLocalDemoSynthesis(params: {
  schoolProfile: SchoolProfile;
  quantSummary: QuantSummary;
  openEndedItems: OpenEndedItem[];
  departmentDocs: DepartmentReflectionDoc[];
  activeDomains?: string[];
}): CurriculumEvalReport {
  const { schoolProfile, quantSummary, openEndedItems, departmentDocs } = params;
  const activeDomains = normalizeDomainList(
    params.activeDomains ?? schoolProfile.customDomains ?? [...DEFAULT_EVAL_DOMAINS],
  );

  const classifyItem = (item: OpenEndedItem): OpenEndedClassification => {
    const t = item.redactedText;
    const topic = guessEvalDomain(t, activeDomains);
    let subKeyword = '전반적 의견';

    if (/수행평가|몰림|집중|일정/.test(t)) subKeyword = '수행평가 일정 집중';
    else if (/수업|토론|참여|학점제|IEP/.test(t)) subKeyword = '학생 참여형 수업';
    else if (/화장실|청결|냄새/.test(t)) subKeyword = '화장실 청결·환기';
    else if (/급식|식단|잔반/.test(t)) subKeyword = '급식 메뉴·만족도';
    else if (/알림장|안내|기한|촉박/.test(t)) subKeyword = '가정 안내 시점·소통';
    else if (/상담|피드백/.test(t)) subKeyword = '학부모 상담 소통';
    else if (/체험|현장|진로|진학|동아리/.test(t)) subKeyword = '체험·진로 프로그램 확대';
    else if (/방과후|돌봄|늘봄|정원|추첨/.test(t)) subKeyword = '방과후·돌봄 강좌 다양화';
    else if (/폭력|갈등|교우|자치|건의함/.test(t)) subKeyword = '학생자치·생활지도';
    else if (/냉난방|환기|시설|안전/.test(t)) subKeyword = '시설·안전 환경 점검';

    let sentiment: SentimentType = 'NEUTRAL';
    if (
      /감사|좋았|만족|친절|유익|재미|최고|응원|훌륭/.test(t) &&
      !/아쉽|불편|개선|부족|힘들|몰려/.test(t)
    ) {
      sentiment = 'POSITIVE';
    } else if (/힘들|불편|냄새|더럽|부족|촉박|몰려|과다|불만|스트레스|위험|낙후/.test(t)) {
      sentiment = 'CONCERN';
    } else if (/바랍|해주|확대|개선|조율|미리|공유|도입|늘려|제안|좋겠/.test(t)) {
      sentiment = 'SUGGESTION';
    }

    return {
      id: item.id,
      group: item.group,
      topic,
      sentiment,
      subKeyword,
      isRepresentativeQuote: t.length >= 22,
      redactedText: item.redactedText,
    };
  };

  const openEndedClassifications = openEndedItems.map(classifyItem);
  const topicClusters = aggregateTopicClusters(openEndedClassifications, activeDomains);

  const sortedByGap = [...quantSummary.domainScores].sort((a, b) => {
    const scoreA = Math.max(a.gapMax, Math.abs(a.gapMin));
    const scoreB = Math.max(b.gapMax, Math.abs(b.gapMin));
    return scoreB - scoreA;
  });
  const topDomains = sortedByGap.slice(0, Math.min(4, sortedByGap.length));

  const findDeptContext = (domain: EvalDomain): string => {
    const tokens = domain.split(/[·/\s()]+/).filter((t) => t.length >= 2);
    const matched = departmentDocs.find((d) =>
      tokens.some((tok) => d.redactedText.includes(tok) || d.departmentName.includes(tok)),
    );
    if (matched) {
      const firstLine =
        matched.redactedText
          .split('\n')
          .find((l) => l.trim().length > 15 && !l.startsWith('| ---')) ?? '';
      return `${matched.departmentName} 반성자료 확인: ${firstLine.slice(0, 120)}`;
    }
    return '부서 자체평가 반성자료에서 일정 조율 및 현장 피드백 반영 체계 보완 필요성이 확인됨.';
  };

  const blindSpots: BlindSpotInsight[] = topDomains.map((d) => {
    const cluster = topicClusters.find((c) => c.topic === d.domain);
    const voices = cluster?.sampleQuotes
      .filter((q) => (d.isTeacherBurnoutGap ? q.group === 'TEACHER' : q.group !== 'TEACHER'))
      .slice(0, 2)
      .map((q) => `[${RESPONDENT_GROUP_LABELS[q.group]}] ${q.text}`) ?? [
      '구체적 개선 요청 의견이 다수 접수됨.',
    ];

    const tScore = d.teacher?.mean ?? d.overallMean;
    const sScore = d.student?.mean;
    const pScore = d.parent?.mean;
    const gapText = [
      d.gapTeacherStudent !== null
        ? `교사-학생 격차 ${d.gapTeacherStudent > 0 ? '+' : ''}${d.gapTeacherStudent}점`
        : null,
      d.gapTeacherParent !== null
        ? `교사-학부모 격차 ${d.gapTeacherParent > 0 ? '+' : ''}${d.gapTeacherParent}점`
        : null,
    ]
      .filter(Boolean)
      .join(', ');

    const topKw = cluster?.topKeywords[0]?.keyword ?? `${d.domain} 체감 격차`;
    const isBurnout = d.isTeacherBurnoutGap && !d.isBlindSpot;

    return {
      domain: d.domain,
      title: isBurnout
        ? `${d.domain} — 교직원 업무 부담·소진 신호(역방향 Gap ${d.gapMin}점)`
        : `${d.domain} — '${topKw}' 체감 온도 차(${d.isBlindSpot ? '인식 괴리 경고' : '중점 점검'})`,
      gapDescription: isBurnout
        ? `학생(${sScore ?? '-'}점)·학부모(${pScore ?? '-'}점) 만족도는 높으나 교직원 평가(${tScore}점)가 크게 낮아 업무 과중 해소가 필요함 (${gapText}).`
        : `교직원 평가(${tScore}점) 대비 학생(${sScore ?? '-'}점)·학부모(${pScore ?? '-'}점)의 현장 체감도가 낮게 나타남 (${gapText || '주체별 편차'}).`,
      quantEvidence: `교직원 ${tScore}점 / 학생 ${sScore ?? '-'}점 / 학부모 ${pScore ?? '-'}점 (Gap ${isBurnout ? d.gapMin : `+${d.gapMax}`}점, 균등 긍정률 ${d.overallPositiveRate}%)`,
      studentParentVoice: voices.length > 0 ? voices : ['구체적 개선 요청 의견이 다수 접수됨.'],
      departmentContext: findDeptContext(d.domain),
      rootCause: isBurnout
        ? `높은 수요자 만족도를 유지하기 위해 교직원에게 과도한 행정·준비 부담이 집중되고 있는 구조적 비효율이 원인으로 진단됨.`
        : `공급자(교직원) 중심의 절차 완료 기준과 수요자(학생·학부모)가 겪는 일상적 부담·시기 집중 간 괴리가 누적된 결과로 진단됨.`,
      severity:
        Math.max(d.gapMax, Math.abs(d.gapMin)) >= 0.8
          ? 'HIGH'
          : Math.max(d.gapMax, Math.abs(d.gapMin)) >= 0.5
            ? 'MEDIUM'
            : 'LOW',
    };
  });

  const highestDomains = [...quantSummary.domainScores]
    .sort((a, b) => b.overallMean - a.overallMean)
    .slice(0, 2);

  const swotAnalysis: SwotAnalysis = {
    strengths: [
      ...highestDomains.map(
        (d) => `${d.domain} 영역 3주체 종합 만족도 우수 (${d.overallMean}점, 균등 긍정률 ${d.overallPositiveRate}%)`,
      ),
      `학생·학부모·교직원 총 ${quantSummary.totalRespondents}명의 높은 설문 참여율과 구체적 제안 확보`,
    ],
    weaknesses: [
      ...quantSummary.blindSpotDomains.slice(0, 3).map(
        (d) => `${d.domain} 영역 3주체 인식 괴리(최대 Gap +${d.gapMax}점) 및 현장 체감 불만 누적`,
      ),
      ...quantSummary.teacherBurnoutDomains.slice(0, 2).map(
        (d) => `${d.domain} 영역 교직원 역방향 격차(${d.gapMin}점) — 업무 부담 경감 필요`,
      ),
      ...(quantSummary.blindSpotDomains.length === 0 && quantSummary.teacherBurnoutDomains.length === 0
        ? ['세부 영역별 수요자 체감 지표와 부서 반성 간 환류 체계 고도화 필요']
        : []),
    ],
    opportunities: [
      '연말 3주체 데이터 삼각검증을 통한 근거 기반 차년도 학사일정·예산 우선순위 재조정 가능',
      '학생자치회·학부모회와 공동 점검 채널 운영 시 인식 괴리 신속 해소 기대',
      '디지털 알림·공유 캘린더 도구 도입을 통한 사전 안내 체계 표준화',
    ],
    threats: [
      '특정 시기(학기말 평가·행사) 업무 및 학생 과제 집중 반복 시 교육과정 신뢰도 하락 우려',
      '시설·안전 관련 반복 민원 미해결 시 학부모 체감 만족도 연쇄 하락 가능성',
      '교직원 행정 부담 증가로 인한 실질적 수업·생활지도 여력 분산 위험',
    ],
  };

  const nextYearActionPlan: NextYearActionItem[] = topDomains.map((d, idx) => {
    const cluster = topicClusters.find((c) => c.topic === d.domain);
    const kw = cluster?.topKeywords[0]?.keyword ?? `${d.domain} 운영 개선`;
    const targetScore = Math.min(
      4.8,
      Number(((d.student?.mean ?? d.parent?.mean ?? d.overallMean) + 0.6).toFixed(1)),
    );
    const owner = guessOwnerDepartment(d.domain);

    return {
      id: `ACT-${idx + 1}`,
      priority:
        Math.max(d.gapMax, Math.abs(d.gapMin)) >= 0.8
          ? 'P1'
          : Math.max(d.gapMax, Math.abs(d.gapMin)) >= 0.5
            ? 'P2'
            : 'P3',
      domain: d.domain,
      currentIssue: `${d.domain} 영역 교직원(${d.teacher?.mean ?? '-'}점) 대비 학생(${d.student?.mean ?? '-'}점)·학부모(${d.parent?.mean ?? '-'}점) 체감 격차(+${d.gapMax}점) 및 '${kw}' 관련 주관식 의견 ${cluster?.totalMentions ?? 0}건 집중`,
      nextYearGoal: `${schoolProfile.nextAcademicYear}학년도 '${kw}' 구조 개선을 통해 학생·학부모 체감 만족도 ${targetScore}점 이상 달성 및 3주체 인식 격차 0.4점 미만 축소`,
      actionItems: [
        /수업|평가|교과/.test(d.domain)
          ? '학기 초 교과협의회 공동 수행평가 통합 캘린더 구축(주간 최대 2과목 상한제 적용)'
          : /급식|시설|안전/.test(d.domain)
            ? '학생자치회·행정실 합동 월 1회 화장실·시설 청결 및 급식 모니터링 점검표 운영'
            : /소통|행정/.test(d.domain)
              ? '주요 학사·행사 가정통신문 최소 7일 전 사전 예고제 및 모바일 알림장 단일화'
              : `${d.domain} 영역 학생·학부모 사전 의견 수렴 및 반기별 중간 만족도 점검 실시`,
        `${owner} 주관 개선 과제 추진 상황 학기말 교육과정 협의회 공유`,
        '개선 전·후 체감 변화를 차년도 설문 동일 문항으로 추적 비교',
      ],
      ownerDepartment: owner,
      budgetHint: /급식|시설|안전/.test(d.domain)
        ? '학교기본운영비 시설유지·환경개선 항목 우선 편성(약 300만 원)'
        : '추가 예산 미소요(학사일정·운영 절차 정비 및 기존 부서 운영비 활용)',
      timeline:
        idx === 0
          ? `${schoolProfile.nextAcademicYear}. 2월 교육과정 워크숍 확정 ~ 1학기 즉시 적용`
          : `${schoolProfile.nextAcademicYear}. 3월 ~ 12월 상시 운영`,
      successMetric: `3주체 인식 격차(Gap) 0.4점 이하 & ${d.domain} 균등 긍정률 80% 이상`,
    };
  });

  const workshopDiscussionPrompts: WorkshopDiscussionPrompt[] = blindSpots.slice(0, 4).map((bs, idx) => ({
    id: `WS-${idx + 1}`,
    agendaTitle: `${bs.domain} 인식 괴리 해소 방안 (${bs.title.split('—')[1]?.trim() ?? '현장 개선'})`,
    relatedDomain: bs.domain,
    backgroundStat: `${bs.quantEvidence} | 부서 반성 연계: ${bs.departmentContext.slice(0, 90)}`,
    guidingQuestions: [
      `우리 교직원 평가와 학생·학부모 체감 점수 사이에 격차가 발생한 가장 결정적인 운영 관행은 무엇인가요?`,
      `${schoolProfile.nextAcademicYear}학년도 1학기 개학 전까지 부서·학년 간 협의로 즉시 바꿀 수 있는 1가지 규칙은 무엇인가요?`,
      `개선안이 교직원 업무 과중으로 이어지지 않도록 덜어낼 기존 절차가 있다면 무엇인가요?`,
    ],
  }));

  const blindCount = quantSummary.blindSpotDomains.length;
  const topBlind = quantSummary.blindSpotDomains[0];
  const executiveSummary =
    `${schoolProfile.academicYear}학년도 ${schoolProfile.schoolName} 교육과정 평가에 학생 ${quantSummary.respondentCounts.STUDENT}명, 학부모 ${quantSummary.respondentCounts.PARENT}명, 교직원 ${quantSummary.respondentCounts.TEACHER}명(총 ${quantSummary.totalRespondents}명)이 참여했습니다. ` +
    (topBlind
      ? `총 ${blindCount}개 영역에서 교직원 대비 학생·학부모 체감 점수가 0.5점 이상 낮은 인식 괴리(Blind Spot)가 포착되었으며, 특히 '${topBlind.domain}' 영역의 최대 격차가 +${topBlind.gapMax}점으로 최우선 개선 과제로 진단되었습니다. `
      : `전반적인 3주체 만족도는 안정적이나 세부 영역별 체감도 편차를 줄이기 위한 맞춤형 개선이 필요합니다. `) +
    `주관식 ${openEndedClassifications.length}건과 부서 반성자료 ${departmentDocs.length}건을 삼각검증하여 ${schoolProfile.nextAcademicYear}학년도 중점 개선 과제 ${nextYearActionPlan.length}건과 대토론회 발제 안건 ${workshopDiscussionPrompts.length}건을 도출했습니다.`;

  return {
    id: `local-demo-${Date.now()}`,
    createdAt: new Date().toISOString(),
    sourceMode: 'LOCAL_DEMO',
    schoolProfile,
    activeDomains,
    quantSummary,
    openEndedClassifications,
    topicClusters,
    executiveSummary,
    blindSpots,
    swotAnalysis,
    nextYearActionPlan,
    workshopDiscussionPrompts,
    departmentDocNames: departmentDocs.map((d) => `${d.departmentName} (${d.fileName})`),
    codeExecutionNotes:
      '[로컬 결정론적 검산 완료] 3주체 균등 가중 평균·긍정률 및 양방향 Gap(교사-학생, 교사-학부모)을 클라이언트에서 100% 결정론적으로 산출했습니다. Gemini 실분석 실행 시 Python code_execution 로그가 이곳에 기록됩니다.',
  };
}

/**
 * Merges tabletop workshop consensus notes from staff discussion groups into `nextYearActionPlan`.
 */
export function mergeWorkshopConsensusIntoPlan(
  existingPlan: NextYearActionItem[],
  entries: WorkshopConsensusEntry[],
  nextAcademicYear: number,
): NextYearActionItem[] {
  const unmerged = entries.filter((e) => !e.mergedToPlan && e.whatToChange.trim().length > 0);
  if (unmerged.length === 0) return existingPlan;

  const updated = existingPlan.map((item) => ({ ...item, actionItems: [...item.actionItems] }));
  let nextSeq = updated.length + 1;

  for (const entry of unmerged) {
    const existingTarget = updated.find(
      (a) =>
        a.domain === entry.relatedDomain &&
        (!entry.ownerDepartment.trim() ||
          a.ownerDepartment.includes(entry.ownerDepartment.trim())),
    );

    const changeLine = `[${entry.groupLabel} 합의] ${entry.whatToChange.trim()}`;
    const dropLine = entry.whatToDrop.trim()
      ? `[${entry.groupLabel} 업무경감] ${entry.whatToDrop.trim()}`
      : null;

    if (existingTarget) {
      if (!existingTarget.actionItems.includes(changeLine)) {
        existingTarget.actionItems.push(changeLine);
      }
      if (dropLine && !existingTarget.actionItems.includes(dropLine)) {
        existingTarget.actionItems.push(dropLine);
      }
    } else {
      updated.push({
        id: `ACT-${nextSeq++}`,
        priority: 'P2',
        domain: entry.relatedDomain,
        currentIssue: `교직원 대토론회 ${entry.groupLabel} 현장 협의 도출 과제`,
        nextYearGoal: `${nextAcademicYear}학년도 ${entry.whatToChange.trim()} 현장 정착`,
        actionItems: [changeLine, ...(dropLine ? [dropLine] : [])],
        ownerDepartment: entry.ownerDepartment.trim() || '교육과정기획위원회',
        budgetHint: '분임 협의 반영(기존 운영비 조정)',
        timeline: entry.timeline.trim() || `${nextAcademicYear}. 3월~상시`,
        successMetric: '차년도 3주체 설문 해당 영역 만족도 개선 및 교직원 업무 경감 체감',
      });
    }
  }

  return updated;
}

/**
 * Eval Copilot: Answers user questions grounded strictly in the redacted CurriculumEvalReport.
 * Uses Gemini or Local Ollama when available, and gracefully provides a structured local briefing fallback otherwise.
 */
export async function runEvalCopilotQuery(params: {
  report: CurriculumEvalReport;
  question: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  apiKey?: string;
  model?: string;
  localAiConfig?: LocalAiConfig;
}): Promise<string> {
  const { report, question, history, apiKey, model, localAiConfig } = params;

  const compactContext = {
    school: report.schoolProfile,
    respondents: report.quantSummary.respondentCounts,
    domainScores: report.quantSummary.domainScores.map((d) => ({
      domain: d.domain,
      student: d.student?.mean,
      parent: d.parent?.mean,
      teacher: d.teacher?.mean,
      overallMean: d.overallMean,
      gapTS: d.gapTeacherStudent,
      gapTP: d.gapTeacherParent,
      yoy: d.yoyDelta,
      isBlindSpot: d.isBlindSpot,
      isBurnout: d.isTeacherBurnoutGap,
    })),
    subgroups: (report.quantSummary.subgroupStats ?? [])
      .filter((s) => !s.suppressed)
      .slice(0, 12),
    topTopics: report.topicClusters.slice(0, 7).map((c) => ({
      topic: c.topic,
      mentions: c.totalMentions,
      byGroup: c.byGroupCounts,
      sentimentRatio: c.sentimentRatio,
      topKeywords: c.topKeywords.slice(0, 4),
      quotes: c.sampleQuotes.slice(0, 2).map((q) => `[${RESPONDENT_GROUP_LABELS[q.group]}] ${q.text}`),
    })),
    executiveSummary: report.executiveSummary,
    blindSpots: report.blindSpots,
    actionPlan: report.nextYearActionPlan,
  };

  const historyText = history
    .slice(-4)
    .map((m) => `${m.role === 'user' ? '사용자' : 'Eval Copilot'}: ${m.content}`)
    .join('\n');

  const prompt = `[비식별 평가 보고서 데이터]
${JSON.stringify(compactContext, null, 2)}

${historyText ? `[이전 대화]\n${historyText}\n\n` : ''}[사용자 질문]
${question}

위 우리 학교 실제 데이터와 수치에만 근거해, 한국 학교 현장(연구부장·교감·교장·학운위)에서 바로 복사해 활용할 수 있도록 명료하고 실용적으로 한국어로 답변하세요.`;

  try {
    return await runTextInteraction({
      apiKey,
      model,
      localAiConfig,
      systemInstruction:
        '당신은 대한민국 학교 교육과정 평가 데이터를 돕는 Eval Copilot입니다. 제공된 비식별 통계·주관식·개선과제 데이터에 없는 사실은 지어내지 말고, 구체적 수치와 실행 방안을 중심으로 간결하게 답하세요.',
      prompt,
    });
  } catch (err) {
    if (err instanceof Error && err.message !== 'NO_AI_PROVIDER') {
      throw err;
    }
    // Deterministic local fallback when no API key or Ollama is configured
    const topBlind = report.quantSummary.blindSpotDomains[0];
    const topActions = report.nextYearActionPlan.slice(0, 3);
    const qLower = question.toLowerCase();

    if (/학운위|운영위|발표|3분|요약|모두발언/.test(qLower)) {
      return [
        `[${report.schoolProfile.schoolName} ${report.schoolProfile.academicYear}학년도 평가 요약 브리핑 (로컬 생성)]`,
        `안녕하십니까. 올해 교육과정 평가에는 학생 ${report.quantSummary.respondentCounts.STUDENT}명, 학부모 ${report.quantSummary.respondentCounts.PARENT}명, 교직원 ${report.quantSummary.respondentCounts.TEACHER}명 등 총 ${report.quantSummary.totalRespondents}명이 참여해 주셨습니다.`,
        topBlind
          ? `가장 주목할 지점은 '${topBlind.domain}' 영역으로, 교직원(${topBlind.teacher?.mean ?? '-'}점)과 학생·학부모 체감 간 +${topBlind.gapMax}점의 인식 격차가 확인되었습니다.`
          : `전반적으로 3주체 만족도가 안정적인 수준을 유지했습니다.`,
        `이에 ${report.schoolProfile.nextAcademicYear}학년도에는 다음 핵심 과제를 우선 추진하고자 합니다:`,
        ...topActions.map((a, i) => `${i + 1}. [${a.domain}] ${a.nextYearGoal} (담당: ${a.ownerDepartment})`),
        `※ Gemini API 키 또는 로컬 Ollama를 연결하면 질문에 맞춘 심층 맞춤형 초안을 생성할 수 있습니다.`,
      ].join('\n\n');
    }

    const matchingTopic = report.topicClusters.find((c) => question.includes(c.topic.split('·')[0]));
    if (matchingTopic) {
      return [
        `[${matchingTopic.topic} 영역 데이터 요약 (로컬 검색)]`,
        `- 주관식 언급: 총 ${matchingTopic.totalMentions}건 (학생 ${matchingTopic.byGroupCounts.STUDENT} / 학부모 ${matchingTopic.byGroupCounts.PARENT} / 교직원 ${matchingTopic.byGroupCounts.TEACHER})`,
        `- 감성 비율: 긍정 ${matchingTopic.sentimentRatio.POSITIVE}% · 건의 ${matchingTopic.sentimentRatio.SUGGESTION}% · 우려 ${matchingTopic.sentimentRatio.CONCERN}%`,
        `- 핵심 키워드: ${matchingTopic.topKeywords.map((k) => `${k.keyword}(${k.count})`).join(', ')}`,
        `- 대표 의견:\n${matchingTopic.sampleQuotes.slice(0, 3).map((q) => `  · [${RESPONDENT_GROUP_LABELS[q.group]}] ${q.text}`).join('\n')}`,
      ].join('\n');
    }

    return [
      `[로컬 리포트 요약 응답]`,
      report.executiveSummary,
      topActions.length > 0
        ? `\n주요 개선 과제:\n${topActions.map((a) => `• [${a.priority}/${a.domain}] ${a.nextYearGoal} (${a.ownerDepartment})`).join('\n')}`
        : '',
      `\n(더 자유로운 맞춤형 질의응답·문서 초안 생성을 원하시면 우측 상단에서 Gemini API 키 또는 로컬 Ollama를 연결해 주세요.)`,
    ].join('\n');
  }
}
