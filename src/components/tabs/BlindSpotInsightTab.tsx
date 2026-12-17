import {
  AlertOctagon,
  Building2,
  Compass,
  MessageCircleWarning,
  Scale,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { CurriculumEvalReport } from '../../types/evalBridge';

interface BlindSpotInsightTabProps {
  report: CurriculumEvalReport;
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

export function BlindSpotInsightTab({ report }: BlindSpotInsightTabProps) {
  const { executiveSummary, blindSpots, swotAnalysis } = report;

  return (
    <div className="space-y-6">
      {/* Executive Summary Banner */}
      <section className="rounded-2xl bg-white border-l-4 border-l-[#1B365D] border border-slate-200/90 p-5 shadow-xs space-y-2">
        <div className="flex items-center gap-2 text-xs font-bold text-[#1B365D] uppercase tracking-wider">
          <Sparkles className="w-4 h-4" />
          <span>3주체 삼각검증(Triangulation) 종합 요약</span>
        </div>
        <p className="text-sm text-slate-800 leading-relaxed">{executiveSummary}</p>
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
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#1B365D] text-white text-xs font-bold tabular-nums">
                    {idx + 1}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-lg bg-[#1B365D]/10 text-[#1B365D] text-xs font-bold">
                    {bs.domain}
                  </span>
                  <h4 className="text-sm font-bold text-slate-900">{bs.title}</h4>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${SEVERITY_BADGE[bs.severity]}`}
                >
                  {SEVERITY_LABEL[bs.severity]}
                </span>
              </div>

              <div className="p-5 grid grid-cols-1 lg:grid-cols-3 gap-4">
                {/* 1. Quant Evidence */}
                <div className="rounded-xl bg-blue-50/50 border border-blue-100 p-3.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-blue-900">
                    <Scale className="w-3.5 h-3.5" />
                    <span>① 객관식 정량 근거</span>
                  </div>
                  <p className="text-xs font-semibold text-blue-800 tabular-nums">
                    {bs.quantEvidence}
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">{bs.gapDescription}</p>
                </div>

                {/* 2. Student/Parent Voice */}
                <div className="rounded-xl bg-teal-50/50 border border-teal-100 p-3.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-teal-900">
                    <MessageCircleWarning className="w-3.5 h-3.5" />
                    <span>② 학생·학부모 주관식 목소리</span>
                  </div>
                  <ul className="space-y-1.5 text-xs text-slate-700 leading-relaxed">
                    {bs.studentParentVoice.map((voice, vIdx) => (
                      <li key={vIdx} className="pl-2.5 border-l-2 border-teal-400">
                        {voice}
                      </li>
                    ))}
                  </ul>
                </div>

                {/* 3. Department Reflection Context */}
                <div className="rounded-xl bg-amber-50/50 border border-amber-100 p-3.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                    <Building2 className="w-3.5 h-3.5" />
                    <span>③ 부서 반성자료 실무 맥락</span>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">{bs.departmentContext}</p>
                </div>
              </div>

              <div className="px-5 py-3 bg-[#F6F5F0]/80 border-t border-slate-200/70 flex items-start gap-2 text-xs">
                <AlertOctagon className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold text-slate-900 mr-1.5">근본 원인 진단:</span>
                  <span className="text-slate-700 leading-relaxed">{bs.rootCause}</span>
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
          <div className="rounded-2xl bg-white border border-emerald-200/80 p-5 shadow-xs space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-emerald-800">
              <TrendingUp className="w-4 h-4" />
              <span>강점 (Strengths)</span>
            </div>
            <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
              {swotAnalysis.strengths.map((item, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-1.5 shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl bg-white border border-red-200/80 p-5 shadow-xs space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-red-800">
              <TrendingDown className="w-4 h-4" />
              <span>약점 (Weaknesses)</span>
            </div>
            <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
              {swotAnalysis.weaknesses.map((item, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500 mt-1.5 shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl bg-white border border-blue-200/80 p-5 shadow-xs space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-blue-800">
              <Sparkles className="w-4 h-4" />
              <span>기회 (Opportunities)</span>
            </div>
            <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
              {swotAnalysis.opportunities.map((item, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-500 mt-1.5 shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl bg-white border border-amber-200/80 p-5 shadow-xs space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-amber-800">
              <AlertOctagon className="w-4 h-4" />
              <span>위협 (Threats)</span>
            </div>
            <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
              {swotAnalysis.threats.map((item, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 mt-1.5 shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
