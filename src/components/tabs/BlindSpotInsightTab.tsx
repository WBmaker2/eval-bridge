import { useState } from 'react';
import {
  AlertOctagon,
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Edit3,
  MessageCircleWarning,
  RefreshCw,
  Scale,
  Sparkles,
  Terminal,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type {
  BlindSpotInsight,
  CurriculumEvalReport,
  SwotAnalysis,
} from '../../types/evalBridge';

interface BlindSpotInsightTabProps {
  report: CurriculumEvalReport;
  onUpdateExecutiveSummary?: (next: string) => void;
  onUpdateBlindSpots?: (next: BlindSpotInsight[]) => void;
  onUpdateSwotAnalysis?: (next: SwotAnalysis) => void;
  onRerunStage3Only?: () => Promise<void>;
  canRerunAi?: boolean;
  isRunning?: boolean;
}

const SEVERITY_BADGE = {
  HIGH: 'bg-red-100 text-red-700 border-red-200',
  MEDIUM: 'bg-amber-100 text-amber-800 border-amber-200',
  LOW: 'bg-slate-100 text-slate-700 border-slate-200',
};

const SEVERITY_LABEL = {
  HIGH: '최우선 개선 (HIGH)',
  MEDIUM: '중점 개선 (MEDIUM)',
  LOW: '지속 점검 (LOW)',
};

export function BlindSpotInsightTab({
  report,
  onUpdateExecutiveSummary,
  onUpdateBlindSpots,
  onUpdateSwotAnalysis,
  onRerunStage3Only,
  canRerunAi = false,
  isRunning = false,
}: BlindSpotInsightTabProps) {
  const { executiveSummary, blindSpots, swotAnalysis, codeExecutionNotes } = report;
  const [editMode, setEditMode] = useState(false);
  const [showCodeLogs, setShowCodeLogs] = useState(false);

  const canEdit = Boolean(onUpdateExecutiveSummary && onUpdateBlindSpots && onUpdateSwotAnalysis);

  const updateBlindSpotField = <K extends keyof BlindSpotInsight>(
    idx: number,
    field: K,
    value: BlindSpotInsight[K],
  ) => {
    if (!onUpdateBlindSpots) return;
    onUpdateBlindSpots(blindSpots.map((bs, i) => (i === idx ? { ...bs, [field]: value } : bs)));
  };

  const updateSwotList = (key: keyof SwotAnalysis, rawText: string) => {
    if (!onUpdateSwotAnalysis) return;
    const items = rawText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    onUpdateSwotAnalysis({ ...swotAnalysis, [key]: items });
  };

  return (
    <div className="space-y-6">
      {/* Executive Summary Banner */}
      <section className="rounded-2xl bg-white border-l-4 border-l-[#1B365D] border border-slate-200/90 p-5 shadow-xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#1B365D] uppercase tracking-wider">
            <Sparkles className="w-4 h-4" />
            <span>3주체 삼각검증(Triangulation) 종합 요약</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onRerunStage3Only && canRerunAi && (
              <button
                type="button"
                disabled={isRunning}
                onClick={() => void onRerunStage3Only()}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold bg-[#1B365D] text-white hover:bg-[#142947] disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRunning ? 'animate-spin' : ''}`} />
                <span>{isRunning ? '재생성 중...' : '수정 반영 → 차년도 과제 재생성'}</span>
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={() => setEditMode((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  editMode
                    ? 'bg-[#1B365D] text-white border-[#1B365D]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {editMode ? <Check className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
                <span>{editMode ? '편집 완료 (자동 저장됨)' : '요약·진단·SWOT 직접 편집'}</span>
              </button>
            )}
          </div>
        </div>

        {editMode && onUpdateExecutiveSummary ? (
          <textarea
            rows={3}
            aria-label="종합 요약 편집"
            value={executiveSummary}
            onChange={(e) => onUpdateExecutiveSummary(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#1B365D]/25"
          />
        ) : (
          <p className="text-sm text-slate-800 leading-relaxed">{executiveSummary}</p>
        )}

        {codeExecutionNotes && (
          <div className="pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowCodeLogs((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#1B365D] cursor-pointer"
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>AI Python 교차 검산 근거 {showCodeLogs ? '숨기기' : '보기'}</span>
              {showCodeLogs ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
            {showCodeLogs && (
              <pre className="mt-2 rounded-xl bg-slate-900 text-slate-100 p-3.5 text-[11px] font-mono overflow-x-auto max-h-60 whitespace-pre-wrap leading-relaxed">
                {codeExecutionNotes}
              </pre>
            )}
          </div>
        )}
      </section>

      {/* Blind Spot Cards */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              수치 + 주관식 + 부서 반성이 교차 지목한 최우선 인식 괴리 TOP {blindSpots.length}
            </h3>
            <p className="text-xs text-slate-500">
              객관식 통계(수치), 학생·학부모 주관식 여론(목소리), 부서별 연간 반성자료(실무 원인)를 교차 대조한 진단 결과입니다.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4">
          {blindSpots.map((bs, idx) => (
            <article
              key={`${bs.domain}-${idx}`}
              className="rounded-2xl bg-white border border-slate-200/90 shadow-xs overflow-hidden"
            >
              <div className="px-5 py-3.5 bg-slate-50/80 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 flex-1 min-w-[200px]">
                  <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#1B365D] text-white text-xs font-bold tabular-nums shrink-0">
                    {idx + 1}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-lg bg-[#1B365D]/10 text-[#1B365D] text-xs font-bold shrink-0">
                    {bs.domain}
                  </span>
                  {editMode ? (
                    <input
                      type="text"
                      value={bs.title}
                      onChange={(e) => updateBlindSpotField(idx, 'title', e.target.value)}
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-sm font-bold text-slate-900"
                    />
                  ) : (
                    <h4 className="text-sm font-bold text-slate-900">{bs.title}</h4>
                  )}
                </div>
                {editMode ? (
                  <select
                    aria-label="심각도 선택"
                    value={bs.severity}
                    onChange={(e) =>
                      updateBlindSpotField(idx, 'severity', e.target.value as BlindSpotInsight['severity'])
                    }
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${SEVERITY_BADGE[bs.severity]}`}
                  >
                    <option value="HIGH">{SEVERITY_LABEL.HIGH}</option>
                    <option value="MEDIUM">{SEVERITY_LABEL.MEDIUM}</option>
                    <option value="LOW">{SEVERITY_LABEL.LOW}</option>
                  </select>
                ) : (
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${SEVERITY_BADGE[bs.severity]}`}
                  >
                    {SEVERITY_LABEL[bs.severity]}
                  </span>
                )}
              </div>

              <div className="p-5 grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="rounded-xl bg-blue-50/50 border border-blue-100 p-3.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-blue-900">
                    <Scale className="w-3.5 h-3.5" />
                    <span>① 객관식 정량 근거</span>
                  </div>
                  <p className="text-xs font-semibold text-blue-800 tabular-nums">{bs.quantEvidence}</p>
                  {editMode ? (
                    <textarea
                      rows={2}
                      value={bs.gapDescription}
                      onChange={(e) => updateBlindSpotField(idx, 'gapDescription', e.target.value)}
                      className="w-full rounded-lg border border-blue-200 bg-white px-2 py-1 text-xs text-slate-700"
                    />
                  ) : (
                    <p className="text-xs text-slate-600 leading-relaxed">{bs.gapDescription}</p>
                  )}
                </div>

                <div className="rounded-xl bg-teal-50/50 border border-teal-100 p-3.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-teal-900">
                    <MessageCircleWarning className="w-3.5 h-3.5" />
                    <span>② 현장 주관식 목소리</span>
                  </div>
                  {editMode ? (
                    <textarea
                      rows={3}
                      value={bs.studentParentVoice.join('\n')}
                      onChange={(e) =>
                        updateBlindSpotField(
                          idx,
                          'studentParentVoice',
                          e.target.value.split('\n').filter((v) => v.trim().length > 0),
                        )
                      }
                      className="w-full rounded-lg border border-teal-200 bg-white px-2 py-1 text-xs text-slate-700"
                    />
                  ) : (
                    <ul className="space-y-1.5 text-xs text-slate-700 leading-relaxed">
                      {bs.studentParentVoice.map((voice, vIdx) => (
                        <li key={vIdx} className="pl-2.5 border-l-2 border-teal-400">
                          {voice}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-xl bg-amber-50/50 border border-amber-100 p-3.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                    <Building2 className="w-3.5 h-3.5" />
                    <span>③ 부서 반성자료 실무 맥락</span>
                  </div>
                  {editMode ? (
                    <textarea
                      rows={3}
                      value={bs.departmentContext}
                      onChange={(e) => updateBlindSpotField(idx, 'departmentContext', e.target.value)}
                      className="w-full rounded-lg border border-amber-200 bg-white px-2 py-1 text-xs text-slate-700"
                    />
                  ) : (
                    <p className="text-xs text-slate-700 leading-relaxed">{bs.departmentContext}</p>
                  )}
                </div>
              </div>

              <div className="px-5 py-3 bg-[#F6F5F0]/80 border-t border-slate-200/70 flex items-start gap-2 text-xs">
                <AlertOctagon className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <span className="font-bold text-slate-900 mr-1.5">근본 원인 진단:</span>
                  {editMode ? (
                    <textarea
                      rows={2}
                      value={bs.rootCause}
                      onChange={(e) => updateBlindSpotField(idx, 'rootCause', e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                    />
                  ) : (
                    <span className="text-slate-700 leading-relaxed">{bs.rootCause}</span>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* SWOT 4-Quadrant Grid */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Compass className="w-4 h-4 text-[#1B365D]" />
          <h3 className="text-base font-bold text-slate-900">우리 학교 교육과정 SWOT 4분면 분석</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(
            [
              {
                key: 'strengths' as const,
                title: '강점 (Strengths)',
                border: 'border-emerald-200/80',
                text: 'text-emerald-800',
                dot: 'bg-emerald-500',
                Icon: TrendingUp,
              },
              {
                key: 'weaknesses' as const,
                title: '약점 (Weaknesses)',
                border: 'border-red-200/80',
                text: 'text-red-800',
                dot: 'bg-red-500',
                Icon: TrendingDown,
              },
              {
                key: 'opportunities' as const,
                title: '기회 (Opportunities)',
                border: 'border-blue-200/80',
                text: 'text-blue-800',
                dot: 'bg-blue-500',
                Icon: Sparkles,
              },
              {
                key: 'threats' as const,
                title: '위협 (Threats)',
                border: 'border-amber-200/80',
                text: 'text-amber-800',
                dot: 'bg-amber-500',
                Icon: AlertOctagon,
              },
            ] as const
          ).map(({ key, title, border, text, dot, Icon }) => (
            <div key={key} className={`rounded-2xl bg-white border ${border} p-5 shadow-xs space-y-2.5`}>
              <div className={`flex items-center gap-2 text-sm font-bold ${text}`}>
                <Icon className="w-4 h-4" />
                <span>{title}</span>
              </div>
              {editMode ? (
                <textarea
                  rows={4}
                  aria-label={`${title} 편집 (줄바꿈 구분)`}
                  value={swotAnalysis[key].join('\n')}
                  onChange={(e) => updateSwotList(key, e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-700 leading-relaxed"
                />
              ) : (
                <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
                  {swotAnalysis[key].map((item, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className={`w-1.5 h-1.5 rounded-full ${dot} mt-1.5 shrink-0`} />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
