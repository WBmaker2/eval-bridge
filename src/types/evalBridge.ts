export type RespondentGroup = 'STUDENT' | 'PARENT' | 'TEACHER';

export const RESPONDENT_GROUP_LABELS: Record<RespondentGroup, string> = {
  STUDENT: '학생',
  PARENT: '학부모',
  TEACHER: '교직원',
};

export const EVAL_DOMAINS = [
  '수업·평가',
  '생활지도·인성',
  '체험학습·행사',
  '방과후·돌봄',
  '급식·시설·안전',
  '가정소통·행정',
  '기타',
] as const;

export type EvalDomain = (typeof EVAL_DOMAINS)[number];

export type SentimentType = 'POSITIVE' | 'SUGGESTION' | 'CONCERN' | 'NEUTRAL';

export const SENTIMENT_LABELS: Record<SentimentType, string> = {
  POSITIVE: '긍정',
  SUGGESTION: '건의',
  CONCERN: '불만·우려',
  NEUTRAL: '중립',
};

export interface SurveyColumnMapping {
  columnName: string;
  kind: 'LIKERT' | 'OPEN_ENDED' | 'METADATA';
  domain: EvalDomain;
  sampleValues: string[];
  validLikertCount: number;
  nonEmptyCount: number;
}

export interface SurveyRow {
  rowIndex: number;
  group: RespondentGroup;
  likertScores: Record<string, number>; // columnName -> 1..5
  openEndedTexts: Record<string, string>; // columnName -> raw text
}

export interface ParsedSurveyDataset {
  group: RespondentGroup;
  fileName: string;
  encoding: 'UTF-8' | 'EUC-KR';
  rowCount: number;
  columns: SurveyColumnMapping[];
  rows: SurveyRow[];
}

export interface OpenEndedItem {
  id: string;
  group: RespondentGroup;
  columnName: string;
  rawText: string;
  redactedText: string;
  maskedCount: number;
}

export type PiiCategory = 'PHONE' | 'EMAIL' | 'ID_NUMBER' | 'CLASS_INFO' | 'STAFF_NAME' | 'NAME_PATTERN';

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
  positiveRate: number; // % of 4~5
  negativeRate: number; // % of 1~2
  distribution: [number, number, number, number, number]; // counts for 1,2,3,4,5
}

export interface QuestionLikertStats {
  columnName: string;
  domain: EvalDomain;
  group: RespondentGroup;
  metric: GroupMetric;
}

export interface DomainLikertStats {
  domain: EvalDomain;
  student: GroupMetric | null;
  parent: GroupMetric | null;
  teacher: GroupMetric | null;
  overallMean: number;
  overallPositiveRate: number;
  gapTeacherParent: number | null; // teacher - parent
  gapTeacherStudent: number | null; // teacher - student
  gapMax: number; // max positive gap (teacher higher than student/parent)
  absMaxGap: number; // max absolute difference across available groups
  isBlindSpot: boolean; // gapTeacherParent >= 0.5 || gapTeacherStudent >= 0.5
  previousYearMean?: number;
  yoyDelta?: number; // overallMean - previousYearMean
}

export interface QuantSummary {
  respondentCounts: Record<RespondentGroup, number>;
  totalRespondents: number;
  domainScores: DomainLikertStats[];
  questionScores: QuestionLikertStats[];
  blindSpotDomains: DomainLikertStats[];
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

export interface SchoolProfile {
  schoolName: string;
  academicYear: number;
  nextAcademicYear: number;
  schoolLevel: '초등학교' | '중학교' | '고등학교' | '특수학교';
  visionOrGoal: string;
  deepAnalysis: boolean;
}

export interface CurriculumEvalReport {
  id: string;
  createdAt: string;
  sourceMode: 'GEMINI_LIVE' | 'LOCAL_DEMO';
  schoolProfile: SchoolProfile;
  quantSummary: QuantSummary;
  openEndedClassifications: OpenEndedClassification[];
  topicClusters: TopicCluster[];
  executiveSummary: string;
  blindSpots: BlindSpotInsight[];
  swotAnalysis: SwotAnalysis;
  nextYearActionPlan: NextYearActionItem[];
  workshopDiscussionPrompts: WorkshopDiscussionPrompt[];
  departmentDocNames: string[];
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
