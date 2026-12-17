export type RespondentGroup = 'STUDENT' | 'PARENT' | 'TEACHER';

export const RESPONDENT_GROUP_LABELS: Record<RespondentGroup, string> = {
  STUDENT: '학생',
  PARENT: '학부모',
  TEACHER: '교직원',
};

export type SchoolLevel = '초등학교' | '중학교' | '고등학교' | '특수학교';

export const DEFAULT_EVAL_DOMAINS = [
  '수업·평가',
  '생활지도·인성',
  '체험학습·행사',
  '방과후·돌봄',
  '급식·시설·안전',
  '가정소통·행정',
  '기타',
] as const;

export const EVAL_DOMAINS: readonly string[] = DEFAULT_EVAL_DOMAINS;

export const SCHOOL_LEVEL_DOMAIN_PRESETS: Record<SchoolLevel, string[]> = {
  초등학교: [
    '수업·평가',
    '생활지도·인성',
    '늘봄·방과후',
    '체험학습·행사',
    '급식·시설·안전',
    '가정소통·행정',
    '기타',
  ],
  중학교: [
    '수업·평가',
    '자유학기·진로',
    '생활지도·인성',
    '체험학습·행사',
    '방과후·돌봄',
    '급식·시설·안전',
    '가정소통·행정',
    '기타',
  ],
  고등학교: [
    '교과·고교학점제',
    '진로·진학지도',
    '생활·학생자치',
    '창체·동아리',
    '급식·시설·안전',
    '가정소통·행정',
    '기타',
  ],
  특수학교: [
    '개별화교육(IEP)',
    '통합·진로직업',
    '생활지도·정서지원',
    '통학·시설·안전',
    '급식·보건',
    '보호자소통·행정',
    '기타',
  ],
};

export function normalizeDomainList(domains?: string[]): string[] {
  const base = domains && domains.length > 0 ? domains : [...DEFAULT_EVAL_DOMAINS];
  const unique: string[] = [];
  for (const raw of base) {
    const trimmed = raw.trim();
    if (trimmed && !unique.includes(trimmed)) {
      unique.push(trimmed);
    }
  }
  if (!unique.includes('기타')) {
    unique.push('기타');
  }
  return unique;
}

export type EvalDomain = string;

export type SentimentType = 'POSITIVE' | 'SUGGESTION' | 'CONCERN' | 'NEUTRAL';

export const SENTIMENT_LABELS: Record<SentimentType, string> = {
  POSITIVE: '긍정',
  SUGGESTION: '건의',
  CONCERN: '불만·우려',
  NEUTRAL: '중립',
};

export type SurveyColumnKind = 'LIKERT' | 'OPEN_ENDED' | 'METADATA' | 'EXCLUDED';

export interface SurveyColumnMapping {
  columnName: string;
  kind: SurveyColumnKind;
  domain: EvalDomain;
  sampleValues: string[];
  validLikertCount: number;
  nonEmptyCount: number;
  reverseScored?: boolean;
  scaleMax?: 4 | 5;
}

export interface SurveyRow {
  rowIndex: number;
  group: RespondentGroup;
  likertScores: Record<string, number>; // columnName -> 1..5 (4-pt converted to 1..5 if scaleMax === 4)
  openEndedTexts: Record<string, string>; // columnName -> raw text
}

export interface ParsedSurveyDataset {
  group: RespondentGroup;
  fileName: string;
  encoding: 'UTF-8' | 'EUC-KR' | 'XLSX';
  rowCount: number;
  columns: SurveyColumnMapping[];
  rows: SurveyRow[];
  rawRows?: Array<Record<string, string>>;
}

export interface OpenEndedItem {
  id: string;
  group: RespondentGroup;
  columnName: string;
  rawText: string;
  redactedText: string;
  maskedCount: number;
}

export type PiiCategory =
  | 'PHONE'
  | 'EMAIL'
  | 'ID_NUMBER'
  | 'CLASS_INFO'
  | 'STAFF_NAME'
  | 'NAME_PATTERN'
  | 'CUSTOM_BLOCK';

export interface PiiMatchDetail {
  category: PiiCategory;
  original: string;
  replacement: string;
}

export interface PiiRedactionResult {
  redactedText: string;
  matches: PiiMatchDetail[];
  maskedCount: number;
}

export interface PiiAuditSummary {
  totalResponsesChecked: number;
  responsesWithPii: number;
  totalMaskedTokens: number;
  byCategory: Record<PiiCategory, number>;
  samples: Array<{
    id: string;
    group: RespondentGroup;
    before: string;
    after: string;
    categories: PiiCategory[];
  }>;
}

export interface GroupMetric {
  count: number;
  mean: number;
  stdDev: number;
  positiveRate: number; // % of >= 4
  negativeRate: number; // % of <= 2
  distribution: [number, number, number, number, number]; // counts for 1,2,3,4,5
}

export interface QuestionLikertStats {
  columnName: string;
  domain: EvalDomain;
  group: RespondentGroup;
  metric: GroupMetric;
  reverseScored?: boolean;
  scaleMax?: 4 | 5;
}

export interface DomainLikertStats {
  domain: EvalDomain;
  student: GroupMetric | null;
  parent: GroupMetric | null;
  teacher: GroupMetric | null;
  overallMean: number; // Equal-weight mean across participating groups
  overallPositiveRate: number; // Equal-weight positive rate across participating groups
  overallPositiveRatePooled: number; // Respondent-pooled positive rate (auxiliary reference)
  gapTeacherParent: number | null; // teacher - parent
  gapTeacherStudent: number | null; // teacher - student
  gapMax: number; // max positive gap (teacher higher than student/parent)
  gapMin: number; // min gap (negative when teacher lower than student/parent)
  absMaxGap: number; // max absolute difference across available groups
  isBlindSpot: boolean; // gapTeacherParent >= 0.5 || gapTeacherStudent >= 0.5
  isTeacherBurnoutGap: boolean; // gapTeacherParent <= -0.5 || gapTeacherStudent <= -0.5
  previousYearMean?: number;
  yoyDelta?: number; // overallMean - previousYearMean
}

export interface QuantSummary {
  respondentCounts: Record<RespondentGroup, number>;
  totalRespondents: number;
  domainScores: DomainLikertStats[];
  questionScores: QuestionLikertStats[];
  blindSpotDomains: DomainLikertStats[];
  teacherBurnoutDomains: DomainLikertStats[];
  decliningTop3: DomainLikertStats[];
}

export interface OpenEndedClassification {
  id: string;
  group: RespondentGroup;
  topic: EvalDomain;
  sentiment: SentimentType;
  subKeyword: string;
  isRepresentativeQuote: boolean;
  redactedText: string;
  manuallyEdited?: boolean;
}

export interface TopicCluster {
  topic: EvalDomain;
  totalMentions: number;
  byGroupCounts: Record<RespondentGroup, number>;
  sentimentCounts: Record<SentimentType, number>;
  sentimentRatio: Record<SentimentType, number>; // 0..100 percentages
  topKeywords: Array<{ keyword: string; count: number }>;
  sampleQuotes: Array<{
    id: string;
    group: RespondentGroup;
    sentiment: SentimentType;
    text: string;
    subKeyword: string;
  }>;
}

export interface DepartmentReflectionDoc {
  id: string;
  fileName: string;
  departmentName: string;
  fileType: 'hwpx' | 'pdf' | 'txt' | 'md';
  rawText: string;
  redactedText: string;
  maskedCount: number;
  tableCount: number;
  paragraphCount: number;
  pdfBase64?: string;
  pdfMode?: 'TEXT_EXTRACTED' | 'SCANNED_MULTIMODAL';
  allowMultimodalUpload?: boolean;
  pageCount?: number;
}

export interface BlindSpotInsight {
  domain: EvalDomain;
  title: string;
  gapDescription: string;
  quantEvidence: string;
  studentParentVoice: string[];
  departmentContext: string;
  rootCause: string;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
}

export interface SwotAnalysis {
  strengths: string[];
  weaknesses: string[];
  opportunities: string[];
  threats: string[];
}

export interface NextYearActionItem {
  id: string;
  priority: 'P1' | 'P2' | 'P3';
  domain: EvalDomain;
  currentIssue: string;
  nextYearGoal: string;
  actionItems: string[];
  ownerDepartment: string;
  budgetHint: string;
  timeline: string;
  successMetric: string;
}

export interface WorkshopDiscussionPrompt {
  id: string;
  agendaTitle: string;
  relatedDomain: EvalDomain;
  backgroundStat: string;
  guidingQuestions: string[];
}

export type HwpxReportFormat = 'MODERN' | 'OFFICIAL';

export interface SchoolProfile {
  schoolName: string;
  academicYear: number;
  nextAcademicYear: number;
  schoolLevel: SchoolLevel;
  visionOrGoal: string;
  deepAnalysis: boolean;
  customDomains?: string[];
  modelId?: string;
}

export interface CurriculumEvalReport {
  id: string;
  createdAt: string;
  updatedAt?: string;
  sourceMode: 'GEMINI_LIVE' | 'LOCAL_DEMO';
  schoolProfile: SchoolProfile;
  activeDomains?: string[];
  quantSummary: QuantSummary;
  openEndedClassifications: OpenEndedClassification[];
  topicClusters: TopicCluster[];
  executiveSummary: string;
  blindSpots: BlindSpotInsight[];
  swotAnalysis: SwotAnalysis;
  nextYearActionPlan: NextYearActionItem[];
  workshopDiscussionPrompts: WorkshopDiscussionPrompt[];
  departmentDocNames: string[];
  codeExecutionNotes?: string;
  note?: string;
}

export interface ReportSummaryMeta {
  id: string;
  createdAt: string;
  updatedAt: string;
  schoolName: string;
  academicYear: number;
  nextAcademicYear: number;
  sourceMode: 'GEMINI_LIVE' | 'LOCAL_DEMO';
  totalRespondents: number;
  openEndedCount: number;
  blindSpotCount: number;
  note?: string;
}

export type PipelineStage =
  | 'IDLE'
  | 'STAGE_1_CLUSTERING'
  | 'STAGE_2_TRIANGULATION'
  | 'STAGE_3_ACTION_PLAN'
  | 'COMPLETED'
  | 'ERROR';

export interface PipelineProgress {
  stage: PipelineStage;
  message: string;
  completedBatches: number;
  totalBatches: number;
  processedResponses: number;
  totalResponses: number;
  fallbackSequential: boolean;
  error?: string;
}
