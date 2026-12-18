import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bot,
  ClipboardCheck,
  Compass,
  Cpu,
  KeyRound,
  MessageSquareText,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import { ApiKeyDialog } from './components/ApiKeyDialog';
import { CopilotDrawer } from './components/CopilotDrawer';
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
import { parseKeywordList } from './services/parsers/piiRedactor';
import {
  rebuildRowsWithMappings,
  resyncDatasetDomains,
} from './services/parsers/surveyCsvMapper';
import {
  loadAiProviderMode,
  loadAllSavedReports,
  loadApiKeyStorageMode,
  loadDraftSettings,
  loadLatestReport,
  loadLocalAiConfig,
  loadPreviousYearBaseline,
  loadStoredApiKey,
  loadStoredModelId,
  saveAiProviderMode,
  saveDraftSettings,
  saveLocalAiConfig,
  savePreviousYearBaseline,
  saveStoredApiKey,
  saveStoredModelId,
} from './services/storage/evalSessionDb';
import {
  DEFAULT_EVAL_DOMAINS,
  normalizeDomainList,
  type AiProviderMode,
  type ApiKeyStorageMode,
  type CurriculumEvalReport,
  type DepartmentReflectionDoc,
  type EvalDomain,
  type LocalAiConfig,
  type ParsedSurveyDataset,
  type RespondentGroup,
  type SchoolProfile,
  type SurveyColumnMapping,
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
  { id: 'ACTION_PLAN', label: '4. 차년도 과제 · PDCA', shortLabel: '개선안·PDCA', icon: ClipboardCheck },
];

const INITIAL_SCHOOL_PROFILE: SchoolProfile = {
  ...DEMO_SCHOOL_PROFILE,
  schoolName: '',
};

export default function App() {
  const [step, setStep] = useState<WorkspaceStep>('IMPORT');
  const [activeTab, setActiveTab] = useState<DashboardTab>('QUANT');
  const [apiKeyDialogOpen, setApiKeyDialogOpen] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);

  const [apiKey, setApiKey] = useState<string>(() => loadStoredApiKey());
  const [storageMode, setStorageMode] = useState<ApiKeyStorageMode>(() => loadApiKeyStorageMode());
  const [modelId, setModelId] = useState<string>(() => loadStoredModelId());
  const [aiProvider, setAiProvider] = useState<AiProviderMode>(() => loadAiProviderMode());
  const [localAiConfig, setLocalAiConfig] = useState<LocalAiConfig>(() => loadLocalAiConfig());

  const [schoolProfile, setSchoolProfile] = useState<SchoolProfile>(INITIAL_SCHOOL_PROFILE);
  const [activeDomains, setActiveDomains] = useState<string[]>([...DEFAULT_EVAL_DOMAINS]);
  const [datasets, setDatasets] = useState<Partial<Record<RespondentGroup, ParsedSurveyDataset | null>>>({});
  const [departmentDocs, setDepartmentDocs] = useState<DepartmentReflectionDoc[]>([]);
  const [previousYearBaseline, setPreviousYearBaseline] = useState<Partial<Record<EvalDomain, number>>>({});
  const [yoyReferenceReportId, setYoyReferenceReportId] = useState<string>('');
  const [kAnonymityThreshold, setKAnonymityThreshold] = useState<number>(5);
  const [archivedReports, setArchivedReports] = useState<CurriculumEvalReport[]>([]);

  const [staffRosterText, setStaffRosterText] = useState('');
  const [customBlocklistText, setCustomBlocklistText] = useState('');
  const [allowlistText, setAllowlistText] = useState('');
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [draftHydrated, setDraftHydrated] = useState(false);

  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const redactOptions = useMemo(
    () => ({
      staffNames: parseKeywordList(staffRosterText),
      customBlocklist: parseKeywordList(customBlocklistText),
      allowlist: parseKeywordList(allowlistText),
    }),
    [staffRosterText, customBlocklistText, allowlistText],
  );

  const yoyReferenceReport = useMemo(
    () => archivedReports.find((r) => r.id === yoyReferenceReportId) ?? null,
    [archivedReports, yoyReferenceReportId],
  );

  const {
    quantSummary,
    openEndedItems,
    piiAuditSummary,
    redactedDepartmentDocs,
  } = useSurveyStats(
    datasets,
    redactOptions,
    previousYearBaseline,
    activeDomains,
    departmentDocs,
    {
      kAnonymityThreshold,
      yoyReferenceReport,
    },
  );

  const {
    report,
    setReport,
    savedReports,
    progress,
    isRunning,
    runLiveGeminiPipeline,
    rerunFromStage2,
    rerunStage3Only,
    runDemoPreview,
    cancelPipeline,
    updateExecutiveSummary,
    updateBlindSpots,
    updateSwotAnalysis,
    updateOpenEndedClassifications,
    updateActionPlan,
    updateWorkshopPrompts,
    updateWorkshopConsensus,
    mergeConsensusToActionPlan,
    selectSavedReport,
    removeSavedReport,
    importReportJson,
  } = useEvalPipeline(null);

  // Restore last saved report, full archive list, and non-sensitive draft settings on startup
  useEffect(() => {
    void (async () => {
      const [saved, allReports, draft] = await Promise.all([
        loadLatestReport(),
        loadAllSavedReports(),
        loadDraftSettings(),
      ]);
      setArchivedReports(allReports);
      if (draft) {
        setSchoolProfile(draft.schoolProfile);
        setActiveDomains(normalizeDomainList(draft.activeDomains));
        setAllowlistText(draft.allowlistText);
        setKAnonymityThreshold(draft.kAnonymityThreshold || 5);
      }
      if (saved) {
        setReport(saved);
        if (!draft) {
          setSchoolProfile(saved.schoolProfile);
          if (saved.activeDomains && saved.activeDomains.length > 0) {
            setActiveDomains(normalizeDomainList(saved.activeDomains));
          }
        }
      }
      setDraftHydrated(true);
    })();
  }, [setReport]);

  // Refresh full archive reports whenever savedReports list updates
  useEffect(() => {
    void loadAllSavedReports().then(setArchivedReports);
  }, [savedReports]);

  // Auto-save non-sensitive workspace preferences (schoolProfile, domains, allowlist, k-anonymity)
  useEffect(() => {
    if (!draftHydrated) return;
    void saveDraftSettings({
      schoolProfile,
      activeDomains,
      allowlistText,
      kAnonymityThreshold,
      updatedAt: new Date().toISOString(),
    });
  }, [draftHydrated, schoolProfile, activeDomains, allowlistText, kAnonymityThreshold]);

  // Auto-load saved previous-year baseline whenever schoolName changes
  useEffect(() => {
    let active = true;
    const key = schoolProfile.schoolName.trim();
    if (!key) return;
    void (async () => {
      const stored = await loadPreviousYearBaseline(key);
      if (active && Object.keys(stored).length > 0) {
        setPreviousYearBaseline((prev) => (Object.keys(prev).length === 0 ? stored : prev));
      }
    })();
    return () => {
      active = false;
    };
  }, [schoolProfile.schoolName]);

  const handleSaveAiSettings = (params: {
    apiKey: string;
    storageMode: ApiKeyStorageMode;
    modelId: string;
    deepAnalysis: boolean;
    aiProvider: AiProviderMode;
    localAiConfig: LocalAiConfig;
  }) => {
    setApiKey(params.apiKey);
    setStorageMode(params.storageMode);
    setModelId(params.modelId);
    setAiProvider(params.aiProvider);
    setLocalAiConfig(params.localAiConfig);

    saveStoredApiKey(params.apiKey, params.storageMode);
    saveStoredModelId(params.modelId);
    saveAiProviderMode(params.aiProvider);
    saveLocalAiConfig(params.localAiConfig);

    setSchoolProfile((prev) => ({
      ...prev,
      deepAnalysis: params.deepAnalysis,
      modelId: params.modelId,
      aiProvider: params.aiProvider,
    }));
  };

  // Auto-resync uploaded datasets when activeDomains changes (prevents orphaned domains!)
  const handleChangeActiveDomains = (next: string[]) => {
    const normalized = normalizeDomainList(next);
    setActiveDomains(normalized);
    setDatasets((prev) => {
      const updated: Partial<Record<RespondentGroup, ParsedSurveyDataset | null>> = {};
      for (const g of ['STUDENT', 'PARENT', 'TEACHER'] as RespondentGroup[]) {
        const ds = prev[g];
        updated[g] = ds ? resyncDatasetDomains(ds, normalized) : ds;
      }
      return updated;
    });
  };

  const handleUploadDataset = (group: RespondentGroup, ds: ParsedSurveyDataset | null) => {
    setDatasets((prev) => ({ ...prev, [group]: ds }));
  };

  const handleUpdateColumnMapping = (
    group: RespondentGroup,
    columnName: string,
    patch: Partial<Pick<SurveyColumnMapping, 'kind' | 'domain' | 'reverseScored' | 'scaleMax'>>,
  ) => {
    setDatasets((prev) => {
      const target = prev[group];
      if (!target) return prev;
      const updatedColumns = target.columns.map((c) =>
        c.columnName === columnName ? { ...c, ...patch } : c,
      );
      const rebuilt = rebuildRowsWithMappings(target, updatedColumns);
      return {
        ...prev,
        [group]: rebuilt,
      };
    });
  };

  const handleUpdateDepartmentDoc = (id: string, patch: Partial<DepartmentReflectionDoc>) => {
    setDepartmentDocs((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  };

  const handleTogglePdfMultimodal = (id: string, allow: boolean) => {
    setDepartmentDocs((prev) =>
      prev.map((d) =>
        d.id === id
          ? {
              ...d,
              allowMultimodalUpload: allow,
              redactedText: allow
                ? `[스캔 PDF 멀티모달 전송 동의 완료: ${d.fileName}]`
                : `[스캔 PDF 미전송 보류: ${d.fileName}]`,
            }
          : d,
      ),
    );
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
      setSchoolProfile((prev) => ({
        ...bundle.schoolProfile,
        deepAnalysis: prev.deepAnalysis,
        modelId,
        aiProvider,
      }));
      setActiveDomains([...DEFAULT_EVAL_DOMAINS]);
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
      modelId,
      aiProvider,
      localAiConfig,
      schoolProfile: { ...schoolProfile, customDomains: activeDomains, modelId, aiProvider },
      activeDomains,
      quantSummary,
      openEndedItems,
      departmentDocs: redactedDepartmentDocs,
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
      schoolProfile: { ...schoolProfile, customDomains: activeDomains, modelId, aiProvider },
      activeDomains,
      quantSummary,
      openEndedItems,
      departmentDocs: redactedDepartmentDocs,
    });
    setStep('DASHBOARD');
    setActiveTab('QUANT');
  };

  const handleRerunFromStage2 = async () => {
    await rerunFromStage2({
      apiKey,
      modelId,
      aiProvider,
      localAiConfig,
      departmentDocs: redactedDepartmentDocs,
      previousYearBaseline,
    });
  };

  const handleRerunStage3Only = async () => {
    await rerunStage3Only({
      apiKey,
      modelId,
      aiProvider,
      localAiConfig,
    });
  };

  const handleOpenSavedReport = async (id: string) => {
    const loaded = await selectSavedReport(id);
    if (loaded) {
      setSchoolProfile(loaded.schoolProfile);
      if (loaded.activeDomains) {
        setActiveDomains(normalizeDomainList(loaded.activeDomains));
      }
      setStep('DASHBOARD');
      setActiveTab('QUANT');
    }
  };

  const handleImportProjectJson = async (jsonText: string) => {
    const imported = await importReportJson(jsonText);
    setSchoolProfile(imported.schoolProfile);
    if (imported.activeDomains) {
      setActiveDomains(normalizeDomainList(imported.activeDomains));
    }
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

  const canRerunAi = aiProvider === 'LOCAL_OLLAMA' || Boolean(apiKey);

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
                  Zero-PII v2.0
                </span>
              </div>
              <p className="text-[11px] text-slate-500 truncate">
                {schoolProfile.schoolName.trim()
                  ? `${schoolProfile.schoolName.trim()} (${schoolProfile.schoolLevel}) · `
                  : ''}
                {schoolProfile.academicYear} 평가 → {schoolProfile.nextAcademicYear} 개선안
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
              <span>Step 2. 분석·PDCA 대시보드</span>
            </button>
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-2 shrink-0">
            {report && step === 'DASHBOARD' && (
              <>
                <div className="hidden xl:block">
                  <ExportToolbar
                    report={report}
                    compact
                    onRequestPrintWorkshop={handlePrintWorkshop}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setCopilotOpen((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    copilotOpen
                      ? 'bg-[#1B365D] text-white border-[#1B365D]'
                      : 'bg-indigo-50 border-indigo-200 text-indigo-800 hover:bg-indigo-100/70'
                  }`}
                >
                  <Bot className="w-3.5 h-3.5" />
                  <span>Copilot Q&A</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setApiKeyDialogOpen(true)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                aiProvider === 'LOCAL_OLLAMA' || apiKey
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100/70'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {aiProvider === 'LOCAL_OLLAMA' ? (
                <>
                  <Cpu className="w-3.5 h-3.5" />
                  <span>로컬 Ollama</span>
                </>
              ) : (
                <>
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>
                    {apiKey
                      ? storageMode === 'SESSION'
                        ? 'API 키 (세션)'
                        : 'API 키 연결됨'
                      : 'AI 엔진 설정'}
                  </span>
                </>
              )}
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
            activeDomains={activeDomains}
            onChangeActiveDomains={handleChangeActiveDomains}
            datasets={datasets}
            onUploadDataset={handleUploadDataset}
            onUpdateColumnMapping={handleUpdateColumnMapping}
            departmentDocs={redactedDepartmentDocs}
            onAddDepartmentDoc={(doc) => setDepartmentDocs((prev) => [...prev, doc])}
            onUpdateDepartmentDoc={handleUpdateDepartmentDoc}
            onRemoveDepartmentDoc={(id) =>
              setDepartmentDocs((prev) => prev.filter((d) => d.id !== id))
            }
            onTogglePdfMultimodal={handleTogglePdfMultimodal}
            previousYearBaseline={previousYearBaseline}
            onChangeBaseline={handleChangeBaseline}
            yoyReferenceReportId={yoyReferenceReportId}
            onChangeYoyReferenceReportId={setYoyReferenceReportId}
            kAnonymityThreshold={kAnonymityThreshold}
            onChangeKAnonymityThreshold={setKAnonymityThreshold}
            staffRosterText={staffRosterText}
            onChangeStaffRosterText={setStaffRosterText}
            customBlocklistText={customBlocklistText}
            onChangeCustomBlocklistText={setCustomBlocklistText}
            allowlistText={allowlistText}
            onChangeAllowlistText={setAllowlistText}
            redactOptions={redactOptions}
            quantSummary={quantSummary}
            openEndedCount={openEndedItems.length}
            piiAuditSummary={piiAuditSummary}
            apiKey={apiKey}
            storageMode={storageMode}
            modelId={modelId}
            aiProvider={aiProvider}
            localAiConfig={localAiConfig}
            onOpenApiKeyDialog={() => setApiKeyDialogOpen(true)}
            onLoadDemoData={handleLoadDemoData}
            loadingDemo={loadingDemo}
            progress={progress}
            isRunning={isRunning}
            onRunLiveAnalysis={handleRunLiveAnalysis}
            onRunDemoPreview={handleRunDemoPreview}
            onCancelAnalysis={cancelPipeline}
            savedReports={savedReports}
            onOpenSavedReport={handleOpenSavedReport}
            onDeleteSavedReport={removeSavedReport}
            onImportProjectJson={handleImportProjectJson}
          />
        ) : (
          <div className="space-y-6">
            {/* Live Partial Re-run Progress Strip on Dashboard */}
            {isRunning && (
              <div className="rounded-xl bg-sky-50 border border-sky-200 px-4 py-3 text-xs text-[#1B365D] flex items-center justify-between gap-2 no-print">
                <span className="font-semibold">{progress.message}</span>
                <button
                  type="button"
                  onClick={cancelPipeline}
                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-slate-700 cursor-pointer"
                >
                  중단
                </button>
              </div>
            )}

            {/* Report Mode Status + Accessible 4-Tab Bar */}
            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden no-print">
              <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-200/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-full font-bold border ${
                      report.sourceMode === 'GEMINI_LIVE'
                        ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                        : report.sourceMode === 'LOCAL_AI'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    {report.sourceMode === 'GEMINI_LIVE'
                      ? `${report.schoolProfile.modelId || 'Gemini'} 3단계 실분석`
                      : report.sourceMode === 'LOCAL_AI'
                        ? `로컬 Ollama (${report.schoolProfile.modelId}) 분석`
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
                  데이터 수정 / 아카이브 전환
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
              {activeTab === 'QUANT' && (
                <ThreePartyChartTab report={report} archivedReports={archivedReports} />
              )}
              {activeTab === 'BLINDSPOT' && (
                <BlindSpotInsightTab
                  report={report}
                  onUpdateExecutiveSummary={updateExecutiveSummary}
                  onUpdateBlindSpots={updateBlindSpots}
                  onUpdateSwotAnalysis={updateSwotAnalysis}
                  onRerunStage3Only={handleRerunStage3Only}
                  canRerunAi={canRerunAi}
                  isRunning={isRunning}
                />
              )}
              {activeTab === 'OPEN_ENDED' && (
                <OpenEndedExplorerTab
                  report={report}
                  onUpdateClassifications={updateOpenEndedClassifications}
                  onRerunFromStage2={handleRerunFromStage2}
                  canRerunAi={canRerunAi}
                  isRunning={isRunning}
                />
              )}
              {activeTab === 'ACTION_PLAN' && (
                <NextYearPlanTab
                  report={report}
                  onUpdateActionPlan={updateActionPlan}
                  onUpdateWorkshopPrompts={updateWorkshopPrompts}
                  onUpdateWorkshopConsensus={updateWorkshopConsensus}
                  onMergeConsensusToActionPlan={mergeConsensusToActionPlan}
                  onRerunStage3Only={handleRerunStage3Only}
                  canRerunAi={canRerunAi}
                  isRunning={isRunning}
                />
              )}
            </div>
          </div>
        )}
      </main>

      <footer className="border-t border-slate-200/80 bg-white/60 py-4 px-6 text-center text-[11px] text-slate-500 no-print">
        EvalBridge v2.0 · Zero-PII(CSV·다중시트 XLSX·HWPX·PDF 로컬OCR/멀티모달) · Welch's t-검정·교차분석 · HWPX(보고서/발제지/가정통신문/양식패치)·PPTX·차년도 설문 설계 · Eval Copilot
      </footer>

      <ApiKeyDialog
        open={apiKeyDialogOpen}
        apiKey={apiKey}
        storageMode={storageMode}
        modelId={modelId}
        deepAnalysis={schoolProfile.deepAnalysis}
        aiProvider={aiProvider}
        localAiConfig={localAiConfig}
        onSave={handleSaveAiSettings}
        onClose={() => setApiKeyDialogOpen(false)}
      />

      {report && (
        <CopilotDrawer
          open={copilotOpen}
          onClose={() => setCopilotOpen(false)}
          report={report}
          apiKey={apiKey}
          modelId={modelId}
          aiProvider={aiProvider}
          localAiConfig={localAiConfig}
        />
      )}
    </div>
  );
}
