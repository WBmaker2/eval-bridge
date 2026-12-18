import Papa from 'papaparse';
import {
  DEFAULT_EVAL_DOMAINS,
  normalizeDomainList,
  type CurriculumEvalReport,
  type EvalDomain,
} from '../../types/evalBridge';
import { buildSimpleHwpxBytes } from '../hwpx/evalReportHwpxBuilder';
import { MIMETYPE_CONTENT } from '../hwpx/templates/containerXml';

export interface NextYearSurveyQuestion {
  id: string;
  domain: EvalDomain;
  trackingReason: string; // e.g., "2026 인식 괴리(+1.15) 추적" or "기본 영역 모니터링"
  studentPrompt: string;
  parentPrompt: string;
  teacherPrompt: string;
  scale: '5점 리커트';
}

export interface NextYearSurveyBlueprint {
  academicYear: number;
  schoolName: string;
  segmentQuestionStudent: string;
  segmentQuestionParent: string;
  segmentQuestionTeacher: string;
  questions: NextYearSurveyQuestion[];
  openEndedPrompt: string;
}

/**
 * Generates a 3-party aligned next-year survey blueprint directly tied to this year's
 * Blind Spots, Teacher Burnout signals, and Next-Year Action Plan success metrics
 * so next year's evaluation achieves 1:1 Item Alignment & exact Longitudinal YoY tracking!
 */
export function generateNextYearSurveyBlueprint(
  report: CurriculumEvalReport,
): NextYearSurveyBlueprint {
  const { schoolProfile, quantSummary, nextYearActionPlan } = report;
  const activeDomains = normalizeDomainList(
    report.activeDomains ?? schoolProfile.customDomains ?? [...DEFAULT_EVAL_DOMAINS],
  ).filter((d) => d !== '기타');

  const questions: NextYearSurveyQuestion[] = [];
  let seq = 1;

  // 1. Add tracking questions derived directly from Next-Year Action Plan (P1/P2 priority first)
  for (const act of nextYearActionPlan.slice(0, 6)) {
    const cleanGoal = act.nextYearGoal.replace(/^\d{4}학년도\s*/, '').trim();
    const shortTopic = act.actionItems[0]?.slice(0, 32) ?? act.domain;
    const tag = `[${act.domain}]`;
    questions.push({
      id: `Q-${seq++}`,
      domain: act.domain,
      trackingReason: `${act.priority} 개선과제 성과 추적 (${act.ownerDepartment})`,
      studentPrompt: `${tag} 올해 '${shortTopic}' 등 개선 노력을 통해 불편이나 부담이 줄고 만족도가 높아졌다.`,
      parentPrompt: `${tag} 학교의 '${shortTopic}' 관련 운영 및 사전 안내가 전년보다 개선되어 신뢰가 높아졌다.`,
      teacherPrompt: `${tag} '${cleanGoal}' 추진이 실제 교육 효과로 이어졌으며 교직원 업무 부담도 적정 수준이었다.`,
      scale: '5점 리커트',
    });
  }

  // 2. Ensure every active domain has at least 2 balanced aligned items
  for (const domain of activeDomains) {
    const existingCount = questions.filter((q) => q.domain === domain).length;
    const domainStat = quantSummary.domainScores.find((d) => d.domain === domain);
    const reason = domainStat?.isBlindSpot
      ? `전년 인식 괴리(+${domainStat.gapMax.toFixed(2)}) 해소 검증`
      : domainStat?.isTeacherBurnoutGap
        ? `전년 교직원 소진(${domainStat.gapMin.toFixed(2)}) 경감 검증`
        : '정기 영역 만족도 종단 모니터링';

    if (existingCount < 2) {
      questions.push({
        id: `Q-${seq++}`,
        domain,
        trackingReason: reason,
        studentPrompt: `[${domain}] 우리 학교의 ${domain} 운영 전반에 대해 만족한다.`,
        parentPrompt: `[${domain}] 학교의 ${domain} 교육활동과 안내가 체계적으로 운영되고 있다.`,
        teacherPrompt: `[${domain}] ${domain} 영역의 교육과정 운영이 계획대로 실효성 있게 이루어졌다.`,
        scale: '5점 리커트',
      });
    }
  }

  return {
    academicYear: schoolProfile.nextAcademicYear,
    schoolName: schoolProfile.schoolName,
    segmentQuestionStudent: '소속 학년을 선택해 주세요 (1학년 / 2학년 / 3학년 ...)',
    segmentQuestionParent: '자녀 학년을 선택해 주세요 (1학년 / 2학년 / 3학년 ...)',
    segmentQuestionTeacher: '담당 구분을 선택해 주세요 (담임교사 / 교과전담·비담임 / 부장교사 / 행정직원)',
    questions,
    openEndedPrompt:
      '학교 교육과정 운영에서 좋았던 점이나 다음 학년도에 꼭 개선되었으면 하는 점을 자유롭게 적어 주세요. (특정 실명·연락처 기재 금지)',
  };
}

/**
 * Exports the next-year 3-party aligned survey draft as an `.hwpx` document.
 */
export async function buildNextYearSurveyHwpxBlob(
  blueprint: NextYearSurveyBlueprint,
): Promise<Blob> {
  const bytes = await buildSimpleHwpxBytes({
    title: `${blueprint.academicYear}학년도 ${blueprint.schoolName} 3주체 교육과정 평가 설문지 초안 (공통 문항 대조표)`,
    paragraphs: [
      `※ 본 설문지 초안은 ${blueprint.academicYear - 1}학년도 평가에서 도출된 인식 괴리 및 개선 과제의 성과를 정확히 추적하기 위해 EvalBridge가 자동 설계한 3주체 1:1 공통 문항 매칭안입니다.`,
      `※ 모든 문항 머리에 [영역명] 태그가 포함되어 있어, 내년 연말 결과 CSV/엑셀을 EvalBridge에 업로드하면 영역 매핑과 3주체 문항별 비교가 100% 자동으로 수행됩니다.`,
      `[공통 분류 문항 (하위 집단 교차분석용)]`,
      `• 학생용: ${blueprint.segmentQuestionStudent}`,
      `• 학부모용: ${blueprint.segmentQuestionParent}`,
      `• 교직원용: ${blueprint.segmentQuestionTeacher}`,
      `[공통 주관식 문항] ${blueprint.openEndedPrompt}`,
    ],
    table: {
      headers: ['번호/영역', '추적 목적', '학생용 문항', '학부모용 문항', '교직원용 문항'],
      rows: blueprint.questions.map((q) => [
        `${q.id}\n${q.domain}`,
        q.trackingReason,
        q.studentPrompt,
        q.parentPrompt,
        q.teacherPrompt,
      ]),
    },
  });
  return new Blob([bytes.buffer as ArrayBuffer], { type: MIMETYPE_CONTENT });
}

/**
 * Exports the survey blueprint as a UTF-8 BOM CSV for Eureka / Excel import.
 */
export function buildNextYearSurveyCsv(blueprint: NextYearSurveyBlueprint): string {
  const rows = blueprint.questions.map((q) => ({
    문항번호: q.id,
    평가영역: q.domain,
    추적근거: q.trackingReason,
    척도: q.scale,
    학생용문항: q.studentPrompt,
    학부모용문항: q.parentPrompt,
    교직원용문항: q.teacherPrompt,
  }));
  return `\uFEFF${Papa.unparse(rows, { header: true })}`;
}

/**
 * Generates a ready-to-run Google Apps Script (.gs) that auto-creates 3 Google Forms
 * (Student, Parent, Teacher) with matching `[영역명]` headers for next year's EvalBridge import!
 */
export function buildGoogleFormsAppsScript(blueprint: NextYearSurveyBlueprint): string {
  const serialized = JSON.stringify(blueprint, null, 2);
  return `/**
 * EvalBridge 차년도 3주체 교육과정 평가 구글폼 자동 생성 스크립트
 * 사용 방법:
 * 1. https://script.google.com 접속 → '새 프로젝트' 클릭
 * 2. 아래 코드를 전체 붙여넣기 후 저장
 * 3. 상단 함수 선택에서 'createEvalBridgeForms' 선택 후 '실행' 클릭
 * 4. 실행 로그에 출력된 3개 구글폼(학생/학부모/교직원) URL을 바로 배포하세요!
 */

const BLUEPRINT = ${serialized};

function createEvalBridgeForms() {
  const scaleChoices = [
    '매우 그렇다(5)',
    '그렇다(4)',
    '보통이다(3)',
    '그렇지 않다(2)',
    '전혀 그렇지 않다(1)'
  ];

  const configs = [
    {
      key: 'studentPrompt',
      title: BLUEPRINT.academicYear + '학년도 ' + BLUEPRINT.schoolName + ' 학생 교육과정 평가 설문',
      segmentLabel: '학년',
      segmentChoices: ['1학년', '2학년', '3학년']
    },
    {
      key: 'parentPrompt',
      title: BLUEPRINT.academicYear + '학년도 ' + BLUEPRINT.schoolName + ' 학부모 교육과정 평가 설문',
      segmentLabel: '학년',
      segmentChoices: ['1학년', '2학년', '3학년']
    },
    {
      key: 'teacherPrompt',
      title: BLUEPRINT.academicYear + '학년도 ' + BLUEPRINT.schoolName + ' 교직원 교육과정 자체평가 설문',
      segmentLabel: '구분',
      segmentChoices: ['담임교사', '교과전담·비담임', '부장교사', '행정직원']
    }
  ];

  configs.forEach(function (cfg) {
    const form = FormApp.create(cfg.title);
    form.setDescription('본 설문은 익명으로 진행되며, 특정 교사·학생의 실명이나 연락처는 기재하지 말아 주세요.');

    form.addMultipleChoiceItem()
      .setTitle(cfg.segmentLabel)
      .setChoiceValues(cfg.segmentChoices)
      .setRequired(true);

    BLUEPRINT.questions.forEach(function (q) {
      form.addMultipleChoiceItem()
        .setTitle(q[cfg.key])
        .setChoiceValues(scaleChoices)
        .setRequired(true);
    });

    form.addParagraphTextItem()
      .setTitle(BLUEPRINT.openEndedPrompt)
      .setRequired(false);

    Logger.log(cfg.title + ' => 편집: ' + form.getEditUrl() + ' | 응답: ' + form.getPublishedUrl());
  });
}
`;
}
