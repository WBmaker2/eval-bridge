import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Code2,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  GitMerge,
  MessageSquareText,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import {
  buildGoogleFormsAppsScript,
  buildNextYearSurveyCsv,
  buildNextYearSurveyHwpxBlob,
  generateNextYearSurveyBlueprint,
} from '../../services/export/surveyDesigner';
import {
  buildStarterHwpxTemplateBlob,
  inspectHwpxTemplatePlaceholders,
  patchHwpxTemplateWithReport,
  SUPPORTED_HWPX_PLACEHOLDERS,
} from '../../services/hwpx/hwpxTemplatePatcher';
import { MIMETYPE_CONTENT } from '../../services/hwpx/templates/containerXml';
import {
  DEFAULT_EVAL_DOMAINS,
  normalizeDomainList,
  type CurriculumEvalReport,
  type EvalDomain,
  type NextYearActionItem,
  type WorkshopConsensusEntry,
  type WorkshopDiscussionPrompt,
} from '../../types/evalBridge';
import { ExportToolbar, triggerDownload } from '../ExportToolbar';

interface NextYearPlanTabProps {
  report: CurriculumEvalReport;
  onUpdateActionPlan: (next: NextYearActionItem[]) => void;
  onUpdateWorkshopPrompts: (next: WorkshopDiscussionPrompt[]) => void;
  onUpdateWorkshopConsensus?: (next: WorkshopConsensusEntry[]) => void;
  onMergeConsensusToActionPlan?: () => void;
  onRerunStage3Only?: () => Promise<void>;
  canRerunAi?: boolean;
  isRunning?: boolean;
}

const PRIORITY_STYLE: Record<NextYearActionItem['priority'], string> = {
  P1: 'bg-red-100 text-red-700 border-red-200',
  P2: 'bg-amber-100 text-amber-800 border-amber-200',
  P3: 'bg-slate-100 text-slate-700 border-slate-200',
};

export function NextYearPlanTab({
  report,
  onUpdateActionPlan,
  onUpdateWorkshopPrompts,
  onUpdateWorkshopConsensus,
  onMergeConsensusToActionPlan,
  onRerunStage3Only,
  canRerunAi = false,
  isRunning = false,
}: NextYearPlanTabProps) {
  const { schoolProfile, quantSummary, nextYearActionPlan, workshopDiscussionPrompts } = report;
  const workshopConsensus = report.workshopConsensus ?? [];

  const activeDomains = useMemo(
    () =>
      normalizeDomainList(
        report.activeDomains ?? report.schoolProfile.customDomains ?? [...DEFAULT_EVAL_DOMAINS],
      ),
    [report.activeDomains, report.schoolProfile.customDomains],
  );

  // School HWPX Template Patcher state
  const [templateStatus, setTemplateStatus] = useState<{
    fileName: string;
    detected: string[];
    replaced?: string[];
    error?: string;
  } | null>(null);
  const [templateFileBuf, setTemplateFileBuf] = useState<ArrayBuffer | null>(null);
  const [patching, setPatching] = useState(false);

  // Next-year Survey Designer blueprint (memoized from live report)
  const surveyBlueprint = useMemo(() => generateNextYearSurveyBlueprint(report), [report]);
  const [showSurveyPreview, setShowSurveyPreview] = useState(false);

  const safeSchool = schoolProfile.schoolName.replace(/[/\\?%*:|"<>]/g, '_');

  const updateActionField = <K extends keyof NextYearActionItem>(
    id: string,
    field: K,
    value: NextYearActionItem[K],
  ) => {
    onUpdateActionPlan(
      nextYearActionPlan.map((item) => (item.id === id ? { ...item, [field]: value } : item)),
    );
  };

  const addActionItem = () => {
    const newItem: NextYearActionItem = {
      id: `ACT-${nextYearActionPlan.length + 1}`,
      priority: 'P2',
      domain: activeDomains[0] ?? '수업·평가',
      currentIssue: '현행 문제점을 입력하세요.',
      nextYearGoal: `${schoolProfile.nextAcademicYear}학년도 개선 목표를 입력하세요.`,
      actionItems: ['구체적 추진 방안을 입력하세요.'],
      ownerDepartment: '교무기획부',
      budgetHint: '기존 운영비 활용',
      timeline: `${schoolProfile.nextAcademicYear}. 3월 ~ 상시`,
      successMetric: '만족도 4.0점 이상 및 격차 0.4 미만',
    };
    onUpdateActionPlan([...nextYearActionPlan, newItem]);
  };

  const deleteActionItem = (id: string) => {
    onUpdateActionPlan(nextYearActionPlan.filter((item) => item.id !== id));
  };

  const updatePromptField = <K extends keyof WorkshopDiscussionPrompt>(
    id: string,
    field: K,
    value: WorkshopDiscussionPrompt[K],
  ) => {
    onUpdateWorkshopPrompts(
      workshopDiscussionPrompts.map((p) => (p.id === id ? { ...p, [field]: value } : p)),
    );
  };

  // Consensus handlers
  const addConsensusEntry = () => {
    if (!onUpdateWorkshopConsensus) return;
    const nextIdx = workshopConsensus.length + 1;
    onUpdateWorkshopConsensus([
      ...workshopConsensus,
      {
        id: `CON-${Date.now()}`,
        groupLabel: `${nextIdx}분임`,
        relatedDomain: activeDomains[0] ?? '수업·평가',
        whatToChange: '',
        whatToDrop: '',
        ownerDepartment: '교무기획부',
        timeline: `${schoolProfile.nextAcademicYear}. 3월~`,
        mergedToPlan: false,
      },
    ]);
  };

  const updateConsensusField = <K extends keyof WorkshopConsensusEntry>(
    id: string,
    field: K,
    value: WorkshopConsensusEntry[K],
  ) => {
    if (!onUpdateWorkshopConsensus) return;
    onUpdateWorkshopConsensus(
      workshopConsensus.map((c) => (c.id === id ? { ...c, [field]: value, mergedToPlan: false } : c)),
    );
  };

  const deleteConsensusEntry = (id: string) => {
    if (!onUpdateWorkshopConsensus) return;
    onUpdateWorkshopConsensus(workshopConsensus.filter((c) => c.id !== id));
  };

  // School HWPX Template handlers
  const handleSelectHwpxTemplate = async (file: File | undefined) => {
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const detected = await inspectHwpxTemplatePlaceholders(buf);
      setTemplateFileBuf(buf);
      setTemplateStatus({ fileName: file.name, detected });
    } catch (err) {
      setTemplateStatus({
        fileName: file.name,
        detected: [],
        error: err instanceof Error ? err.message : 'HWPX 양식을 읽지 못했습니다.',
      });
    }
  };

  const handleRunTemplatePatch = async () => {
    if (!templateFileBuf || !templateStatus) return;
    setPatching(true);
    try {
      const { bytes, replacedTokens } = await patchHwpxTemplateWithReport(templateFileBuf, report);
      setTemplateStatus((prev) => (prev ? { ...prev, replaced: replacedTokens, error: undefined } : prev));
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: MIMETYPE_CONTENT });
      triggerDownload(
        blob,
        `${schoolProfile.academicYear}_${safeSchool}_자체양식_완성본.hwpx`,
      );
    } catch (err) {
      setTemplateStatus((prev) =>
        prev ? { ...prev, error: err instanceof Error ? err.message : '양식 패치 실패' } : prev,
      );
    } finally {
      setPatching(false);
    }
  };

  const handleDownloadStarterTemplate = async () => {
    const blob = await buildStarterHwpxTemplateBlob();
    triggerDownload(blob, `EvalBridge_학교자체양식_견본템플릿.hwpx`);
  };

  // Next-year Survey Designer downloads
  const handleDownloadSurveyHwpx = async () => {
    const blob = await buildNextYearSurveyHwpxBlob(surveyBlueprint);
    triggerDownload(blob, `${schoolProfile.nextAcademicYear}_${safeSchool}_차년도3주체설문지초안.hwpx`);
  };

  const handleDownloadSurveyCsv = () => {
    const csv = buildNextYearSurveyCsv(surveyBlueprint);
    triggerDownload(
      new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
      `${schoolProfile.nextAcademicYear}_${safeSchool}_차년도설문문항.csv`,
    );
  };

  const handleDownloadAppsScript = () => {
    const gs = buildGoogleFormsAppsScript(surveyBlueprint);
    triggerDownload(
      new Blob([gs], { type: 'text/plain;charset=utf-8;' }),
      `${schoolProfile.nextAcademicYear}_${safeSchool}_구글폼자동생성.gs`,
    );
  };

  // Bidirectional TOP 3 (includes both Demand Blind Spot & Teacher Burnout)
  const top3BlindDomains = [...quantSummary.domainScores]
    .sort((a, b) => Math.max(b.gapMax, Math.abs(b.gapMin)) - Math.max(a.gapMax, Math.abs(a.gapMin)))
    .slice(0, 3);

  const unmergedConsensusCount = workshopConsensus.filter(
    (c) => !c.mergedToPlan && c.whatToChange.trim().length > 0,
  ).length;

  return (
    <div className="space-y-8">
      {/* Export Control Banner */}
      <section className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs space-y-3 no-print">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-slate-900">
              보고서·발표 PPTX·가정통신문·통합 엑셀 원클릭 출력 스튜디오
            </h3>
            <p className="text-xs text-slate-500">
              아래 과제·발제 질문을 수정하면 자동 저장되며, HWPX(모던형/공문서형)·발표 PPTX·학부모 환류 가정통신문·부서별 ZIP·통합 XLSX에 즉시 반영됩니다.
            </p>
          </div>
          {onRerunStage3Only && canRerunAi && (
            <button
              type="button"
              disabled={isRunning}
              onClick={() => void onRerunStage3Only()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#1B365D] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRunning ? 'animate-spin' : ''}`} />
              <span>{isRunning ? '재생성 중...' : 'Stage 3 과제·발제지 재생성'}</span>
            </button>
          )}
        </div>
        <ExportToolbar report={report} />
      </section>

      {/* Part 1: Editable Next-Year Action Plan Matrix */}
      <section className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs space-y-4 print-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-[#1B365D]" />
            <h3 className="text-base font-bold text-slate-900">
              {schoolProfile.nextAcademicYear}학년도 학교교육계획 반영 중점 개선 과제 매트릭스 ({nextYearActionPlan.length}건)
            </h3>
          </div>
          <button
            type="button"
            onClick={addActionItem}
            className="no-print inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>개선 과제 추가</span>
          </button>
        </div>

        <div className="space-y-4">
          {nextYearActionPlan.map((act) => (
            <div
              key={act.id}
              className="rounded-xl border border-slate-200 p-4 space-y-3 bg-slate-50/40 print-break-inside-avoid"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label={`${act.id} 우선순위`}
                    value={act.priority}
                    onChange={(e) =>
                      updateActionField(
                        act.id,
                        'priority',
                        e.target.value as NextYearActionItem['priority'],
                      )
                    }
                    className={`rounded-lg border px-2 py-1 text-xs font-bold ${PRIORITY_STYLE[act.priority]}`}
                  >
                    <option value="P1">P1 (최우선)</option>
                    <option value="P2">P2 (중점)</option>
                    <option value="P3">P3 (지속)</option>
                  </select>

                  <select
                    aria-label={`${act.id} 영역`}
                    value={act.domain}
                    onChange={(e) =>
                      updateActionField(act.id, 'domain', e.target.value as EvalDomain)
                    }
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-[#1B365D]"
                  >
                    {activeDomains.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => deleteActionItem(act.id)}
                  aria-label={`${act.id} 삭제`}
                  className="no-print text-slate-400 hover:text-red-600 p-1 rounded cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">
                    현행 문제점 (평가 근거)
                  </label>
                  <textarea
                    rows={2}
                    value={act.currentIssue}
                    onChange={(e) => updateActionField(act.id, 'currentIssue', e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1B365D]/20"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">
                    차년도 목표 (SMART)
                  </label>
                  <textarea
                    rows={2}
                    value={act.nextYearGoal}
                    onChange={(e) => updateActionField(act.id, 'nextYearGoal', e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1B365D]/20"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">
                  세부 추진 방안 (줄바꿈으로 항목 구분)
                </label>
                <textarea
                  rows={3}
                  value={act.actionItems.join('\n')}
                  onChange={(e) =>
                    updateActionField(
                      act.id,
                      'actionItems',
                      e.target.value.split('\n').filter((line) => line.trim().length > 0),
                    )
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#1B365D]/20"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">담당 부서</label>
                  <input
                    type="text"
                    value={act.ownerDepartment}
                    onChange={(e) => updateActionField(act.id, 'ownerDepartment', e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">추진 시기</label>
                  <input
                    type="text"
                    value={act.timeline}
                    onChange={(e) => updateActionField(act.id, 'timeline', e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">예산·자원 메모</label>
                  <input
                    type="text"
                    value={act.budgetHint}
                    onChange={(e) => updateActionField(act.id, 'budgetHint', e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">성과 검증 지표</label>
                  <input
                    type="text"
                    value={act.successMetric}
                    onChange={(e) => updateActionField(act.id, 'successMetric', e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Part 2: Staff Curriculum Workshop Handout */}
      <section className="rounded-2xl bg-white border border-slate-200/90 p-6 shadow-xs space-y-5 print-page-break print-card">
        <div className="border-b-2 border-[#1B365D] pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1B365D] mb-1">
              <MessageSquareText className="w-4 h-4" />
              <span>연말 교직원 교육과정 대토론회 배부용 발제지 (A4 인쇄 최적화)</span>
            </div>
            <h3 className="text-lg font-extrabold text-slate-900 tracking-tight">
              {schoolProfile.nextAcademicYear}학년도 교육과정 수립을 위한 교직원 대토론회 발제지
            </h3>
          </div>
          <div className="text-xs text-slate-600 font-medium">
            {schoolProfile.schoolName} · 분임: ( &nbsp;&nbsp;&nbsp;&nbsp; )분임
          </div>
        </div>

        <div className="space-y-2">
          <h4 className="text-xs font-bold text-[#1B365D] uppercase tracking-wider">
            1. 우리 학교 3주체 양방향 인식 괴리(Blind Spot · 교직원 소진) TOP 3 핵심 수치
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {top3BlindDomains.map((d, idx) => {
              const isBurnout = d.isTeacherBurnoutGap && !d.isBlindSpot;
              return (
                <div
                  key={d.domain}
                  className={`rounded-xl border p-3.5 space-y-1.5 ${
                    d.isBlindSpot
                      ? 'border-red-200 bg-red-50/40'
                      : isBurnout
                        ? 'border-violet-200 bg-violet-50/50'
                        : 'border-slate-200 bg-slate-50/60'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-slate-900">
                      {idx + 1}위 · {d.domain}
                    </span>
                    <span className={`tabular-nums ${isBurnout ? 'text-violet-700' : 'text-red-700'}`}>
                      {isBurnout ? `소진 ${d.gapMin.toFixed(2)}` : `Gap +${d.gapMax.toFixed(2)}`}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-700 tabular-nums flex items-center justify-between">
                    <span>교직원 {d.teacher?.mean.toFixed(2) ?? '-'}</span>
                    <span>학생 {d.student?.mean.toFixed(2) ?? '-'}</span>
                    <span>학부모 {d.parent?.mean.toFixed(2) ?? '-'}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-3">
          <h4 className="text-xs font-bold text-[#1B365D] uppercase tracking-wider">
            2. 분임별 집중 토의 안건 및 발제 질문 ({workshopDiscussionPrompts.length}개)
          </h4>

          <div className="space-y-3">
            {workshopDiscussionPrompts.map((prompt, idx) => (
              <div
                key={prompt.id}
                className="rounded-xl border border-slate-200 p-4 space-y-2.5 print-break-inside-avoid"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded-md bg-[#1B365D] text-white text-xs font-bold">
                    안건 {idx + 1}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-semibold">
                    {prompt.relatedDomain}
                  </span>
                  <input
                    type="text"
                    aria-label={`안건 ${idx + 1} 제목`}
                    value={prompt.agendaTitle}
                    onChange={(e) => updatePromptField(prompt.id, 'agendaTitle', e.target.value)}
                    className="flex-1 min-w-[200px] text-sm font-bold text-slate-900 bg-transparent border-b border-transparent hover:border-slate-300 focus:border-[#1B365D] focus:outline-none py-0.5"
                  />
                </div>

                <p className="text-xs text-slate-600 bg-slate-50 rounded-lg px-3 py-2 border border-slate-100">
                  <strong className="text-slate-800">근거 수치:</strong> {prompt.backgroundStat}
                </p>

                <div className="space-y-1.5">
                  {prompt.guidingQuestions.map((q, qIdx) => (
                    <div key={qIdx} className="flex items-start gap-2 text-xs">
                      <span className="font-bold text-[#1B365D] mt-1 shrink-0">Q{qIdx + 1}.</span>
                      <input
                        type="text"
                        value={q}
                        onChange={(e) => {
                          const nextQs = [...prompt.guidingQuestions];
                          nextQs[qIdx] = e.target.value;
                          updatePromptField(prompt.id, 'guidingQuestions', nextQs);
                        }}
                        className="flex-1 rounded-lg border border-transparent hover:border-slate-200 focus:border-[#1B365D] focus:bg-white bg-transparent px-2 py-1 text-slate-800 focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="pt-2 print-break-inside-avoid">
          <h4 className="text-xs font-bold text-[#1B365D] uppercase tracking-wider mb-2">
            3. 분임 협의 합의안 기록란 (인쇄용)
          </h4>
          <div className="grid grid-cols-3 border border-slate-300 rounded-xl overflow-hidden text-xs">
            <div className="bg-slate-50 font-bold text-slate-700 p-2.5 border-b border-r border-slate-300 text-center">
              무엇을 바꿀 것인가 (개선안)
            </div>
            <div className="bg-slate-50 font-bold text-slate-700 p-2.5 border-b border-r border-slate-300 text-center">
              무엇을 덜어낼 것인가 (업무 경감)
            </div>
            <div className="bg-slate-50 font-bold text-slate-700 p-2.5 border-b border-slate-300 text-center">
              담당 부서 / 시기
            </div>
            <div className="h-24 border-r border-slate-300 p-2" />
            <div className="h-24 border-r border-slate-300 p-2" />
            <div className="h-24 p-2" />
          </div>
        </div>
      </section>

      {/* Part 3: Live Workshop Group Consensus Collector & Merger */}
      {onUpdateWorkshopConsensus && onMergeConsensusToActionPlan && (
        <section className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs space-y-4 no-print">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#1B365D]" />
                <h3 className="text-sm font-bold text-slate-900">
                  대토론회 분임 합의안 수합 & 개선 과제 자동 병합 (PDCA Act)
                </h3>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                워크숍 당일 분임별 합의 내용("무엇을 바꿀까 / 무엇을 덜어낼까")을 입력하면 위 차년도 개선 과제 매트릭스에 원클릭 병합됩니다.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={addConsensusEntry}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                분임 합의 추가
              </button>
              <button
                type="button"
                disabled={unmergedConsensusCount === 0}
                onClick={onMergeConsensusToActionPlan}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#1B365D] text-white text-xs font-bold hover:bg-[#142947] disabled:opacity-40 cursor-pointer"
              >
                <GitMerge className="w-3.5 h-3.5" />
                <span>미병합 {unmergedConsensusCount}건 → 개선 과제 자동 병합</span>
              </button>
            </div>
          </div>

          {workshopConsensus.length === 0 ? (
            <p className="text-xs text-slate-400 bg-slate-50 rounded-xl p-3.5 border border-dashed border-slate-200">
              아직 입력된 분임 합의안이 없습니다. 워크숍 진행 시 '분임 합의 추가' 버튼을 눌러 각 분임의 제안을 기록하세요.
            </p>
          ) : (
            <div className="space-y-2.5">
              {workshopConsensus.map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 grid grid-cols-1 lg:grid-cols-12 gap-2 items-center text-xs"
                >
                  <div className="lg:col-span-2 flex items-center gap-1.5">
                    <input
                      type="text"
                      value={c.groupLabel}
                      onChange={(e) => updateConsensusField(c.id, 'groupLabel', e.target.value)}
                      className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 font-bold text-slate-800"
                    />
                    <select
                      value={c.relatedDomain}
                      onChange={(e) => updateConsensusField(c.id, 'relatedDomain', e.target.value)}
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-1.5 py-1 text-[11px] font-semibold"
                    >
                      {activeDomains.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  <input
                    type="text"
                    value={c.whatToChange}
                    onChange={(e) => updateConsensusField(c.id, 'whatToChange', e.target.value)}
                    placeholder="무엇을 바꿀 것인가 (개선 합의안)"
                    className="lg:col-span-4 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                  />
                  <input
                    type="text"
                    value={c.whatToDrop}
                    onChange={(e) => updateConsensusField(c.id, 'whatToDrop', e.target.value)}
                    placeholder="무엇을 덜어낼 것인가 (업무 경감)"
                    className="lg:col-span-3 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                  />
                  <input
                    type="text"
                    value={c.ownerDepartment}
                    onChange={(e) => updateConsensusField(c.id, 'ownerDepartment', e.target.value)}
                    placeholder="담당 부서"
                    className="lg:col-span-2 rounded-lg border border-slate-300 bg-white px-2 py-1.5"
                  />
                  <div className="lg:col-span-1 flex items-center justify-end gap-1.5">
                    {c.mergedToPlan && (
                      <span title="개선 과제에 병합됨" className="text-emerald-600">
                        <CheckCircle2 className="w-4 h-4" />
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => deleteConsensusEntry(c.id)}
                      aria-label="분임 합의 삭제"
                      className="text-slate-400 hover:text-red-600 p-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Part 4: PDCA v3.0 Studio — School Custom HWPX Template Patcher + Next-Year Survey Designer */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 no-print">
        {/* 4A. School Own HWPX Template Patcher */}
        <section className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileCode2 className="w-4 h-4 text-[#1B365D]" />
              <h3 className="text-sm font-bold text-slate-900">
                학교 자체 <code>.hwpx</code> 양식 빈칸 자동 채우기 (Template Patch)
              </h3>
            </div>
            <button
              type="button"
              onClick={() => void handleDownloadStarterTemplate()}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1B365D] hover:underline cursor-pointer"
            >
              <Download className="w-3 h-3" />
              견본 양식 .hwpx 받기
            </button>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            학교 고유 공문 양식(<code>.hwpx</code>)에 <code>{'{{학교명}}'}</code>, <code>{'{{종합요약}}'}</code>, <code>{'{{인식괴리요약}}'}</code>, <code>{'{{개선과제}}'}</code> 등 치환 토큰을 넣어 업로드하면, 기존 글꼴·표 서식을 100% 보존한 채 결과만 채워 드립니다.
          </p>

          <div className="flex flex-wrap gap-1">
            {SUPPORTED_HWPX_PLACEHOLDERS.slice(0, 10).map((p) => (
              <code
                key={p.token}
                title={p.description}
                className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] text-slate-700 font-mono"
              >
                {p.token}
              </code>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-[#1B365D]" />
              <span>학교 양식 .hwpx 선택</span>
              <input
                type="file"
                accept=".hwpx"
                className="sr-only"
                onChange={(e) => {
                  void handleSelectHwpxTemplate(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>

            {templateFileBuf && templateStatus && (
              <button
                type="button"
                disabled={patching}
                onClick={() => void handleRunTemplatePatch()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B365D] text-white text-xs font-bold hover:bg-[#142947] disabled:opacity-60 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{patching ? '채우는 중...' : '양식 채워서 .hwpx 다운로드'}</span>
              </button>
            )}
          </div>

          {templateStatus && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
              <div className="font-bold text-slate-800">선택 양식: {templateStatus.fileName}</div>
              {templateStatus.error ? (
                <div className="text-red-600">{templateStatus.error}</div>
              ) : (
                <>
                  <div className="text-slate-600">
                    감지된 치환 토큰 ({templateStatus.detected.length}개):{' '}
                    {templateStatus.detected.join(', ') || '없음 (견본 양식을 참고해 {{토큰}}을 넣어주세요)'}
                  </div>
                  {templateStatus.replaced && (
                    <div className="text-emerald-700 font-semibold">
                      치환 완료: {templateStatus.replaced.length}개 항목이 성공적으로 채워졌습니다!
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </section>

        {/* 4B. Next-Year 3-Party Survey Designer */}
        <section className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-emerald-700" />
              <h3 className="text-sm font-bold text-slate-900">
                {schoolProfile.nextAcademicYear}학년도 3주체 설문지 자동 설계기 (PDCA Plan)
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setShowSurveyPreview((v) => !v)}
              className="text-[11px] font-semibold text-[#1B365D] hover:underline cursor-pointer"
            >
              문항 미리보기 ({surveyBlueprint.questions.length}문항) {showSurveyPreview ? '접기' : '보기'}
            </button>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            올해 포착된 인식 괴리와 개선 과제의 성과를 내년에 1:1로 정확히 추적할 수 있도록, <strong>[영역명] 태그와 학년/구분 세그먼트가 사전 설계된 차년도 학생·학부모·교직원 공통 설문지</strong>를 자동 생성합니다.
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleDownloadSurveyHwpx()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>설문지 초안 .hwpx</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadAppsScript}
              title="script.google.com에 붙여넣고 실행하면 학생·학부모·교직원 구글폼 3종이 즉시 자동 생성됩니다"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-indigo-300 text-indigo-800 text-xs font-bold hover:bg-indigo-50 cursor-pointer"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>구글폼 자동생성 스크립트 (.gs)</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadSurveyCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>유레카·엑셀용 .csv</span>
            </button>
          </div>

          {showSurveyPreview && (
            <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100 text-[11px] bg-slate-50/40">
              {surveyBlueprint.questions.map((q) => (
                <div key={q.id} className="p-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#1B365D]">
                      {q.id} · {q.domain}
                    </span>
                    <span className="text-[10px] text-emerald-700 font-semibold">{q.trackingReason}</span>
                  </div>
                  <div className="text-slate-700">• 학생: {q.studentPrompt}</div>
                  <div className="text-slate-600">• 학부모: {q.parentPrompt}</div>
                  <div className="text-slate-600">• 교직원: {q.teacherPrompt}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
