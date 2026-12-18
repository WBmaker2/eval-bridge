import type {
  DepartmentReflectionDoc,
  EvalDomain,
  ParsedSurveyDataset,
  RespondentGroup,
  SchoolProfile,
} from '../../types/evalBridge';
import { buildSimpleHwpxBytes } from '../hwpx/evalReportHwpxBuilder';
import { extractHwpxToMarkdown } from '../parsers/hwpxTextExtractor';
import { redactPiiText } from '../parsers/piiRedactor';
import { parseSurveyCsvText } from '../parsers/surveyCsvMapper';

// Seeded PRNG so demo data is 100% reproducible across sessions and tests
function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function sampleLikert(rng: () => number, targetMean: number): number {
  // Produce integer 1..5 centered tightly around targetMean
  const u1 = Math.max(1e-6, rng());
  const u2 = rng();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  const val = Math.round(targetMean + z * 0.72);
  return Math.min(5, Math.max(1, val));
}

const LIKERT_TEXT_VARIANTS: Record<number, string[]> = {
  5: ['매우 그렇다(5)', '매우 만족(5점)', '5'],
  4: ['그렇다(4)', '만족(4점)', '4'],
  3: ['보통이다(3)', '보통(3점)', '3'],
  2: ['그렇지 않다(2)', '불만족(2점)', '2'],
  1: ['전혀 그렇지 않다(1)', '매우 불만족(1점)', '1'],
};

function formatScore(rng: () => number, score: number, groupIdx: number): string {
  const variants = LIKERT_TEXT_VARIANTS[score];
  return variants[(groupIdx + Math.floor(rng() * variants.length)) % variants.length];
}

const STUDENT_OPEN_POOL = [
  '10월 마지막 주에 국어·영어·사회·과학 수행평가가 한꺼번에 몰려서 밤새 준비하느라 너무 힘들었습니다. 수행평가 일정을 분산해 주세요.',
  '수행평가 기간이 시험 직전에 집중되어 체감 부담이 큽니다. 과목별로 일정을 미리 조율해 주셨으면 좋겠습니다.',
  '본관 2층 남자 화장실 냄새가 심하고 비누가 자주 비어 있습니다. 화장실 청결 관리가 꼭 개선되었으면 합니다.',
  '3학년 2반 김철수 담임선생님이 수업 때 질문하면 친절하게 설명해 주셔서 좋았습니다. 다만 수행평가 채점 기준을 더 미리 알려주시면 좋겠어요.',
  '동아리 활동과 진로 체험학습이 유익했고 내년에는 실험·코딩 체험을 더 늘려 주세요.',
  '급식 메뉴가 다양하고 맛있어서 만족합니다. 가끔 샐러드바가 있으면 좋겠어요.',
  '학생자치회 건의함 의견이 실제로 어떻게 반영되는지 결과를 공유해 주면 참여 의욕이 더 생길 것 같습니다.',
  '체육대회와 학교 축제가 정말 재미있었고 친구들과 더 친해질 수 있었습니다.',
  '수행평가 마감일이 겹치지 않도록 학교 홈페이지나 교실에 월간 평가 달력을 붙여 주세요.',
  '점심시간 도서관 개방과 독서 프로그램이 마음에 듭니다.',
  '교실 에어컨 필터 청소와 환기가 조금 더 자주 이루어지면 좋겠습니다.',
  '친구들과 갈등이 생겼을 때 상담실 예약이 편해서 도움이 되었습니다.',
];

const PARENT_OPEN_POOL = [
  '3학년 2반 김철수 담임선생님(010-1234-5678)이 아이 생활지도를 세심하게 챙겨주셔서 감사합니다. 다만 가정통신문이 행사 2일 전에 와서 맞벌이 가정은 준비가 촉박합니다.',
  '학교 알림장 앱과 문자, 종이 가정통신문이 혼재되어 중요한 체험학습 신청 기한을 놓칠 뻔했습니다. 최소 일주일 전 단일 채널 안내를 부탁드립니다.',
  '아이가 10~11월 수행평가 일정이 너무 몰려 스트레스를 많이 받았습니다. 교과 간 수행평가 일정 분산이 필요합니다.',
  '방과후·돌봄 강좌 중 소프트웨어·독서논술 등 인기 강좌 정원이 부족해 추첨 탈락이 많습니다. 분반 개설을 건의합니다.',
  '등하교 시간 정문 앞 안전 지도와 학교폭력 예방 교육이 체계적으로 운영되어 안심이 됩니다.',
  '화장실 위생 상태가 좋지 않아 아이가 학교에서 화장실 가기를 꺼린다고 합니다. 노후 시설 점검과 청결 관리를 요청드립니다.',
  '학부모 공개수업과 상담 주간이 유익했습니다. 맞벌이 학부모를 위해 저녁 시간대 온라인 상담 옵션도 있으면 좋겠습니다.',
  '급식 식단이 균형 잡혀 있고 위생적으로 운영되어 만족합니다.',
  '진로 체험학습 안내 시 준비물과 귀가 시간을 미리 상세히 안내해 주시면 감사하겠습니다.',
  '아이(2학년 4반 11번 최유진 학생, parent@school-demo.kr) 방과후 프로그램 만족도가 높습니다.',
];

const TEACHER_OPEN_POOL = [
  '교과별 교육과정 재구성과 과정중심 수행평가가 계획대로 충실히 이행되었으나, 학기말 평가 시기 집중 해소를 위한 교과 간 사전 조율 시스템이 필요합니다.',
  '가정통신문 및 각종 설문 발송 업무가 학기말에 과중되어 안내 시점이 늦어지는 경우가 있었습니다. 월간 통합 가정 안내 체계 정비가 필요합니다.',
  '체험학습 및 동아리 활동 운영 시 안전 인력 지원과 행정 절차 간소화가 뒷받침되면 교육 효과가 더 높아질 것입니다.',
  '교직원 간 수업 나눔과 전문적 학습공동체 분위기가 매우 긍정적입니다.',
  '노후 화장실 환기 및 청소 용역 시간대 조정에 대한 행정실·학생회 협업이 필요합니다.',
  '기초학력 보충 지도 학생을 위한 맞춤형 방과후 연계 지원이 확대되길 바랍니다.',
];

function escapeCsvCell(val: string): string {
  if (/[",\n]/.test(val)) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

export const DEMO_SCHOOL_PROFILE: SchoolProfile = {
  schoolName: '한빛중학교',
  academicYear: 2026,
  nextAcademicYear: 2027,
  schoolLevel: '중학교',
  visionOrGoal: '학생의 삶과 배움이 연결되는 신뢰 기반 교육과정 실현',
  deepAnalysis: false,
};

export const DEMO_PREVIOUS_YEAR_BASELINE: Partial<Record<EvalDomain, number>> = {
  '수업·평가': 3.95,
  '생활지도·인성': 4.18,
  '체험학습·행사': 4.12,
  '방과후·돌봄': 3.88,
  '급식·시설·안전': 4.02,
  '가정소통·행정': 4.05,
};

export const DEMO_STAFF_ROSTER = ['김철수', '이영희', '박민수'];

export interface DemoBundle {
  schoolProfile: SchoolProfile;
  previousYearBaseline: Partial<Record<EvalDomain, number>>;
  staffNames: string[];
  datasets: Record<RespondentGroup, ParsedSurveyDataset>;
  departmentDocs: DepartmentReflectionDoc[];
}

/**
 * Generates a realistic 3-party dataset (Student 200, Parent 150, Teacher 40 = 390 respondents;
 * 15 Likert items + ~300 open-ended responses with intentional PII & Blind Spots)
 * and 5 genuine HWPX department reflection documents parsed via our HWPX extractor.
 */
export async function generateDemoEvalBundle(): Promise<DemoBundle> {
  const rng = createRng(20261217);

  // 15 common questions across 6 evaluation domains
  const questions: Array<{
    header: string;
    studentMean: number;
    parentMean: number;
    teacherMean: number;
  }> = [
    // 수업·평가 (Intentional Blind Spot: Teacher ~4.55 vs Student ~3.20, Parent ~3.65)
    { header: '[수업·평가] 학생 참여형 수업이 흥미롭게 운영되었다', studentMean: 3.7, parentMean: 3.9, teacherMean: 4.5 },
    { header: '[수업·평가] 수행평가 일정과 과제가 적절히 분산되어 부담이 적었다', studentMean: 2.85, parentMean: 3.35, teacherMean: 4.55 },
    { header: '[수업·평가] 평가 기준과 피드백이 명확하고 공정하게 안내되었다', studentMean: 3.15, parentMean: 3.7, teacherMean: 4.6 },
    // 생활지도·인성 (Strong area across all 3 parties)
    { header: '[생활지도·인성] 학교폭력 예방 및 상호 존중 문화가 잘 형성되어 있다', studentMean: 4.25, parentMean: 4.3, teacherMean: 4.45 },
    { header: '[생활지도·인성] 교우관계 상담 및 정서 지원이 필요할 때 도움이 된다', studentMean: 4.15, parentMean: 4.2, teacherMean: 4.4 },
    { header: '[생활지도·인성] 학생자치회 및 민주시민 활동이 활발하다', studentMean: 3.95, parentMean: 4.1, teacherMean: 4.3 },
    // 체험학습·행사 (Positive area)
    { header: '[체험학습·행사] 현장체험학습 및 진로 체험 프로그램이 유익했다', studentMean: 4.3, parentMean: 4.15, teacherMean: 4.45 },
    { header: '[체험학습·행사] 동아리·축제·체육대회 등 학교 행사가 즐거웠다', studentMean: 4.45, parentMean: 4.2, teacherMean: 4.4 },
    // 방과후·돌봄 (Moderate gap)
    { header: '[방과후·돌봄] 방과후 및 특기적성 강좌가 학생 수요를 충족한다', studentMean: 3.65, parentMean: 3.55, teacherMean: 4.15 },
    { header: '[방과후·돌봄] 기초학력 보충 및 자기주도학습 지원이 효과적이다', studentMean: 3.8, parentMean: 3.75, teacherMean: 4.2 },
    // 급식·시설·안전 (Intentional Blind Spot on Toilet/Facility: Teacher ~4.45 vs Student ~3.35)
    { header: '[급식·시설·안전] 학교 급식의 영양 균형과 맛에 만족한다', studentMean: 4.1, parentMean: 4.2, teacherMean: 4.45 },
    { header: '[급식·시설·안전] 교실·화장실 등 학교 시설이 청결하고 쾌적하다', studentMean: 2.95, parentMean: 3.25, teacherMean: 4.35 },
    { header: '[급식·시설·안전] 등하교 안전 및 학교 내 안전 관리가 철저하다', studentMean: 3.9, parentMean: 4.05, teacherMean: 4.55 },
    // 가정소통·행정 (Intentional Blind Spot Teacher ~4.55 vs Parent ~3.45)
    { header: '[가정소통·행정] 가정통신문·알림장 안내가 충분한 여유를 두고 제공된다', studentMean: 3.7, parentMean: 3.25, teacherMean: 4.55 },
    { header: '[가정소통·행정] 학부모 상담 및 학교와의 소통 창구가 원활하다', studentMean: 3.85, parentMean: 3.65, teacherMean: 4.5 },
  ];

  const buildCsv = (group: RespondentGroup, count: number, groupIdx: number): string => {
    const openPool =
      group === 'STUDENT'
        ? STUDENT_OPEN_POOL
        : group === 'PARENT'
          ? PARENT_OPEN_POOL
          : TEACHER_OPEN_POOL;
    const openRate = group === 'STUDENT' ? 0.78 : group === 'PARENT' ? 0.76 : 0.75; // ~300 total open-ended

    const segmentHeader = group === 'TEACHER' ? '구분' : '학년';
    const segmentPool =
      group === 'TEACHER'
        ? ['담임교사', '교과전담', '부장교사']
        : ['1학년', '2학년', '3학년'];

    const headers = [
      '타임스탬프',
      segmentHeader,
      ...questions.map((q) => q.header),
      '학교 교육과정 운영에 대한 자유 의견 및 개선 건의사항',
    ];

    const lines = [headers.map(escapeCsvCell).join(',')];

    for (let i = 0; i < count; i++) {
      const ts = `2026-11-${String(15 + (i % 10)).padStart(2, '0')} 14:${String(i % 60).padStart(2, '0')}`;
      const segVal = segmentPool[i % segmentPool.length];
      // Intentional realistic grade difference: 3rd graders feel stronger assessment pressure
      const gradeAdjustment = segVal === '3학년' ? -0.35 : segVal === '1학년' ? 0.2 : 0;
      const cells = [ts, segVal];
      for (const q of questions) {
        const baseMean =
          group === 'STUDENT'
            ? q.studentMean
            : group === 'PARENT'
              ? q.parentMean
              : q.teacherMean;
        const mean =
          q.header.includes('수행평가') && group !== 'TEACHER'
            ? Math.max(1.5, Math.min(4.8, baseMean + gradeAdjustment))
            : baseMean;
        const score = sampleLikert(rng, mean);
        cells.push(formatScore(rng, score, groupIdx));
      }

      if (rng() < openRate || i < 4) {
        const openText = openPool[i % openPool.length];
        cells.push(openText);
      } else {
        cells.push('');
      }
      lines.push(cells.map(escapeCsvCell).join(','));
    }

    return lines.join('\n');
  };

  const studentCsv = buildCsv('STUDENT', 200, 0);
  const parentCsv = buildCsv('PARENT', 150, 1);
  const teacherCsv = buildCsv('TEACHER', 40, 2);

  const datasets: Record<RespondentGroup, ParsedSurveyDataset> = {
    STUDENT: parseSurveyCsvText(studentCsv, 'STUDENT', '2026_학생_교육과정평가설문(200명).csv', 'UTF-8'),
    PARENT: parseSurveyCsvText(parentCsv, 'PARENT', '2026_학부모_교육과정평가설문(150명).csv', 'UTF-8'),
    TEACHER: parseSurveyCsvText(teacherCsv, 'TEACHER', '2026_교직원_교육과정평가설문(40명).csv', 'UTF-8'),
  };

  // Build 5 genuine .hwpx department reflection files and extract them via hwpxTextExtractor
  const deptSpecs = [
    {
      fileName: '교무기획부_2026_연간반성.hwpx',
      departmentName: '교무기획부',
      title: '2026학년도 교무기획부 교육과정 운영 자체평가 및 반성',
      paragraphs: [
        '1. 성과: 학사일정 190일 안정적 운영 및 지필·수행평가 공정성 확보.',
        '2. 반성 및 문제점: 2학기 중간고사 직후 10월 4주~11월 1주에 주요 교과 수행평가가 동시 집중되는 현상이 발생함. 교과별 개별 공지 방식으로 인해 학년 단위 통합 일정 조율이 미흡하였음.',
        '3. 차년도 제언: 학기 초 구글/학교 통합 수행평가 캘린더를 도입하여 주당 2과목 상한제를 적용하고, 가정통신문 발송 시점 기준(최소 7일 전)을 교무 매뉴얼에 명문화할 필요가 있음.',
      ],
      table: {
        headers: ['세부 사업', '추진 실적', '보완 필요 사항'],
        rows: [
          ['수행평가 운영 관리', '전 교과 평가계획서 공개 완료', '학기말 특정 주간 평가 몰림 현상 해소 필요'],
          ['가정통신문·알림장 발송', '연간 84건 발송', '행사 임박 발송(2~3일 전) 사례 14건 개선 필요'],
        ],
      },
    },
    {
      fileName: '교육과정연구부_2026_연간반성.hwpx',
      departmentName: '교육과정연구부',
      title: '2026학년도 교육과정연구부 연간 평가 반성자료',
      paragraphs: [
        '1. 성과: 전문적 학습공동체 6팀 운영 및 공개수업 2회 성료.',
        '2. 반성: 교사 관점에서는 수업·평가 혁신 성과가 높게 평가되었으나, 학생·학부모에게 과정중심 평가 루브릭과 피드백 취지가 충분히 사전 공유되지 못한 한계가 있음.',
        '3. 차년도 제언: 학기 초 학부모 총회 및 온라인 영상으로 교과별 수행평가 기준과 학습 지원 방안을 알기 쉽게 안내.',
      ],
    },
    {
      fileName: '생활인성안전부_2026_연간반성.hwpx',
      departmentName: '생활인성안전부',
      title: '2026학년도 생활인성안전부 자체평가 반성',
      paragraphs: [
        '1. 성과: 또래상담 및 등교맞이 캠페인으로 학교폭력 심의 건수 전년 대비 35% 감소.',
        '2. 반성: 학생자치회 건의함으로 접수된 화장실 청결 및 교실 환기 건의에 대해 처리 결과 피드백 게시가 지연되어 학생 체감 효능감이 낮았음.',
      ],
    },
    {
      fileName: '창의적체험활동부_2026_연간반성.hwpx',
      departmentName: '창의적체험활동부',
      title: '2026학년도 창의적체험활동·방과후 운영 반성',
      paragraphs: [
        '1. 성과: 학년별 맞춤형 진로체험 및 학교 축제 만족도 최상위 기록.',
        '2. 반성: 방과후 SW·코딩 및 독서논술 인기 강좌의 수용 정원이 제한되어 학부모 추첨 탈락 민원이 발생함. 차년도 외부 강사 인력풀 사전 확보 필요.',
      ],
    },
    {
      fileName: '행정실_보건급식부_2026_시설반성.hwpx',
      departmentName: '행정실·보건급식부',
      title: '2026학년도 시설·안전·급식 관리 연간 반성',
      paragraphs: [
        '1. 성과: 급식 위생 점검 A등급 유지 및 학생 선호 식단 반영 확대.',
        '2. 반성: 본관 2층 화장실 배기팬 노후화로 점심시간 이후 악취 민원이 반복되었으며, 청소 용역 순회 시간(오후 1회)이 학생 이용 집중 시간과 맞지 않아 비누·휴지 보충 공백이 발생함.',
        '3. 차년도 제언: 본관 화장실 환기 설비 교체 예산(300만 원) 우선 반영 및 점심시간 직후 중간 점검 루틴 신설.',
      ],
    },
  ];

  const departmentDocs: DepartmentReflectionDoc[] = [];
  for (let i = 0; i < deptSpecs.length; i++) {
    const spec = deptSpecs[i];
    const hwpxBytes = await buildSimpleHwpxBytes({
      title: spec.title,
      paragraphs: spec.paragraphs,
      table: spec.table,
    });
    const extracted = await extractHwpxToMarkdown(hwpxBytes);
    const pii = redactPiiText(extracted.markdown, { staffNames: DEMO_STAFF_ROSTER });
    departmentDocs.push({
      id: `demo-dept-${i + 1}`,
      fileName: spec.fileName,
      departmentName: spec.departmentName,
      fileType: 'hwpx',
      rawText: extracted.markdown,
      redactedText: pii.redactedText,
      maskedCount: pii.maskedCount,
      tableCount: extracted.tableCount,
      paragraphCount: extracted.paragraphCount,
    });
  }

  return {
    schoolProfile: DEMO_SCHOOL_PROFILE,
    previousYearBaseline: DEMO_PREVIOUS_YEAR_BASELINE,
    staffNames: DEMO_STAFF_ROSTER,
    datasets,
    departmentDocs,
  };
}
