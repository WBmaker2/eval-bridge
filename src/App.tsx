import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  ClipboardCheck,
  Compass,
  KeyRound,
  MessageSquareText,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import { ApiKeyDialog } from './components/ApiKeyDialog';
import { DataImportStep } from './components/DataImportStep';
import { ExportToolbar } from './components/ExportToolbar';
import { BlindSpotInsightTab } from './components/tabs/BlindSpotInsightTab';
import { NextYearPlanTab } from './components/tabs/NextYearPlanTab';
import { OpenEndedExplorerTab } from './components/tabs/OpenEndedExplorerTab';
import { ThreePartyChartTab } from './components/tabs/ThreePartyChartTab';
import { useEvalPipeline } from './hooks/useEvalPipeline';
import { useSurveyStats } from './hooks/useSurveyStats';
import {
  DEMO_SCHOOL_PROFILE,
  generateDemoEvalBundle,
} from './services/demo/sampleEvalData';
import {
  loadLatestReport,
  loadStoredApiKey,
  savePreviousYearBaseline,
  saveStoredApiKey,
} from './services/storage/evalSessionDb';
import type {
  DepartmentReflectionDoc,
  EvalDomain,
  ParsedSurveyDataset,
  RespondentGroup,
  SchoolProfile,
} from './types/evalBridge';

type WorkspaceStep = 'IMPORT' | 'DASHBOARD';
type DashboardTab = 'QUANT' | 'BLINDSPOT' | 'OPEN_ENDED' | 'ACTION_PLAN';

const DASHBOARD_TABS: Array<{
  id: DashboardTab;
  label: string;
  shortLabel: string;
  icon: typeof BarChart3;
}> = [
  { id: 'QUANT', label: '1. 3주체 객관식 비교', shortLabel: '3주체 비교', icon: BarChart3 },
  { id: 'BLINDSPOT', label: '2. 인식 괴리 & 삼각검증', shortLabel: '인식 괴리', icon: Compass },
  { id: 'OPEN_ENDED', label: '3. 주관식 여론 탐색기', shortLabel: '주관식 여론', icon: MessageSquareText },
  { id: 'ACTION_PLAN', label: '4. 차년도 과제 & 발제지', shortLabel: '개선안·발제지', icon: ClipboardCheck },
];

export default function App() {
  const [step, setStep] = useState<WorkspaceStep>('IMPORT');
  const [activeTab, setActiveTab] = useState<DashboardTab>('QUANT');
  const [apiKeyDialogOpen, setApiKeyDialogOpen] = useState(false);

  const [apiKey, setApiKey] = useState<string>(() => loadStoredApiKey());
  const [schoolProfile, setSchoolProfile] = useState<SchoolProfile>(DEMO_SCHOOL_PROFILE);
  const [datasets, setDatasets] = useState<Partial<Record<RespondentGroup, ParsedSurveyDataset | null>>>({});
  const [departmentDocs, setDepartmentDocs] = useState<DepartmentReflectionDoc[]>([]);
  const [previousYearBaseline, setPreviousYearBaseline] = useState<Partial<Record<EvalDomain, number>>>({});
  const [staffRosterText, setStaffRosterText] = useState('');
  const [loadingDemo, setLoadingDemo] = useState(false);

  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const staffNames = staffRosterText
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);

  const { quantSummary, openEndedItems, piiAuditSummary } = useSurveyStats(
    datasets,
    staffNames,
    previousYearBaseline,
  );

  const {
    report,
    setReport,
    progress,
    isRunning,
    runLiveGeminiPipeline,
    runDemoPreview,
    cancelPipeline,
    updateActionPlan,
    updateWorkshopPrompts,
  } = useEvalPipeline(null);

  // Restore last saved report on startup if present
  useEffect(() => {
    void (async () => {
      const saved = await loadLatestReport();
      if (saved) {
        setReport(saved);
        setSchoolProfile(saved.schoolProfile);
      }
    })();
  }, [setReport]);

  const handleSaveApiKey = (nextKey: string, deepAnalysis: boolean) => {
    setApiKey(nextKey);
    saveStoredApiKey(nextKey);
    setSchoolProfile((prev) => ({ ...prev, deepAnalysis }));
  };

  const handleUploadDataset = (group: RespondentGroup, ds: ParsedSurveyDataset | null) => {
    setDatasets((prev) => ({ ...prev, [group]: ds }));
  };

  const handleUpdateColumnDomain = (
    group: RespondentGroup,
    columnName: string,
    domain: EvalDomain,
  ) => {
    setDatasets((prev) => {
      const target = prev[group];
      if (!target) return prev;
      return {
        ...prev,
        [group]: {
          ...target,
          columns: target.columns.map((c) =>
            c.columnName === columnName ? { ...c, domain } : c,
          ),
        },
      };
    });
  };

  const handleChangeBaseline = (domain: EvalDomain, value: number | undefined) => {
    setPreviousYearBaseline((prev) => {
      const next = { ...prev };
      if (value === undefined) {
        delete next[domain];
      } else {
        next[domain] = value;
      }
      void savePreviousYearBaseline(schoolProfile.schoolName, next);
      return next;
    });
  };

  const handleLoadDemoData = async () => {
    setLoadingDemo(true);
    try {
      const bundle = await generateDemoEvalBundle();
      setSchoolProfile((prev) => ({ ...bundle.schoolProfile, deepAnalysis: prev.deepAnalysis }));
      setPreviousYearBaseline(bundle.previousYearBaseline);
      setStaffRosterText(bundle.staffNames.join(', '));
      setDatasets(bundle.datasets);
      setDepartmentDocs(bundle.departmentDocs);
    } finally {
      setLoadingDemo(false);
    }
  };

  const handleRunLiveAnalysis = async (resetCheckpoint: boolean) => {
    const result = await runLiveGeminiPipeline({
      apiKey,
      schoolProfile,
      quantSummary,
      openEndedItems,
      departmentDocs,
      previousYearBaseline,
      resetCheckpoint,
    });
    if (result) {
      setStep('DASHBOARD');
      setActiveTab('QUANT');
    }
  };

  const handleRunDemoPreview = async () => {
    await runDemoPreview({
      schoolProfile,
      quantSummary,
      openEndedItems,
      departmentDocs,
    });
    setStep('DASHBOARD');
    setActiveTab('QUANT');
  };

  const handleTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') {
      return;
    }
    e.preventDefault();
    let nextIdx = idx;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % DASHBOARD_TABS.length;
    if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + DASHBOARD_TABS.length) % DASHBOARD_TABS.length;
    if (e.key === 'Home') nextIdx = 0;
    if (e.key === 'End') nextIdx = DASHBOARD_TABS.length - 1;
    setActiveTab(DASHBOARD_TABS[nextIdx].id);
    tabRefs.current[nextIdx]?.focus();
  };

  const handlePrintWorkshop = () => {
    setStep('DASHBOARD');
    setActiveTab('ACTION_PLAN');
    setTimeout(() => window.print(), 120);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F5F0] text-[#172033]">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200/90 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Brand */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#1B365D] text-white flex items-center justify-center font-extrabold text-sm shadow-xs shrink-0">
              EB
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-base font-extrabold tracking-tight text-[#1B365D] truncate">
                  EvalBridge
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-700">
                  <ShieldCheck className="w-3 h-3" />
                  Zero-PII
                </span>
              </div>
              <p className="text-[11px] text-slate-500 truncate">
                {schoolProfile.schoolName} · {schoolProfile.academicYear} 교육과정 평가 → {schoolProfile.nextAcademicYear} 개선안
              </p>
            </div>
          </div>

          {/* Step Switcher */}
          <nav aria-label="작업 단계" className="hidden md:flex items-center bg-slate-100 p-1 rounded-xl text-xs font-bold">
            <button
              type="button"
              onClick={() => setStep('IMPORT')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                step === 'IMPORT'
                  ? 'bg-white text-[#1B365D] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Step 1. 업로드·마스킹</span>
            </button>
            <button
              type="button"
              disabled={!report}
              onClick={() => setStep('DASHBOARD')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                step === 'DASHBOARD'
                  ? 'bg-white text-[#1B365D] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Step 2. 4-Tab 분석 대시보드</span>
            </button>
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-2 shrink-0">
            {report && step === 'DASHBOARD' && (
              <div className="hidden xl:block">
                <ExportToolbar
                  report={report}
                  compact
                  onRequestPrintWorkshop={handlePrintWorkshop}
                />
              </div>
            )}
            <button
              type="button"
              onClick={() => setApiKeyDialogOpen(true)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                apiKey
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100/70'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{apiKey ? 'API 키 연결됨' : 'API 키 설정'}</span>
            </button>
          </div>
        </div>

        {/* Mobile Step Bar */}
        <div className="md:hidden border-t border-slate-100 px-4 py-2 flex gap-2">
          <button
            type="button"
            onClick={() => setStep('IMPORT')}
            className={`flex-1 py-1.5 rounded-lg text-xs font-bold ${
              step === 'IMPORT' ? 'bg-[#1B365D] text-white' : 'bg-slate-100 text-slate-600'
            }`}
          >
            Step 1. 업로드
          </button>
          <button
            type="button"
            disabled={!report}
            onClick={() => setStep('DASHBOARD')}
            className={`flex-1 py-1.5 rounded-lg text-xs font-bold disabled:opacity-40 ${
              step === 'DASHBOARD' ? 'bg-[#1B365D] text-white' : 'bg-slate-100 text-slate-600'
            }`}
          >
            Step 2. 대시보드
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {step === 'IMPORT' || !report ? (
          <DataImportStep
            schoolProfile={schoolProfile}
            onChangeSchoolProfile={setSchoolProfile}
            datasets={datasets}
            onUploadDataset={handleUploadDataset}
            onUpdateColumnDomain={handleUpdateColumnDomain}
            departmentDocs={departmentDocs}
            onAddDepartmentDoc={(doc) => setDepartmentDocs((prev) => [...prev, doc])}
            onRemoveDepartmentDoc={(id) =>
              setDepartmentDocs((prev) => prev.filter((d) => d.id !== id))
            }
            previousYearBaseline={previousYearBaseline}
            onChangeBaseline={handleChangeBaseline}
            staffRosterText={staffRosterText}
            onChangeStaffRosterText={setStaffRosterText}
            quantSummary={quantSummary}
            openEndedCount={openEndedItems.length}
            piiAuditSummary={piiAuditSummary}
            apiKey={apiKey}
            onOpenApiKeyDialog={() => setApiKeyDialogOpen(true)}
            onLoadDemoData={handleLoadDemoData}
            loadingDemo={loadingDemo}
            progress={progress}
            isRunning={isRunning}
            onRunLiveAnalysis={handleRunLiveAnalysis}
            onRunDemoPreview={handleRunDemoPreview}
            onCancelAnalysis={cancelPipeline}
          />
        ) : (
          <div className="space-y-6">
            {/* Report Mode Status + Accessible 4-Tab Bar */}
            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden no-print">
              <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-200/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-full font-bold border ${
                      report.sourceMode === 'GEMINI_LIVE'
                        ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    {report.sourceMode === 'GEMINI_LIVE'
                      ? 'Gemini 3.5 Flash-Lite 3단계 실분석'
                      : '로컬 데모 분석 미리보기'}
                  </span>
                  <span className="text-slate-600">
                    {report.schoolProfile.schoolName} · {report.schoolProfile.academicYear}학년도 평가 ({report.quantSummary.totalRespondents}명 · 주관식 {report.openEndedClassifications.length}건 · 부서반성 {report.departmentDocNames.length}건)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setStep('IMPORT')}
                  className="text-[#1B365D] font-semibold hover:underline cursor-pointer"
                >
                  데이터 수정 / 재분석
                </button>
              </div>

              <div
                role="tablist"
                aria-label="교육과정 평가 대시보드 탭"
                className="flex overflow-x-auto px-2 sm:px-4"
              >
                {DASHBOARD_TABS.map((tab, idx) => {
                  const Icon = tab.icon;
                  const selected = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      ref={(el) => {
                        tabRefs.current[idx] = el;
                      }}
                      id={`tab-${tab.id}`}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      tabIndex={selected ? 0 : -1}
                      onClick={() => setActiveTab(tab.id)}
                      onKeyDown={(e) => handleTabKeyDown(e, idx)}
                      className={`flex-none inline-flex items-center gap-2 px-4 py-3.5 text-xs sm:text-sm font-bold whitespace-nowrap transition-colors cursor-pointer ${
                        selected ? 'text-[#1B365D]' : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="hidden sm:inline">{tab.label}</span>
                      <span className="sm:hidden">{tab.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active Tab Panels */}
            <div
              role="tabpanel"
              aria-labelledby={`tab-${activeTab}`}
              tabIndex={0}
              className="focus:outline-none"
            >
              {activeTab === 'QUANT' && <ThreePartyChartTab report={report} />}
              {activeTab === 'BLINDSPOT' && <BlindSpotInsightTab report={report} />}
              {activeTab === 'OPEN_ENDED' && <OpenEndedExplorerTab report={report} />}
              {activeTab === 'ACTION_PLAN' && (
                <NextYearPlanTab
                  report={report}
                  onUpdateActionPlan={updateActionPlan}
                  onUpdateWorkshopPrompts={updateWorkshopPrompts}
                />
              )}
            </div>
          </div>
        )}
      </main>

      <footer className="border-t border-slate-200/80 bg-white/60 py-4 px-6 text-center text-[11px] text-slate-500 no-print">
        EvalBridge · Zero-PII 클라이언트 비식별 · Gemini 3.5 Flash-Lite (1M Context + Code Execution) · KS X 6101 양방향 HWPX 엔진
      </footer>

      <ApiKeyDialog
        open={apiKeyDialogOpen}
        apiKey={apiKey}
        deepAnalysis={schoolProfile.deepAnalysis}
        onSave={handleSaveApiKey}
        onClose={() => setApiKeyDialogOpen(false)}
      />
    </div>
  );
}
