import { useMemo } from 'react';
import { ClipboardList, MessageSquareText, Plus, Trash2 } from 'lucide-react';
import {
  DEFAULT_EVAL_DOMAINS,
  normalizeDomainList,
  type CurriculumEvalReport,
  type EvalDomain,
  type NextYearActionItem,
  type WorkshopDiscussionPrompt,
} from '../../types/evalBridge';
import { ExportToolbar } from '../ExportToolbar';

interface NextYearPlanTabProps {
  report: CurriculumEvalReport;
  onUpdateActionPlan: (next: NextYearActionItem[]) => void;
  onUpdateWorkshopPrompts: (next: WorkshopDiscussionPrompt[]) => void;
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
}: NextYearPlanTabProps) {
  const { schoolProfile, quantSummary, nextYearActionPlan, workshopDiscussionPrompts } = report;

  const activeDomains = useMemo(
    () =>
      normalizeDomainList(
        report.activeDomains ?? report.schoolProfile.customDomains ?? [...DEFAULT_EVAL_DOMAINS],
      ),
    [report.activeDomains, report.schoolProfile.customDomains],
  );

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

  const top3BlindDomains = [...quantSummary.domainScores]
    .sort((a, b) => b.gapMax - a.gapMax)
    .slice(0, 3);

  return (
    <div className="space-y-8">
      {/* Export Control Banner */}
      <section className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs space-y-3 no-print">
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-slate-900">
            보고서·대토론회 발제지 편집 및 원클릭 출력 (차트 삽입 · 공문서 표준형 지원)
          </h3>
          <p className="text-xs text-slate-500">
            아래 과제·발제 질문을 수정하면 자동 저장되며, 모던 보고서형(차트 PNG 포함) 또는 행정 공문서형(함초롬바탕·결재란·쪽번호) <code>.hwpx</code>와 부서별 과제 ZIP으로 즉시 출력됩니다.
          </p>
        </div>
        <ExportToolbar report={report} />
      </section>

      {/* Part 1: Editable Next-Year Action Plan Matrix */}
      <section className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs space-y-4 print-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-[#1B365D]" />
            <h3 className="text-base font-bold text-slate-900">
              {schoolProfile.nextAcademicYear}학년도 학교교육계획 반영 중점 개선 과제 매트릭스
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
            1. 우리 학교 3주체 인식 괴리(Blind Spot) TOP 3 핵심 수치
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {top3BlindDomains.map((d, idx) => (
              <div
                key={d.domain}
                className={`rounded-xl border p-3.5 space-y-1.5 ${
                  d.isBlindSpot ? 'border-red-200 bg-red-50/40' : 'border-slate-200 bg-slate-50/60'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-slate-900">
                    {idx + 1}위 · {d.domain}
                  </span>
                  <span className="text-red-700 tabular-nums">Gap +{d.gapMax.toFixed(2)}</span>
                </div>
                <div className="text-[11px] text-slate-700 tabular-nums flex items-center justify-between">
                  <span>교직원 {d.teacher?.mean.toFixed(2) ?? '-'}</span>
                  <span>학생 {d.student?.mean.toFixed(2) ?? '-'}</span>
                  <span>학부모 {d.parent?.mean.toFixed(2) ?? '-'}</span>
                </div>
              </div>
            ))}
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
            3. 분임 협의 합의안 기록란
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
    </div>
  );
}
