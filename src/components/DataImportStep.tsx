import { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileJson2,
  FolderClock,
  Plus,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import {
  SCHOOL_LEVEL_DOMAIN_PRESETS,
  type AiProviderMode,
  type ApiKeyStorageMode,
  type DepartmentReflectionDoc,
  type EvalDomain,
  type LocalAiConfig,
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
import type { RedactOptions } from '../services/parsers/piiRedactor';
import { DepartmentDocsSection } from './import/DepartmentDocsSection';
import { PiiAuditGateSection } from './import/PiiAuditGateSection';
import { SurveyUploadSection } from './import/SurveyUploadSection';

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
  onUpdateDepartmentDoc: (id: string, patch: Partial<DepartmentReflectionDoc>) => void;
  onRemoveDepartmentDoc: (id: string) => void;
  onTogglePdfMultimodal: (id: string, allow: boolean) => void;
  previousYearBaseline: Partial<Record<EvalDomain, number>>;
  onChangeBaseline: (domain: EvalDomain, value: number | undefined) => void;
  yoyReferenceReportId: string;
  onChangeYoyReferenceReportId: (id: string) => void;
  kAnonymityThreshold: number;
  onChangeKAnonymityThreshold: (val: number) => void;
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
  storageMode: ApiKeyStorageMode;
  modelId: string;
  aiProvider: AiProviderMode;
  localAiConfig: LocalAiConfig;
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
  onUpdateDepartmentDoc,
  onRemoveDepartmentDoc,
  onTogglePdfMultimodal,
  previousYearBaseline,
  onChangeBaseline,
  yoyReferenceReportId,
  onChangeYoyReferenceReportId,
  kAnonymityThreshold,
  onChangeKAnonymityThreshold,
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
  storageMode,
  modelId,
  aiProvider,
  localAiConfig,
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
  const [showBaselineEditor, setShowBaselineEditor] = useState(false);
  const [showDomainEditor, setShowDomainEditor] = useState(false);
  const [newDomainInput, setNewDomainInput] = useState('');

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

  const hasData = quantSummary.totalRespondents > 0;
  const subSteps = [
    { num: 1, label: '학교정보·영역', done: Boolean(schoolProfile.schoolName.trim()) },
    { num: 2, label: '3주체 설문', done: hasData },
    { num: 3, label: '부서 반성자료', done: departmentDocs.length > 0 },
    { num: 4, label: 'Zero-PII 확인', done: piiConfirmed },
  ];

  return (
    <div className="space-y-6">
      {/* Intro Banner & Quick Demo Loader */}
      <section className="rounded-2xl bg-gradient-to-br from-[#1B365D] via-[#224270] to-[#173054] text-white p-6 shadow-md space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-sky-200">
              <Sparkles className="w-3.5 h-3.5" />
              <span>EvalBridge v2.0 · 3주체 삼각검증 & 연간 교육과정 PDCA 스튜디오</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
              학생·학부모·교직원 설문과 부서 반성자료를 한 번에 삼각검증하세요
            </h2>
            <p className="text-sm text-sky-100/90 leading-relaxed">
              다중 시트 <code>.xlsx</code>/<code>.csv</code> 설문과 <code>.hwpx</code>·<code>.pdf</code>(로컬 OCR/멀티모달) 부서 자료를 Zero-PII로 분석하고, 보고서·발제지·가정통신문 <code>.hwpx</code>, 발표용 <code>.pptx</code>, 차년도 설문지까지 원스톱으로 생성합니다.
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

        {/* 4-Substep Progress Indicator */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-white/15">
          {subSteps.map((st) => (
            <div
              key={st.num}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold ${
                st.done ? 'bg-emerald-500/20 text-emerald-100' : 'bg-white/10 text-sky-100/80'
              }`}
            >
              {st.done ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              ) : (
                <span className="w-4 h-4 rounded-full bg-white/20 text-[10px] inline-flex items-center justify-center shrink-0">
                  {st.num}
                </span>
              )}
              <span className="truncate">{st.label}</span>
            </div>
          ))}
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
                ? `${savedReports.length}건 보관 중 (클릭해 바로 열거나 전년도 종단 비교 기준으로 선택)`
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

      {/* Section 1: School Profile, Custom Domains, Archive YoY & k-Anonymity */}
      <section className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">
            1. 학교 기본 정보 · 평가 영역 프리셋 · 종단 비교 & 익명성 기준
          </h3>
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
              <span>전년 비교 · 익명성 설정 {showBaselineEditor ? '접기' : '열기'}</span>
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
              placeholder="학교명을 입력하세요"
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
                평가 영역을 변경하면 이미 업로드된 설문 문항의 영역 매핑도 자동으로 재동기화됩니다.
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

        {/* Archive YoY, Manual Baseline & k-Anonymity */}
        {showBaselineEditor && (
          <div className="pt-3 border-t border-slate-100 space-y-3.5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-1.5">
                <label htmlFor="yoy-archive-select" className="block text-xs font-bold text-slate-800">
                  전년도 저장 리포트 자동 종단 비교 (3주체별 Δ 자동 산출)
                </label>
                <select
                  id="yoy-archive-select"
                  value={yoyReferenceReportId}
                  onChange={(e) => onChangeYoyReferenceReportId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
                >
                  <option value="">수동 입력 기준치 사용 (선택 안 함)</option>
                  {savedReports.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.academicYear}학년도 {m.schoolName} ({m.totalRespondents}명 · {m.sourceMode})
                    </option>
                  ))}
                </select>
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-1.5">
                <label htmlFor="k-anon-select" className="block text-xs font-bold text-slate-800">
                  하위 집단 교차분석 익명성 보호 기준 (k-익명성)
                </label>
                <select
                  id="k-anon-select"
                  value={kAnonymityThreshold}
                  onChange={(e) => onChangeKAnonymityThreshold(Number(e.target.value) || 5)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
                >
                  <option value={5}>최소 5명 이상 공개 (N &lt; 5 자동 비공개 · 권장)</option>
                  <option value={10}>최소 10명 이상 공개 (N &lt; 10 엄격 보호)</option>
                  <option value={3}>최소 3명 이상 공개 (소규모 학교용)</option>
                </select>
              </div>
            </div>

            <div>
              <p className="text-xs text-slate-500 mb-2">
                수동 입력 전년도({schoolProfile.academicYear - 1}학년도) 영역별 평균(5점 만점) — 저장 리포트 미선택 시 적용:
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
          </div>
        )}
      </section>

      {/* Section 2: 3-Party Survey Upload & Multi-Sheet */}
      <SurveyUploadSection
        activeDomains={activeDomains}
        datasets={datasets}
        onUploadDataset={onUploadDataset}
        onUpdateColumnMapping={onUpdateColumnMapping}
        quantSummary={quantSummary}
        openEndedCount={openEndedCount}
        onError={setUploadError}
        onResetPiiConfirm={() => setPiiConfirmed(false)}
      />

      {/* Section 3: Department Docs (HWPX / PDF Local OCR + Multimodal) */}
      <DepartmentDocsSection
        departmentDocs={departmentDocs}
        redactOptions={redactOptions}
        onAddDepartmentDoc={onAddDepartmentDoc}
        onUpdateDepartmentDoc={onUpdateDepartmentDoc}
        onRemoveDepartmentDoc={onRemoveDepartmentDoc}
        onTogglePdfMultimodal={onTogglePdfMultimodal}
        onError={setUploadError}
      />

      {/* Section 4: Unified Zero-PII Audit Gate & Pipeline Execution */}
      <PiiAuditGateSection
        staffRosterText={staffRosterText}
        onChangeStaffRosterText={onChangeStaffRosterText}
        customBlocklistText={customBlocklistText}
        onChangeCustomBlocklistText={onChangeCustomBlocklistText}
        allowlistText={allowlistText}
        onChangeAllowlistText={onChangeAllowlistText}
        piiAuditSummary={piiAuditSummary}
        piiConfirmed={piiConfirmed}
        onChangePiiConfirmed={setPiiConfirmed}
        hasData={hasData}
        apiKey={apiKey}
        storageMode={storageMode}
        modelId={modelId}
        aiProvider={aiProvider}
        localAiConfig={localAiConfig}
        onOpenApiKeyDialog={onOpenApiKeyDialog}
        progress={progress}
        isRunning={isRunning}
        onRunLiveAnalysis={onRunLiveAnalysis}
        onRunDemoPreview={onRunDemoPreview}
        onCancelAnalysis={onCancelAnalysis}
      />
    </div>
  );
}
