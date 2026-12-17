import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  FileArchive,
  FileJson2,
  FileSpreadsheet,
  Flame,
  FolderClock,
  KeyRound,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  RESPONDENT_GROUP_LABELS,
  SCHOOL_LEVEL_DOMAIN_PRESETS,
  type DepartmentReflectionDoc,
  type EvalDomain,
  type ParsedSurveyDataset,
  type PiiAuditSummary,
  type PipelineProgress,
  type QuantSummary,
  type ReportSummaryMeta,
  type RespondentGroup,
  type SchoolLevel,
  type SchoolProfile,
  type SurveyColumnMapping,
} from '../types/evalBridge';
import { extractHwpxToMarkdown } from '../services/parsers/hwpxTextExtractor';
import { extractPdfTextClientSide } from '../services/parsers/pdfTextExtractor';
import { redactPiiText, type RedactOptions } from '../services/parsers/piiRedactor';
import { parseSurveyFile } from '../services/parsers/surveyCsvMapper';

interface DataImportStepProps {
  schoolProfile: SchoolProfile;
  onChangeSchoolProfile: (next: SchoolProfile) => void;
  activeDomains: string[];
  onChangeActiveDomains: (next: string[]) => void;
  datasets: Partial<Record<RespondentGroup, ParsedSurveyDataset | null>>;
  onUploadDataset: (group: RespondentGroup, ds: ParsedSurveyDataset | null) => void;
  onUpdateColumnMapping: (
    group: RespondentGroup,
    columnName: string,
    patch: Partial<Pick<SurveyColumnMapping, 'kind' | 'domain' | 'reverseScored' | 'scaleMax'>>,
  ) => void;
  departmentDocs: DepartmentReflectionDoc[];
  onAddDepartmentDoc: (doc: DepartmentReflectionDoc) => void;
  onRemoveDepartmentDoc: (id: string) => void;
  onTogglePdfMultimodal: (id: string, allow: boolean) => void;
  previousYearBaseline: Partial<Record<EvalDomain, number>>;
  onChangeBaseline: (domain: EvalDomain, value: number | undefined) => void;
  staffRosterText: string;
  onChangeStaffRosterText: (text: string) => void;
  customBlocklistText: string;
  onChangeCustomBlocklistText: (text: string) => void;
  allowlistText: string;
  onChangeAllowlistText: (text: string) => void;
  redactOptions: RedactOptions;
  quantSummary: QuantSummary;
  openEndedCount: number;
  piiAuditSummary: PiiAuditSummary;
  apiKey: string;
  modelId: string;
  onOpenApiKeyDialog: () => void;
  onLoadDemoData: () => Promise<void>;
  loadingDemo: boolean;
  progress: PipelineProgress;
  isRunning: boolean;
  onRunLiveAnalysis: (resetCheckpoint: boolean) => Promise<void>;
  onRunDemoPreview: () => Promise<void>;
  onCancelAnalysis: () => void;
  savedReports: ReportSummaryMeta[];
  onOpenSavedReport: (id: string) => Promise<void>;
  onDeleteSavedReport: (id: string) => Promise<void>;
  onImportProjectJson: (jsonText: string) => Promise<void>;
}

const GROUP_STYLES: Record<
  RespondentGroup,
  { badge: string; border: string; accent: string; desc: string }
> = {
  STUDENT: {
    badge: 'bg-blue-50 text-blue-700 border-blue-200',
    border: 'hover:border-blue-400',
    accent: 'text-blue-700',
    desc: '구글폼·유레카 학생 설문 (.csv / .xlsx)',
  },
  PARENT: {
    badge: 'bg-teal-50 text-teal-700 border-teal-200',
    border: 'hover:border-teal-400',
    accent: 'text-teal-700',
    desc: '학부모 교육과정 만족도 (.csv / .xlsx)',
  },
  TEACHER: {
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
    border: 'hover:border-amber-400',
    accent: 'text-amber-700',
    desc: '교직원 자체평가 설문 (.csv / .xlsx)',
  },
};

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

const PII_PAGE_SIZE = 5;

export function DataImportStep({
  schoolProfile,
  onChangeSchoolProfile,
  activeDomains,
  onChangeActiveDomains,
  datasets,
  onUploadDataset,
  onUpdateColumnMapping,
  departmentDocs,
  onAddDepartmentDoc,
  onRemoveDepartmentDoc,
  onTogglePdfMultimodal,
  previousYearBaseline,
  onChangeBaseline,
  staffRosterText,
  onChangeStaffRosterText,
  customBlocklistText,
  onChangeCustomBlocklistText,
  allowlistText,
  onChangeAllowlistText,
  redactOptions,
  quantSummary,
  openEndedCount,
  piiAuditSummary,
  apiKey,
  modelId,
  onOpenApiKeyDialog,
  onLoadDemoData,
  loadingDemo,
  progress,
  isRunning,
  onRunLiveAnalysis,
  onRunDemoPreview,
  onCancelAnalysis,
  savedReports,
  onOpenSavedReport,
  onDeleteSavedReport,
  onImportProjectJson,
}: DataImportStepProps) {
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [piiConfirmed, setPiiConfirmed] = useState(false);
  const [showColumnMapper, setShowColumnMapper] = useState(false);
  const [showBaselineEditor, setShowBaselineEditor] = useState(false);
  const [showDomainEditor, setShowDomainEditor] = useState(false);
  const [newDomainInput, setNewDomainInput] = useState('');
  const [expandedDocId, setExpandedDocId] = useState<string | null>(null);
  const [dragTarget, setDragTarget] = useState<RespondentGroup | 'DEPT' | null>(null);
  const [piiPage, setPiiPage] = useState(0);
  const [piiFilterQuery, setPiiFilterQuery] = useState('');

  const handleSurveyFile = async (group: RespondentGroup, file: File | undefined) => {
    if (!file) return;
    setUploadError(null);
    try {
      const parsed = await parseSurveyFile(file, group, activeDomains);
      if (parsed.rowCount === 0) {
        throw new Error(`${file.name}에서 유효한 설문 응답 행을 찾지 못했습니다.`);
      }
      onUploadDataset(group, parsed);
      setPiiConfirmed(false);
      setPiiPage(0);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : '설문 파일을 읽는 중 오류가 발생했습니다.',
      );
    }
  };

  const handleDeptFiles = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    setUploadError(null);

    for (const file of Array.from(files)) {
      const lower = file.name.toLowerCase();
      const deptName =
        file.name.replace(/\.(hwpx|pdf|txt|md)$/i, '').split(/[_-\s]/)[0] || '부서 반성자료';

      try {
        if (lower.endsWith('.hwpx')) {
          const buffer = await file.arrayBuffer();
          const extracted = await extractHwpxToMarkdown(buffer);
          const pii = redactPiiText(extracted.markdown, redactOptions);
          onAddDepartmentDoc({
            id: `dept-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            fileName: file.name,
            departmentName: deptName,
            fileType: 'hwpx',
            rawText: extracted.markdown,
            redactedText: pii.redactedText,
            maskedCount: pii.maskedCount,
            tableCount: extracted.tableCount,
            paragraphCount: extracted.paragraphCount,
          });
        } else if (lower.endsWith('.pdf')) {
          const buffer = await file.arrayBuffer();
          const pdfRes = await extractPdfTextClientSide(buffer);

          if (!pdfRes.isLikelyScanned && pdfRes.text.length > 0) {
            const pii = redactPiiText(pdfRes.text, redactOptions);
            onAddDepartmentDoc({
              id: `dept-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              fileName: file.name,
              departmentName: deptName,
              fileType: 'pdf',
              rawText: pdfRes.text,
              redactedText: pii.redactedText,
              maskedCount: pii.maskedCount,
              tableCount: 0,
              paragraphCount: pdfRes.paragraphCount,
              pageCount: pdfRes.pageCount,
              pdfMode: 'TEXT_EXTRACTED',
              allowMultimodalUpload: false,
            });
          } else {
            // Scanned PDF fallback: keep disabled until user explicitly opts in
            const pdfBase64 = arrayBufferToBase64(buffer);
            onAddDepartmentDoc({
              id: `dept-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              fileName: file.name,
              departmentName: deptName,
              fileType: 'pdf',
              rawText: `[스캔 이미지 PDF (${pdfRes.pageCount}쪽) — 텍스트를 추출할 수 없어 자동 비식별화가 불가합니다. 실명이 없는 문서인 경우에만 멀티모달 전송을 체크하세요.]`,
              redactedText: `[스캔 PDF 미전송 보류: ${file.name}]`,
              maskedCount: 0,
              tableCount: 0,
              paragraphCount: pdfRes.pageCount,
              pageCount: pdfRes.pageCount,
              pdfBase64,
              pdfMode: 'SCANNED_MULTIMODAL',
              allowMultimodalUpload: false,
            });
          }
        } else if (lower.endsWith('.txt') || lower.endsWith('.md')) {
          const rawText = await file.text();
          const pii = redactPiiText(rawText, redactOptions);
          onAddDepartmentDoc({
            id: `dept-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            fileName: file.name,
            departmentName: deptName,
            fileType: lower.endsWith('.md') ? 'md' : 'txt',
            rawText,
            redactedText: pii.redactedText,
            maskedCount: pii.maskedCount,
            tableCount: 0,
            paragraphCount: rawText.split(/\n{2,}/).filter(Boolean).length,
          });
        } else {
          setUploadError(
            `지원하지 않는 파일 형식입니다: ${file.name} (.hwpx, .pdf, .txt, .md 지원)`,
          );
        }
      } catch (err) {
        setUploadError(
          err instanceof Error ? `${file.name}: ${err.message}` : `${file.name} 파싱 실패`,
        );
      }
    }
  };

  const handleImportJsonFile = async (file: File | undefined) => {
    if (!file) return;
    setUploadError(null);
    try {
      const text = await file.text();
      await onImportProjectJson(text);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : '프로젝트 JSON 파일을 불러오지 못했습니다.',
      );
    }
  };

  const handleAddDomain = () => {
    const trimmed = newDomainInput.trim();
    if (!trimmed || activeDomains.includes(trimmed)) return;
    const withoutEtc = activeDomains.filter((d) => d !== '기타');
    onChangeActiveDomains([...withoutEtc, trimmed, '기타']);
    setNewDomainInput('');
  };

  const handleRemoveDomain = (domain: string) => {
    if (domain === '기타' || activeDomains.length <= 2) return;
    onChangeActiveDomains(activeDomains.filter((d) => d !== domain));
  };

  const handleApplyLevelPreset = (level: SchoolLevel) => {
    onChangeActiveDomains([...SCHOOL_LEVEL_DOMAIN_PRESETS[level]]);
  };

  const filteredPiiSamples = piiAuditSummary.samples.filter((s) => {
    const q = piiFilterQuery.trim().toLowerCase();
    if (!q) return true;
    return s.before.toLowerCase().includes(q) || s.after.toLowerCase().includes(q) || s.id.toLowerCase().includes(q);
  });
  const totalPiiPages = Math.max(1, Math.ceil(filteredPiiSamples.length / PII_PAGE_SIZE));
  const safePiiPage = Math.min(piiPage, totalPiiPages - 1);
  const pagedPiiSamples = filteredPiiSamples.slice(
    safePiiPage * PII_PAGE_SIZE,
    (safePiiPage + 1) * PII_PAGE_SIZE,
  );

  const hasData = quantSummary.totalRespondents > 0;
  const burnoutDomains = quantSummary.teacherBurnoutDomains ?? [];

  return (
    <div className="space-y-6">
      {/* Intro Banner & Quick Demo Loader */}
      <section className="rounded-2xl bg-gradient-to-br from-[#1B365D] via-[#224270] to-[#173054] text-white p-6 shadow-md">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-sky-200">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Step 1 · 3주체 설문 통합 & Zero-PII 사전 검증</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
              학생·학부모·교직원 설문과 부서 반성자료를 한 번에 삼각검증하세요
            </h2>
            <p className="text-sm text-sky-100/90 leading-relaxed">
              유레카·구글폼·네이버폼 <code>.csv</code>·<code>.xlsx</code> 설문과 <code>.hwpx</code>·<code>.pdf</code> 부서 반성자료를 클라이언트에서 자동 비식별화하고, 학교급별 맞춤 영역으로 3주체 인식 괴리를 정확히 분석합니다.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onLoadDemoData}
              disabled={loadingDemo || isRunning}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-[#1B365D] text-sm font-bold hover:bg-sky-50 shadow-sm transition-colors disabled:opacity-60 cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span>{loadingDemo ? '모의 데이터 생성 중...' : '모의 데이터(390명+HWPX 5건) 불러오기'}</span>
            </button>
          </div>
        </div>
      </section>

      {uploadError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <XCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{uploadError}</span>
        </div>
      )}

      {/* Saved Archive & JSON Project Importer */}
      <section className="rounded-2xl bg-white border border-slate-200/90 p-4 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <FolderClock className="w-4 h-4 text-[#1B365D] shrink-0" />
          <div className="text-xs min-w-0">
            <span className="font-bold text-slate-900">저장된 평가 프로젝트 아카이브</span>
            <span className="text-slate-500 ml-2">
              {savedReports.length > 0
                ? `${savedReports.length}건 보관 중 (클릭해 바로 대시보드 열기)`
                : '팀원이 공유한 .evalbridge.json 파일을 불러와 공동 편집할 수 있습니다.'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {savedReports.slice(0, 3).map((meta) => (
            <div
              key={meta.id}
              className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 overflow-hidden text-xs"
            >
              <button
                type="button"
                onClick={() => void onOpenSavedReport(meta.id)}
                className="px-2.5 py-1.5 font-semibold text-[#1B365D] hover:bg-slate-100 cursor-pointer"
                title={`${meta.schoolName} ${meta.academicYear}학년도 (${meta.totalRespondents}명)`}
              >
                {meta.academicYear} {meta.schoolName} ({meta.totalRespondents}명)
              </button>
              <button
                type="button"
                aria-label={`${meta.schoolName} 저장 보고서 삭제`}
                onClick={() => void onDeleteSavedReport(meta.id)}
                className="px-1.5 py-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}

          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
            <FileJson2 className="w-3.5 h-3.5 text-[#1B365D]" />
            <span>프로젝트 JSON 불러오기</span>
            <input
              type="file"
              accept=".json,application/json"
              className="sr-only"
              onChange={(e) => {
                void handleImportJsonFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </section>

      {/* School Profile & Custom Evaluation Domains */}
      <section className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">1. 학교 기본 정보 · 평가 영역 프리셋 · 차년도 비전</h3>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setShowDomainEditor((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B365D] hover:underline cursor-pointer"
            >
              <span>평가 영역 커스터마이징 ({activeDomains.length}개)</span>
              {showDomainEditor ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setShowBaselineEditor((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B365D] hover:underline cursor-pointer"
            >
              <span>전년도 기준치 {showBaselineEditor ? '접기' : '입력(선택)'}</span>
              {showBaselineEditor ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div>
            <label htmlFor="school-name" className="block text-xs font-semibold text-slate-600 mb-1">
              학교명
            </label>
            <input
              id="school-name"
              type="text"
              value={schoolProfile.schoolName}
              onChange={(e) => onChangeSchoolProfile({ ...schoolProfile, schoolName: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B365D]/25 focus:border-[#1B365D]"
            />
          </div>
          <div>
            <label htmlFor="school-level" className="block text-xs font-semibold text-slate-600 mb-1">
              학교급 (프리셋 연동)
            </label>
            <select
              id="school-level"
              value={schoolProfile.schoolLevel}
              onChange={(e) => {
                const nextLevel = e.target.value as SchoolLevel;
                onChangeSchoolProfile({ ...schoolProfile, schoolLevel: nextLevel });
              }}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#1B365D]/25"
            >
              <option value="초등학교">초등학교</option>
              <option value="중학교">중학교</option>
              <option value="고등학교">고등학교</option>
              <option value="특수학교">특수학교</option>
            </select>
          </div>
          <div>
            <label htmlFor="academic-year" className="block text-xs font-semibold text-slate-600 mb-1">
              평가 대상 학년도
            </label>
            <input
              id="academic-year"
              type="number"
              min={2020}
              max={2035}
              value={schoolProfile.academicYear}
              onChange={(e) => {
                const yr = Number(e.target.value) || 2026;
                onChangeSchoolProfile({
                  ...schoolProfile,
                  academicYear: yr,
                  nextAcademicYear: yr + 1,
                });
              }}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1B365D]/25"
            />
          </div>
          <div>
            <label htmlFor="school-vision" className="block text-xs font-semibold text-slate-600 mb-1">
              중점 교육목표 / 비전
            </label>
            <input
              id="school-vision"
              type="text"
              value={schoolProfile.visionOrGoal}
              onChange={(e) => onChangeSchoolProfile({ ...schoolProfile, visionOrGoal: e.target.value })}
              placeholder="예: 학생 주도성과 공동체 신뢰 실현"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B365D]/25"
            />
          </div>
        </div>

        {/* Custom Evaluation Domain Editor */}
        {showDomainEditor && (
          <div className="pt-3 border-t border-slate-100 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-600">
                우리 학교 교육과정 구조에 맞게 평가 영역을 추가·삭제하거나 학교급 추천 프리셋을 적용하세요.
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                {(['초등학교', '중학교', '고등학교', '특수학교'] as SchoolLevel[]).map((lv) => (
                  <button
                    key={lv}
                    type="button"
                    onClick={() => handleApplyLevelPreset(lv)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                      schoolProfile.schoolLevel === lv
                        ? 'bg-[#1B365D] text-white border-[#1B365D]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {lv} 프리셋 적용
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {activeDomains.map((domain) => (
                <span
                  key={domain}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-800"
                >
                  <span>{domain}</span>
                  {domain !== '기타' && (
                    <button
                      type="button"
                      aria-label={`${domain} 영역 삭제`}
                      onClick={() => handleRemoveDomain(domain)}
                      className="text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </span>
              ))}
            </div>

            <div className="flex items-center gap-2 max-w-md">
              <input
                type="text"
                value={newDomainInput}
                onChange={(e) => setNewDomainInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddDomain();
                  }
                }}
                placeholder="새 평가 영역 이름 (예: 독서·인문교육, AI·디지털)"
                className="flex-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#1B365D]/25"
              />
              <button
                type="button"
                onClick={handleAddDomain}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#142947] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                추가
              </button>
            </div>
          </div>
        )}

        {showBaselineEditor && (
          <div className="pt-3 border-t border-slate-100">
            <p className="text-xs text-slate-500 mb-2.5">
              전년도({schoolProfile.academicYear - 1}학년도) 영역별 평균(5점 만점)을 입력하면 학교명 기준으로 자동 저장되며 전년 대비 증감(Δ)이 계산됩니다.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {activeDomains
                .filter((d) => d !== '기타')
                .map((domain) => (
                  <div key={domain} className="rounded-xl bg-slate-50 border border-slate-200/80 p-2.5">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1 truncate">
                      {domain}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="1"
                      max="5"
                      placeholder="예: 4.10"
                      value={previousYearBaseline[domain] ?? ''}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        onChangeBaseline(domain, Number.isFinite(v) ? v : undefined);
                      }}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs tabular-nums"
                    />
                  </div>
                ))}
            </div>
          </div>
        )}
      </section>

      {/* 3-Party Survey CSV / XLSX Upload Dropzones with Drag & Drop */}
      <section className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#1B365D]" />
            <h3 className="text-sm font-bold text-slate-900">
              2. 3주체 교육과정 평가 설문 업로드 (<code>.csv</code> · <code>.xlsx</code> 드래그앤드롭 지원)
            </h3>
          </div>
          {hasData && (
            <button
              type="button"
              onClick={() => setShowColumnMapper((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B365D] hover:underline cursor-pointer"
            >
              <span>문항 유형·영역·역채점 매핑 확인 ({showColumnMapper ? '접기' : '펼치기'})</span>
              {showColumnMapper ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(['STUDENT', 'PARENT', 'TEACHER'] as RespondentGroup[]).map((group) => {
            const ds = datasets[group];
            const style = GROUP_STYLES[group];
            const likertCount = ds?.columns.filter((c) => c.kind === 'LIKERT').length ?? 0;
            const openCols = ds?.columns.filter((c) => c.kind === 'OPEN_ENDED').length ?? 0;
            const isDragging = dragTarget === group;

            return (
              <div
                key={group}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragTarget(group);
                }}
                onDragLeave={() => setDragTarget((cur) => (cur === group ? null : cur))}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragTarget(null);
                  const file = e.dataTransfer.files?.[0];
                  void handleSurveyFile(group, file);
                }}
                className={`rounded-xl border-2 border-dashed p-4 transition-all ${
                  isDragging
                    ? 'border-[#1B365D] bg-sky-50/70 scale-[1.01]'
                    : ds
                      ? 'border-slate-300 bg-slate-50/60'
                      : `border-slate-200 bg-white ${style.border}`
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${style.badge}`}>
                    {RESPONDENT_GROUP_LABELS[group]} 설문
                  </span>
                  {ds && (
                    <button
                      type="button"
                      onClick={() => onUploadDataset(group, null)}
                      aria-label={`${RESPONDENT_GROUP_LABELS[group]} 파일 삭제`}
                      className="text-slate-400 hover:text-red-600 p-1 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {ds ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 truncate">
                      <FileSpreadsheet className={`w-4 h-4 shrink-0 ${style.accent}`} />
                      <span className="truncate" title={ds.fileName}>
                        {ds.fileName}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-[11px] tabular-nums">
                      <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 font-semibold text-slate-700">
                        응답 {ds.rowCount}명
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-600">
                        객관식 {likertCount}문항
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-600">
                        주관식 {openCols}열
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 font-medium">
                        {ds.encoding}
                      </span>
                    </div>
                  </div>
                ) : (
                  <label className="flex flex-col items-center justify-center py-5 text-center cursor-pointer">
                    <Upload className="w-5 h-5 text-slate-400 mb-1.5" />
                    <span className="text-xs font-semibold text-slate-700">
                      CSV · 엑셀 파일 선택 또는 끌어다 놓기
                    </span>
                    <span className="text-[11px] text-slate-400 mt-0.5">{style.desc}</span>
                    <input
                      type="file"
                      accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                      className="sr-only"
                      onChange={(e) => {
                        void handleSurveyFile(group, e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                )}
              </div>
            );
          })}
        </div>

        {/* Instant Local Quant Preview Strip */}
        {hasData && (
          <div className="rounded-xl bg-[#F6F5F0] border border-slate-200/80 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-bold text-slate-800">로컬 결정론적 통계 즉시 검산:</span>
              <span className="tabular-nums text-slate-700">
                총 <strong>{quantSummary.totalRespondents}명</strong> 참여
              </span>
              <span className="tabular-nums text-slate-700">
                매핑 영역 <strong>{quantSummary.domainScores.length}개</strong>
              </span>
              <span className="tabular-nums text-slate-700">
                주관식 응답 <strong>{openEndedCount}건</strong>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {quantSummary.blindSpotDomains.length > 0 ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-red-50 border border-red-200 text-xs font-bold text-red-700">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  인식 괴리(+0.5↑) {quantSummary.blindSpotDomains.length}개:{' '}
                  {quantSummary.blindSpotDomains.map((d) => `${d.domain}(+${d.gapMax})`).join(', ')}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  수요자 인식 괴리 없음
                </span>
              )}
              {burnoutDomains.length > 0 && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-violet-50 border border-violet-200 text-xs font-bold text-violet-700">
                  <Flame className="w-3.5 h-3.5" />
                  교직원 소진(-0.5↓): {burnoutDomains.map((d) => `${d.domain}(${d.gapMin})`).join(', ')}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Expandable Column -> Kind / Domain / Reverse / Scale Mapper */}
        {showColumnMapper && hasData && (
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <div className="bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <span>전체 설문 열 매핑 (유형 변경·평가 영역·4점 척도 환산·역채점 즉시 반영)</span>
              <span className="text-[11px] font-normal text-slate-500">
                오분류된 주관식/객관식 열을 직접 전환할 수 있습니다.
              </span>
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
              {(['STUDENT', 'PARENT', 'TEACHER'] as RespondentGroup[]).map((group) => {
                const ds = datasets[group];
                if (!ds) return null;
                return ds.columns.map((col) => (
                  <div
                    key={`${group}-${col.columnName}`}
                    className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 px-4 py-2 text-xs hover:bg-slate-50/70"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-bold border ${GROUP_STYLES[group].badge}`}
                      >
                        {RESPONDENT_GROUP_LABELS[group]}
                      </span>
                      <span className="text-slate-800 truncate" title={col.columnName}>
                        {col.columnName}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <select
                        aria-label={`${col.columnName} 열 유형`}
                        value={col.kind}
                        onChange={(e) =>
                          onUpdateColumnMapping(group, col.columnName, {
                            kind: e.target.value as SurveyColumnMapping['kind'],
                          })
                        }
                        className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700"
                      >
                        <option value="LIKERT">객관식 척도</option>
                        <option value="OPEN_ENDED">주관식 서술</option>
                        <option value="METADATA">메타데이터</option>
                        <option value="EXCLUDED">분석 제외</option>
                      </select>

                      {col.kind === 'LIKERT' && (
                        <>
                          <select
                            aria-label={`${col.columnName} 평가 영역`}
                            value={col.domain}
                            onChange={(e) =>
                              onUpdateColumnMapping(group, col.columnName, {
                                domain: e.target.value,
                              })
                            }
                            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700"
                          >
                            {activeDomains.map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>

                          <select
                            aria-label={`${col.columnName} 척도`}
                            value={col.scaleMax ?? 5}
                            onChange={(e) =>
                              onUpdateColumnMapping(group, col.columnName, {
                                scaleMax: Number(e.target.value) as 4 | 5,
                              })
                            }
                            className="rounded-lg border border-slate-300 bg-white px-1.5 py-1 text-[11px] text-slate-600"
                          >
                            <option value={5}>5점</option>
                            <option value={4}>4점→5점</option>
                          </select>

                          <label className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white text-[11px] text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(col.reverseScored)}
                              onChange={(e) =>
                                onUpdateColumnMapping(group, col.columnName, {
                                  reverseScored: e.target.checked,
                                })
                              }
                              className="accent-[#1B365D]"
                            />
                            <span>역채점</span>
                          </label>
                        </>
                      )}
                    </div>
                  </div>
                ));
              })}
            </div>
          </div>
        )}
      </section>

      {/* Department Reflection Upload (.hwpx / .pdf with Zero-PII Client Text Extraction) */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setDragTarget('DEPT');
        }}
        onDragLeave={() => setDragTarget((cur) => (cur === 'DEPT' ? null : cur))}
        onDrop={(e) => {
          e.preventDefault();
          setDragTarget(null);
          void handleDeptFiles(e.dataTransfer.files);
        }}
        className={`rounded-2xl bg-white border p-5 shadow-xs space-y-4 transition-colors ${
          dragTarget === 'DEPT' ? 'border-[#1B365D] bg-sky-50/40' : 'border-slate-200/90'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileArchive className="w-4 h-4 text-[#1B365D]" />
            <h3 className="text-sm font-bold text-slate-900">
              3. 부서별 연간 반성자료 업로드 (<code>.hwpx</code> · <code>.pdf</code> · <code>.txt</code> · <code>.md</code>)
            </h3>
          </div>
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-xs font-semibold text-slate-800 cursor-pointer transition-colors">
            <Upload className="w-3.5 h-3.5" />
            <span>부서 반성파일 추가</span>
            <input
              type="file"
              multiple
              accept=".hwpx,.pdf,.txt,.md"
              className="sr-only"
              onChange={(e) => {
                void handleDeptFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
        </div>

        {departmentDocs.length === 0 ? (
          <p className="text-xs text-slate-500 bg-slate-50 rounded-xl p-4 border border-dashed border-slate-200">
            교무기획부·연구부·생활안전부·행정실 등의 연간 반성자료 <code>.hwpx</code> 또는 <code>.pdf</code> 파일을 끌어다 놓거나 추가하세요. PDF도 브라우저에서 먼저 텍스트를 추출해 <strong>Zero-PII 마스킹을 거친 뒤</strong> 분석하며, 스캔 이미지 PDF일 때만 별도 동의 옵션을 표시합니다.
          </p>
        ) : (
          <div className="space-y-2">
            {departmentDocs.map((doc) => {
              const expanded = expandedDocId === doc.id;
              const isScannedPdf = doc.fileType === 'pdf' && doc.pdfMode === 'SCANNED_MULTIMODAL';

              return (
                <div
                  key={doc.id}
                  className={`rounded-xl border overflow-hidden ${
                    isScannedPdf ? 'border-amber-300 bg-amber-50/40' : 'border-slate-200 bg-slate-50/50'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                    <button
                      type="button"
                      onClick={() => setExpandedDocId(expanded ? null : doc.id)}
                      className="flex flex-wrap items-center gap-2 min-w-0 text-left cursor-pointer"
                    >
                      <span className="px-2 py-0.5 rounded bg-[#1B365D]/10 text-[#1B365D] text-[11px] font-bold uppercase shrink-0">
                        .{doc.fileType}
                      </span>
                      <span className="text-xs font-bold text-slate-800 shrink-0">
                        {doc.departmentName}
                      </span>
                      <span className="text-xs text-slate-500 truncate">{doc.fileName}</span>
                      {doc.fileType === 'pdf' && doc.pdfMode === 'TEXT_EXTRACTED' && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                          PDF 로컬 텍스트 추출·Zero-PII 적용 ({doc.pageCount}쪽)
                        </span>
                      )}
                      {isScannedPdf && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-bold">
                          스캔 PDF (자동 마스킹 불가)
                        </span>
                      )}
                      <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                        문단 {doc.paragraphCount} · 표 {doc.tableCount} · 마스킹 {doc.maskedCount}건
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveDepartmentDoc(doc.id)}
                      aria-label={`${doc.fileName} 삭제`}
                      className="text-slate-400 hover:text-red-600 p-1 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {isScannedPdf && (
                    <div className="px-4 py-2 border-t border-amber-200 bg-amber-50/70">
                      <label className="inline-flex items-start gap-2 text-xs text-amber-900 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(doc.allowMultimodalUpload)}
                          onChange={(e) => onTogglePdfMultimodal(doc.id, e.target.checked)}
                          className="mt-0.5 accent-amber-700"
                        />
                        <span>
                          이 스캔 PDF에 개인 실명·연락처가 없음을 확인했으며, Gemini 멀티모달 입력으로 전송하는 데 동의합니다. (미체크 시 전송에서 제외)
                        </span>
                      </label>
                    </div>
                  )}

                  {expanded && (
                    <pre className="px-4 py-3 text-xs text-slate-700 bg-white border-t border-slate-200 whitespace-pre-wrap font-sans leading-relaxed max-h-48 overflow-y-auto">
                      {doc.redactedText}
                    </pre>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Zero-PII Redaction Gate (Full Audit + Blocklist / Allowlist) */}
      <section className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <h3 className="text-sm font-bold text-slate-900">
              4. 주관식·부서자료 개인정보 자동 마스킹(Zero-PII) 전수 점검
            </h3>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
            전송 전 클라이언트 마스킹: 총 {piiAuditSummary.totalMaskedTokens}건 치환 완료
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="space-y-3">
            <div>
              <label htmlFor="staff-roster" className="block text-xs font-semibold text-slate-700 mb-1">
                교직원·실명 비식별 명단 (주관식·부서자료 동시 반영)
              </label>
              <textarea
                id="staff-roster"
                rows={2}
                value={staffRosterText}
                onChange={(e) => {
                  onChangeStaffRosterText(e.target.value);
                  setPiiConfirmed(false);
                }}
                placeholder="예: 김철수, 이영희, 박민수"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#1B365D]/25"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
              <div>
                <label htmlFor="pii-blocklist" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  추가 금칙어 (학원명·별명·특정 장소 등)
                </label>
                <input
                  id="pii-blocklist"
                  type="text"
                  value={customBlocklistText}
                  onChange={(e) => {
                    onChangeCustomBlocklistText(e.target.value);
                    setPiiConfirmed(false);
                  }}
                  placeholder="쉼표 구분 예: 한빛학원, 별칭"
                  className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#1B365D]/25"
                />
              </div>

              <div>
                <label htmlFor="pii-allowlist" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  오탐 예외어 (마스킹하지 않을 학교 사업명 등)
                </label>
                <input
                  id="pii-allowlist"
                  type="text"
                  value={allowlistText}
                  onChange={(e) => {
                    onChangeAllowlistText(e.target.value);
                    setPiiConfirmed(false);
                  }}
                  placeholder="쉼표 구분 예: 김구선생님기념관"
                  className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#1B365D]/25"
                />
              </div>
            </div>
          </div>

          <div className="lg:col-span-2 space-y-2.5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-2.5">
                <div className="text-[11px] text-slate-500">검사 주관식</div>
                <div className="text-base font-bold text-slate-900 tabular-nums">
                  {piiAuditSummary.totalResponsesChecked}건
                </div>
              </div>
              <div className="rounded-xl bg-amber-50/70 border border-amber-200/80 p-2.5">
                <div className="text-[11px] text-amber-800">실명·금칙어</div>
                <div className="text-base font-bold text-amber-900 tabular-nums">
                  {piiAuditSummary.byCategory.STAFF_NAME +
                    piiAuditSummary.byCategory.NAME_PATTERN +
                    piiAuditSummary.byCategory.CUSTOM_BLOCK}
                  건
                </div>
              </div>
              <div className="rounded-xl bg-amber-50/70 border border-amber-200/80 p-2.5">
                <div className="text-[11px] text-amber-800">학급·번호 치환</div>
                <div className="text-base font-bold text-amber-900 tabular-nums">
                  {piiAuditSummary.byCategory.CLASS_INFO}건
                </div>
              </div>
              <div className="rounded-xl bg-amber-50/70 border border-amber-200/80 p-2.5">
                <div className="text-[11px] text-amber-800">연락처·이메일</div>
                <div className="text-base font-bold text-amber-900 tabular-nums">
                  {piiAuditSummary.byCategory.PHONE +
                    piiAuditSummary.byCategory.EMAIL +
                    piiAuditSummary.byCategory.ID_NUMBER}
                  건
                </div>
              </div>
            </div>

            {piiAuditSummary.samples.length > 0 ? (
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="bg-slate-50 px-3 py-2 text-[11px] font-semibold text-slate-600 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    마스킹 전/후 전수 검토 ({filteredPiiSamples.length}건 중 {safePiiPage * PII_PAGE_SIZE + 1}~
                    {Math.min((safePiiPage + 1) * PII_PAGE_SIZE, filteredPiiSamples.length)}건)
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="search"
                      value={piiFilterQuery}
                      onChange={(e) => {
                        setPiiFilterQuery(e.target.value);
                        setPiiPage(0);
                      }}
                      placeholder="마스킹 내역 검색..."
                      className="rounded-lg border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-normal w-36"
                    />
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="이전 마스킹 페이지"
                        disabled={safePiiPage <= 0}
                        onClick={() => setPiiPage((p) => Math.max(0, p - 1))}
                        className="p-1 rounded border border-slate-200 bg-white disabled:opacity-40 cursor-pointer"
                      >
                        <ChevronLeft className="w-3 h-3" />
                      </button>
                      <span className="tabular-nums text-[10px]">
                        {safePiiPage + 1}/{totalPiiPages}
                      </span>
                      <button
                        type="button"
                        aria-label="다음 마스킹 페이지"
                        disabled={safePiiPage >= totalPiiPages - 1}
                        onClick={() => setPiiPage((p) => Math.min(totalPiiPages - 1, p + 1))}
                        className="p-1 rounded border border-slate-200 bg-white disabled:opacity-40 cursor-pointer"
                      >
                        <ChevronRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
                <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
                  {pagedPiiSamples.map((sample) => (
                    <div key={sample.id} className="p-2.5 text-xs space-y-1">
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                        <span className="font-mono font-semibold">{sample.id}</span>
                        <span>({RESPONDENT_GROUP_LABELS[sample.group]})</span>
                      </div>
                      <p className="text-slate-400 line-through">{sample.before}</p>
                      <p className="text-emerald-800 font-medium bg-emerald-50/60 px-2 py-1 rounded">
                        {sample.after}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 text-xs text-slate-500">
                탐지된 개인정보 패턴이 없거나 아직 설문 파일이 업로드되지 않았습니다.
              </div>
            )}
          </div>
        </div>

        {/* Confirmation Checkbox & Run Buttons */}
        <div className="pt-4 border-t border-slate-200 space-y-4">
          <label className="flex items-start gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={piiConfirmed}
              onChange={(e) => setPiiConfirmed(e.target.checked)}
              disabled={!hasData}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-[#1B365D]"
            />
            <span className="text-xs font-medium text-slate-700 leading-relaxed">
              <strong className="text-slate-900">[필수 확인]</strong> 위 개인정보 마스킹 전수 검토 내역을 확인했으며, 비식별 처리된 데이터만 Gemini API 분석에 사용함에 동의합니다.
            </span>
          </label>

          {progress.stage !== 'IDLE' && (
            <div
              className={`rounded-xl p-4 border text-xs space-y-2 ${
                progress.stage === 'ERROR'
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : progress.stage === 'COMPLETED'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-sky-50 border-sky-200 text-[#1B365D]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 font-semibold">
                <span>{progress.message}</span>
                {isRunning && (
                  <button
                    type="button"
                    onClick={onCancelAnalysis}
                    className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    즉시 중단
                  </button>
                )}
              </div>
              {progress.stage === 'STAGE_1_CLUSTERING' && progress.totalResponses > 0 && (
                <div className="w-full h-2 rounded-full bg-white/80 overflow-hidden">
                  <div
                    className="h-full bg-[#1B365D] transition-all duration-300"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round((progress.processedResponses / progress.totalResponses) * 100),
                      )}%`,
                    }}
                  />
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              {apiKey ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
                  <ShieldCheck className="w-4 h-4" />
                  Gemini API 키 연결됨 ({modelId})
                </span>
              ) : (
                <button
                  type="button"
                  onClick={onOpenApiKeyDialog}
                  className="inline-flex items-center gap-1.5 text-amber-700 font-semibold hover:underline cursor-pointer"
                >
                  <ShieldAlert className="w-4 h-4" />
                  Gemini API 키 미설정 — 클릭하여 입력하거나 우측 로컬 데모 분석을 실행하세요
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={!hasData || isRunning}
                onClick={() => void onRunDemoPreview()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-amber-500" />
                <span>로컬 데모 분석으로 대시보드 열기</span>
              </button>

              {!apiKey ? (
                <button
                  type="button"
                  onClick={onOpenApiKeyDialog}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1B365D] text-white text-sm font-bold hover:bg-[#142947] transition-colors cursor-pointer"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>API 키 설정 후 Gemini 분석</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={!hasData || !piiConfirmed || isRunning}
                    onClick={() => void onRunLiveAnalysis(false)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1B365D] text-white text-sm font-bold hover:bg-[#142947] disabled:opacity-50 shadow-sm transition-colors cursor-pointer"
                  >
                    <Play className="w-4 h-4" />
                    <span>
                      {isRunning ? 'Gemini 3단계 분석 실행 중...' : 'Gemini 3단계 통합 분석 실행'}
                    </span>
                  </button>
                  {progress.stage === 'ERROR' && (
                    <button
                      type="button"
                      disabled={!hasData || !piiConfirmed || isRunning}
                      onClick={() => void onRunLiveAnalysis(true)}
                      title="저장된 배치·Stage2 체크포인트를 초기화하고 처음부터 다시 실행"
                      className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>초기화 재실행</span>
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
