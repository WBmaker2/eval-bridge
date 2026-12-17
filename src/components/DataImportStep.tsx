import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileArchive,
  FileSpreadsheet,
  KeyRound,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Users,
  XCircle,
} from 'lucide-react';
import {
  EVAL_DOMAINS,
  RESPONDENT_GROUP_LABELS,
  type DepartmentReflectionDoc,
  type EvalDomain,
  type ParsedSurveyDataset,
  type PiiAuditSummary,
  type PipelineProgress,
  type QuantSummary,
  type RespondentGroup,
  type SchoolProfile,
} from '../types/evalBridge';
import { extractHwpxToMarkdown } from '../services/parsers/hwpxTextExtractor';
import { redactPiiText } from '../services/parsers/piiRedactor';
import { decodeSurveyCsvBytes, parseSurveyCsvText } from '../services/parsers/surveyCsvMapper';

interface DataImportStepProps {
  schoolProfile: SchoolProfile;
  onChangeSchoolProfile: (next: SchoolProfile) => void;
  datasets: Partial<Record<RespondentGroup, ParsedSurveyDataset | null>>;
  onUploadDataset: (group: RespondentGroup, ds: ParsedSurveyDataset | null) => void;
  onUpdateColumnDomain: (group: RespondentGroup, columnName: string, domain: EvalDomain) => void;
  departmentDocs: DepartmentReflectionDoc[];
  onAddDepartmentDoc: (doc: DepartmentReflectionDoc) => void;
  onRemoveDepartmentDoc: (id: string) => void;
  previousYearBaseline: Partial<Record<EvalDomain, number>>;
  onChangeBaseline: (domain: EvalDomain, value: number | undefined) => void;
  staffRosterText: string;
  onChangeStaffRosterText: (text: string) => void;
  quantSummary: QuantSummary;
  openEndedCount: number;
  piiAuditSummary: PiiAuditSummary;
  apiKey: string;
  onOpenApiKeyDialog: () => void;
  onLoadDemoData: () => Promise<void>;
  loadingDemo: boolean;
  progress: PipelineProgress;
  isRunning: boolean;
  onRunLiveAnalysis: (resetCheckpoint: boolean) => Promise<void>;
  onRunDemoPreview: () => Promise<void>;
  onCancelAnalysis: () => void;
}

const GROUP_STYLES: Record<
  RespondentGroup,
  { badge: string; border: string; accent: string; desc: string }
> = {
  STUDENT: {
    badge: 'bg-blue-50 text-blue-700 border-blue-200',
    border: 'hover:border-blue-400',
    accent: 'text-blue-700',
    desc: '구글폼·유레카 학생 설문 CSV (UTF-8 / EUC-KR)',
  },
  PARENT: {
    badge: 'bg-teal-50 text-teal-700 border-teal-200',
    border: 'hover:border-teal-400',
    accent: 'text-teal-700',
    desc: '학부모 교육과정 만족도 CSV (UTF-8 / EUC-KR)',
  },
  TEACHER: {
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
    border: 'hover:border-amber-400',
    accent: 'text-amber-700',
    desc: '교직원 자체평가 설문 CSV (UTF-8 / EUC-KR)',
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

export function DataImportStep({
  schoolProfile,
  onChangeSchoolProfile,
  datasets,
  onUploadDataset,
  onUpdateColumnDomain,
  departmentDocs,
  onAddDepartmentDoc,
  onRemoveDepartmentDoc,
  previousYearBaseline,
  onChangeBaseline,
  staffRosterText,
  onChangeStaffRosterText,
  quantSummary,
  openEndedCount,
  piiAuditSummary,
  apiKey,
  onOpenApiKeyDialog,
  onLoadDemoData,
  loadingDemo,
  progress,
  isRunning,
  onRunLiveAnalysis,
  onRunDemoPreview,
  onCancelAnalysis,
}: DataImportStepProps) {
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [piiConfirmed, setPiiConfirmed] = useState(false);
  const [showColumnMapper, setShowColumnMapper] = useState(false);
  const [showBaselineEditor, setShowBaselineEditor] = useState(false);
  const [expandedDocId, setExpandedDocId] = useState<string | null>(null);

  const staffNames = staffRosterText
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);

  const handleCsvFile = async (group: RespondentGroup, file: File | undefined) => {
    if (!file) return;
    setUploadError(null);
    try {
      const buffer = await file.arrayBuffer();
      const { text, encoding } = decodeSurveyCsvBytes(buffer);
      const parsed = parseSurveyCsvText(text, group, file.name, encoding);
      if (parsed.rowCount === 0) {
        throw new Error(`${file.name}에서 유효한 설문 응답 행을 찾지 못했습니다.`);
      }
      onUploadDataset(group, parsed);
      setPiiConfirmed(false);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'CSV 파일을 읽는 중 오류가 발생했습니다.');
    }
  };

  const handleDeptFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadError(null);

    for (const file of Array.from(files)) {
      const lower = file.name.toLowerCase();
      const deptName = file.name
        .replace(/\.(hwpx|pdf|txt|md)$/i, '')
        .split(/[_-\s]/)[0] || '부서 반성자료';

      try {
        if (lower.endsWith('.hwpx')) {
          const buffer = await file.arrayBuffer();
          const extracted = await extractHwpxToMarkdown(buffer);
          const pii = redactPiiText(extracted.markdown, { staffNames });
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
          const pdfBase64 = arrayBufferToBase64(buffer);
          onAddDepartmentDoc({
            id: `dept-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            fileName: file.name,
            departmentName: deptName,
            fileType: 'pdf',
            rawText: '[PDF 문서 첨부 — Gemini 1M 멀티모달 입력으로 분석됩니다. 민감한 실명이 없는 부서 반성 PDF인지 확인하세요.]',
            redactedText: `[PDF 원본 첨부: ${file.name}]`,
            maskedCount: 0,
            tableCount: 0,
            paragraphCount: 1,
            pdfBase64,
          });
        } else if (lower.endsWith('.txt') || lower.endsWith('.md')) {
          const rawText = await file.text();
          const pii = redactPiiText(rawText, { staffNames });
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
          setUploadError(`지원하지 않는 파일 형식입니다: ${file.name} (.hwpx, .pdf, .txt, .md 지원)`);
        }
      } catch (err) {
        setUploadError(
          err instanceof Error ? `${file.name}: ${err.message}` : `${file.name} 파싱 실패`,
        );
      }
    }
  };

  const hasData = quantSummary.totalRespondents > 0;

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
              유레카·구글폼·네이버폼 CSV의 5점 척도를 로컬에서 100% 정확히 정규화하고, 주관식 응답 속 교사·학생 실명·학급·연락처를 전송 전 자동 비식별 처리합니다.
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

      {/* School Profile Card */}
      <section className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">1. 학교 기본 정보 및 차년도 비전</h3>
          <button
            type="button"
            onClick={() => setShowBaselineEditor((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B365D] hover:underline cursor-pointer"
          >
            <span>전년도 영역별 평균 기준치 {showBaselineEditor ? '접기' : '입력(선택)'}</span>
            {showBaselineEditor ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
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
              학교급
            </label>
            <select
              id="school-level"
              value={schoolProfile.schoolLevel}
              onChange={(e) =>
                onChangeSchoolProfile({
                  ...schoolProfile,
                  schoolLevel: e.target.value as SchoolProfile['schoolLevel'],
                })
              }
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

        {showBaselineEditor && (
          <div className="pt-3 border-t border-slate-100">
            <p className="text-xs text-slate-500 mb-2.5">
              전년도({schoolProfile.academicYear - 1}학년도) 영역별 평균(5점 만점)을 입력하면 전년 대비 증감(Δ) 및 하락 TOP 3가 자동 계산됩니다.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {EVAL_DOMAINS.filter((d) => d !== '기타').map((domain) => (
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

      {/* 3-Party Survey CSV Upload Dropzones */}
      <section className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#1B365D]" />
            <h3 className="text-sm font-bold text-slate-900">2. 3주체 교육과정 평가 설문 CSV 업로드</h3>
          </div>
          {hasData && (
            <button
              type="button"
              onClick={() => setShowColumnMapper((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B365D] hover:underline cursor-pointer"
            >
              <span>문항·평가영역 자동 매핑 확인 ({showColumnMapper ? '접기' : '펼치기'})</span>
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

            return (
              <div
                key={group}
                className={`rounded-xl border-2 border-dashed p-4 transition-colors ${
                  ds ? 'border-slate-300 bg-slate-50/60' : `border-slate-200 bg-white ${style.border}`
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
                    <span className="text-xs font-semibold text-slate-700">CSV 파일 선택</span>
                    <span className="text-[11px] text-slate-400 mt-0.5">{style.desc}</span>
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      className="sr-only"
                      onChange={(e) => {
                        void handleCsvFile(group, e.target.files?.[0]);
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
            {quantSummary.blindSpotDomains.length > 0 ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-red-50 border border-red-200 text-xs font-bold text-red-700">
                <AlertTriangle className="w-3.5 h-3.5" />
                인식 괴리(Gap ≥ 0.5) {quantSummary.blindSpotDomains.length}개 영역 조기 포착:{' '}
                {quantSummary.blindSpotDomains.map((d) => `${d.domain}(+${d.gapMax})`).join(', ')}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" />
                큰 인식 괴리 없음
              </span>
            )}
          </div>
        )}

        {/* Expandable Column -> Domain Mapper */}
        {showColumnMapper && hasData && (
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <div className="bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 border-b border-slate-200">
              객관식 문항별 공통 평가 영역 매핑 (필요 시 드롭다운에서 수정 가능)
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
              {(['STUDENT', 'PARENT', 'TEACHER'] as RespondentGroup[]).map((group) => {
                const ds = datasets[group];
                if (!ds) return null;
                const likertCols = ds.columns.filter((c) => c.kind === 'LIKERT');
                return likertCols.map((col) => (
                  <div
                    key={`${group}-${col.columnName}`}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-2 text-xs hover:bg-slate-50/70"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-bold border ${GROUP_STYLES[group].badge}`}
                      >
                        {RESPONDENT_GROUP_LABELS[group]}
                      </span>
                      <span className="text-slate-800 truncate" title={col.columnName}>
                        {col.columnName}
                      </span>
                    </div>
                    <select
                      aria-label={`${col.columnName} 평가 영역`}
                      value={col.domain}
                      onChange={(e) =>
                        onUpdateColumnDomain(group, col.columnName, e.target.value as EvalDomain)
                      }
                      className="shrink-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
                    >
                      {EVAL_DOMAINS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                ));
              })}
            </div>
          </div>
        )}
      </section>

      {/* Department Reflection Upload (.hwpx / .pdf) */}
      <section className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileArchive className="w-4 h-4 text-[#1B365D]" />
            <h3 className="text-sm font-bold text-slate-900">
              3. 부서별 연간 반성자료 업로드 (<code className="font-mono text-xs">.hwpx</code> · <code className="font-mono text-xs">.pdf</code> · <code className="font-mono text-xs">.txt</code>)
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
            교무기획부·연구부·생활안전부·행정실 등의 연간 반성자료 <code>.hwpx</code> 또는 <code>.pdf</code> 파일을 올리면 문단과 표를 자동 추출해 설문 결과와 삼각검증합니다. (선택 사항이지만 업로드 시 개선안의 현장 정합성이 크게 높아집니다.)
          </p>
        ) : (
          <div className="space-y-2">
            {departmentDocs.map((doc) => {
              const expanded = expandedDocId === doc.id;
              return (
                <div
                  key={doc.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/50 overflow-hidden"
                >
                  <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                    <button
                      type="button"
                      onClick={() => setExpandedDocId(expanded ? null : doc.id)}
                      className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                    >
                      <span className="px-2 py-0.5 rounded bg-[#1B365D]/10 text-[#1B365D] text-[11px] font-bold uppercase shrink-0">
                        .{doc.fileType}
                      </span>
                      <span className="text-xs font-bold text-slate-800 shrink-0">
                        {doc.departmentName}
                      </span>
                      <span className="text-xs text-slate-500 truncate">{doc.fileName}</span>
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

      {/* Zero-PII Redaction Gate */}
      <section className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <h3 className="text-sm font-bold text-slate-900">
              4. 주관식 개인정보 자동 마스킹(Zero-PII) 사전 점검
            </h3>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
            전송 전 클라이언트 마스킹: 총 {piiAuditSummary.totalMaskedTokens}건 치환 완료
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="space-y-2">
            <label htmlFor="staff-roster" className="block text-xs font-semibold text-slate-700">
              추가 비식별 대상 교직원·실명 목록 (쉼표 또는 줄바꿈 구분)
            </label>
            <textarea
              id="staff-roster"
              rows={3}
              value={staffRosterText}
              onChange={(e) => {
                onChangeStaffRosterText(e.target.value);
                setPiiConfirmed(false);
              }}
              placeholder="예: 김철수, 이영희, 박민수"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#1B365D]/25"
            />
            <p className="text-[11px] text-slate-500 leading-relaxed">
              전화번호·이메일·학급/번호·&quot;OOO 선생님/학생&quot; 패턴은 자동 탐지되며, 위 명단에 등록한 실명은 직함 없이 언급되어도 즉시 <code>[실명 비식별]</code>로 치환됩니다.
            </p>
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
                <div className="text-[11px] text-amber-800">실명 치환</div>
                <div className="text-base font-bold text-amber-900 tabular-nums">
                  {piiAuditSummary.byCategory.STAFF_NAME + piiAuditSummary.byCategory.NAME_PATTERN}건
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
                <div className="bg-slate-50 px-3 py-1.5 text-[11px] font-semibold text-slate-600 border-b border-slate-200">
                  마스킹 전/후 미리보기 (상위 {Math.min(4, piiAuditSummary.samples.length)}건)
                </div>
                <div className="divide-y divide-slate-100 max-h-44 overflow-y-auto">
                  {piiAuditSummary.samples.slice(0, 4).map((sample) => (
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
              <strong className="text-slate-900">[필수 확인]</strong> 위 개인정보 마스킹 미리보기를 확인했으며, 비식별 처리된 텍스트만 Gemini API 분석에 사용함에 동의합니다.
            </span>
          </label>

          {/* Progress Monitor */}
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
                    중단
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
                  Gemini API 키 연결됨 (gemini-3.5-flash-lite)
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
                      {isRunning
                        ? 'Gemini 3단계 분석 실행 중...'
                        : 'Gemini 3.5 Flash-Lite 3단계 분석 실행'}
                    </span>
                  </button>
                  {progress.stage === 'ERROR' && (
                    <button
                      type="button"
                      disabled={!hasData || !piiConfirmed || isRunning}
                      onClick={() => void onRunLiveAnalysis(true)}
                      title="저장된 배치 체크포인트를 초기화하고 처음부터 다시 실행"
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
