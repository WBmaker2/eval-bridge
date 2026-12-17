import { useId, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Flame,
  Radar,
  Users,
} from 'lucide-react';
import {
  RESPONDENT_GROUP_LABELS,
  type CurriculumEvalReport,
  type DomainLikertStats,
} from '../../types/evalBridge';

interface ThreePartyChartTabProps {
  report: CurriculumEvalReport;
}

const COLORS = {
  STUDENT: '#2563EB',
  PARENT: '#0D9488',
  TEACHER: '#D97706',
  ALERT: '#DC2626',
};

function GroupedBarSvg({ domains }: { domains: DomainLikertStats[] }) {
  const width = 760;
  const height = 290;
  const padLeft = 44;
  const padRight = 20;
  const padTop = 22;
  const padBottom = 56;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const slotW = domains.length > 0 ? chartW / domains.length : chartW;
  const barW = Math.min(22, Math.max(10, (slotW - 26) / 3));

  const yScale = (score: number) => padTop + chartH - ((score - 1) / 4) * chartH;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="영역별 학생·학부모·교직원 5점 척도 만족도 비교 막대 차트"
      className="w-full h-auto"
    >
      {[1, 2, 3, 4, 5].map((tick) => {
        const y = yScale(tick);
        return (
          <g key={tick}>
            <line
              x1={padLeft}
              y1={y}
              x2={width - padRight}
              y2={y}
              stroke={tick === 4 ? '#CBD5E1' : '#E2E8F0'}
              strokeDasharray={tick === 4 ? '4 4' : undefined}
            />
            <text
              x={padLeft - 8}
              y={y + 4}
              textAnchor="end"
              className="fill-slate-400 text-[11px] tabular-nums"
            >
              {tick.toFixed(1)}
            </text>
          </g>
        );
      })}

      {domains.map((d, idx) => {
        const cx = padLeft + slotW * idx + slotW / 2;
        const bars = [
          { key: 'STUDENT', val: d.student?.mean ?? null, color: COLORS.STUDENT, offset: -barW - 3 },
          { key: 'PARENT', val: d.parent?.mean ?? null, color: COLORS.PARENT, offset: 0 },
          { key: 'TEACHER', val: d.teacher?.mean ?? null, color: COLORS.TEACHER, offset: barW + 3 },
        ];

        return (
          <g key={d.domain}>
            {(d.isBlindSpot || d.isTeacherBurnoutGap) && (
              <rect
                x={padLeft + slotW * idx + 4}
                y={padTop - 8}
                width={slotW - 8}
                height={chartH + 10}
                rx={8}
                fill={d.isBlindSpot ? '#FEF2F2' : '#F5F3FF'}
                opacity={0.78}
              />
            )}
            {bars.map((b) => {
              if (b.val === null) return null;
              const topY = yScale(b.val);
              const barH = Math.max(2, padTop + chartH - topY);
              return (
                <g key={b.key}>
                  <rect
                    x={cx + b.offset - barW / 2}
                    y={topY}
                    width={barW}
                    height={barH}
                    rx={4}
                    fill={b.color}
                  >
                    <title>
                      {d.domain} {b.key}: {b.val.toFixed(2)}점
                    </title>
                  </rect>
                  <text
                    x={cx + b.offset}
                    y={topY - 5}
                    textAnchor="middle"
                    className="fill-slate-600 text-[9.5px] font-semibold tabular-nums"
                  >
                    {b.val.toFixed(1)}
                  </text>
                </g>
              );
            })}

            <text
              x={cx}
              y={height - 28}
              textAnchor="middle"
              className={`text-[11px] font-semibold ${
                d.isBlindSpot
                  ? 'fill-red-700'
                  : d.isTeacherBurnoutGap
                    ? 'fill-violet-700'
                    : 'fill-slate-700'
              }`}
            >
              {d.domain}
            </text>
            {d.isBlindSpot ? (
              <text
                x={cx}
                y={height - 12}
                textAnchor="middle"
                className="fill-red-600 text-[10px] font-bold tabular-nums"
              >
                Gap +{d.gapMax.toFixed(2)}
              </text>
            ) : d.isTeacherBurnoutGap ? (
              <text
                x={cx}
                y={height - 12}
                textAnchor="middle"
                className="fill-violet-700 text-[10px] font-bold tabular-nums"
              >
                소진 {d.gapMin.toFixed(2)}
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

function RadarSvg({ domains }: { domains: DomainLikertStats[] }) {
  const size = 320;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = 112;
  const count = Math.max(3, domains.length);

  const pointFor = (idx: number, score: number) => {
    const angle = (Math.PI * 2 * idx) / count - Math.PI / 2;
    const r = ((Math.max(1, Math.min(5, score)) - 1) / 4) * maxR;
    return { x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r };
  };

  const buildPolygon = (getter: (d: DomainLikertStats) => number | null) => {
    const pts = domains.map((d, i) => {
      const val = getter(d);
      const pt = pointFor(i, val ?? 1);
      return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
    });
    return pts.join(' ');
  };

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label="3주체 영역별 만족도 레이더 차트"
      className="w-full max-w-[340px] mx-auto h-auto"
    >
      {[2, 3, 4, 5].map((level) => {
        const pts = Array.from({ length: count }, (_, i) => {
          const p = pointFor(i, level);
          return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
        }).join(' ');
        return (
          <polygon
            key={level}
            points={pts}
            fill="none"
            stroke="#E2E8F0"
            strokeWidth={level === 4 ? 1.3 : 1}
          />
        );
      })}

      {domains.map((d, i) => {
        const outer = pointFor(i, 5);
        const label = pointFor(i, 5.65);
        return (
          <g key={d.domain}>
            <line x1={cx} y1={cy} x2={outer.x} y2={outer.y} stroke="#E2E8F0" />
            <text
              x={label.x}
              y={label.y + 3}
              textAnchor="middle"
              className="fill-slate-700 text-[10.5px] font-semibold"
            >
              {d.domain}
            </text>
          </g>
        );
      })}

      <polygon
        points={buildPolygon((d) => d.teacher?.mean ?? null)}
        fill={COLORS.TEACHER}
        fillOpacity={0.14}
        stroke={COLORS.TEACHER}
        strokeWidth={2}
      />
      <polygon
        points={buildPolygon((d) => d.parent?.mean ?? null)}
        fill={COLORS.PARENT}
        fillOpacity={0.14}
        stroke={COLORS.PARENT}
        strokeWidth={2}
      />
      <polygon
        points={buildPolygon((d) => d.student?.mean ?? null)}
        fill={COLORS.STUDENT}
        fillOpacity={0.16}
        stroke={COLORS.STUDENT}
        strokeWidth={2}
      />
    </svg>
  );
}

function DumbbellGapChart({ domains }: { domains: DomainLikertStats[] }) {
  const sorted = [...domains].sort(
    (a, b) => Math.max(b.gapMax, Math.abs(b.gapMin)) - Math.max(a.gapMax, Math.abs(a.gapMin)),
  );
  const toPct = (score: number) => ((Math.max(1, Math.min(5, score)) - 1) / 4) * 100;

  return (
    <div className="space-y-3.5">
      {sorted.map((d) => {
        const vals = [d.student?.mean, d.parent?.mean, d.teacher?.mean].filter(
          (v): v is number => typeof v === 'number',
        );
        const minV = vals.length > 0 ? Math.min(...vals) : 3;
        const maxV = vals.length > 0 ? Math.max(...vals) : 3;

        return (
          <div key={d.domain} className="space-y-1">
            <div className="flex items-center justify-between text-xs gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-bold text-slate-800">{d.domain}</span>
                {d.isBlindSpot && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold">
                    <AlertTriangle className="w-3 h-3" />
                    수요자 체감 괴리
                  </span>
                )}
                {d.isTeacherBurnoutGap && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-violet-100 text-violet-700 text-[10px] font-bold">
                    <Flame className="w-3 h-3" />
                    교직원 소진 신호
                  </span>
                )}
              </div>
              <span
                className={`font-bold tabular-nums shrink-0 ${
                  d.isBlindSpot
                    ? 'text-red-600'
                    : d.isTeacherBurnoutGap
                      ? 'text-violet-700'
                      : 'text-slate-600'
                }`}
              >
                {d.isTeacherBurnoutGap && !d.isBlindSpot
                  ? `역방향 ${d.gapMin.toFixed(2)}점`
                  : `Gap ${d.gapMax > 0 ? `+${d.gapMax.toFixed(2)}` : d.gapMax.toFixed(2)}점`}
              </span>
            </div>

            <div className="relative h-7 rounded-lg bg-slate-100/90 px-2 flex items-center">
              {[2, 3, 4].map((tick) => (
                <div
                  key={tick}
                  style={{ left: `${toPct(tick)}%` }}
                  className="absolute top-0 bottom-0 border-l border-dashed border-slate-300/70"
                />
              ))}

              <div
                style={{
                  left: `${toPct(minV)}%`,
                  width: `${Math.max(1, toPct(maxV) - toPct(minV))}%`,
                }}
                className={`absolute h-2 rounded-full ${
                  d.isBlindSpot
                    ? 'bg-red-300'
                    : d.isTeacherBurnoutGap
                      ? 'bg-violet-300'
                      : 'bg-slate-300'
                }`}
              />

              {d.student && (
                <div
                  style={{ left: `${toPct(d.student.mean)}%` }}
                  title={`학생: ${d.student.mean.toFixed(2)}점`}
                  className="absolute -translate-x-1/2 w-4 h-4 rounded-full bg-blue-600 border-2 border-white shadow-xs"
                />
              )}
              {d.parent && (
                <div
                  style={{ left: `${toPct(d.parent.mean)}%` }}
                  title={`학부모: ${d.parent.mean.toFixed(2)}점`}
                  className="absolute -translate-x-1/2 w-4 h-4 rounded-full bg-teal-600 border-2 border-white shadow-xs"
                />
              )}
              {d.teacher && (
                <div
                  style={{ left: `${toPct(d.teacher.mean)}%` }}
                  title={`교직원: ${d.teacher.mean.toFixed(2)}점`}
                  className="absolute -translate-x-1/2 w-4 h-4 rounded-full bg-amber-600 border-2 border-white shadow-xs"
                />
              )}
            </div>

            <div className="flex justify-between text-[10px] text-slate-400 tabular-nums px-0.5">
              <span>1.0</span>
              <span>2.0</span>
              <span>3.0</span>
              <span>4.0</span>
              <span>5.0</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function ThreePartyChartTab({ report }: ThreePartyChartTabProps) {
  const { quantSummary } = report;
  const [chartType, setChartType] = useState<'bar' | 'radar'>('bar');
  const [showQuestions, setShowQuestions] = useState(false);
  const tableCaptionId = useId();
  const burnoutDomains = quantSummary.teacherBurnoutDomains ?? [];

  const overallMeanAvg =
    quantSummary.domainScores.length > 0
      ? (
          quantSummary.domainScores.reduce((acc, d) => acc + d.overallMean, 0) /
          quantSummary.domainScores.length
        ).toFixed(2)
      : '-';

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl bg-white border border-slate-200/90 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>3주체 총 참여 인원</span>
            <Users className="w-4 h-4 text-[#1B365D]" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
            {quantSummary.totalRespondents}명
          </div>
          <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
            학생 {quantSummary.respondentCounts.STUDENT} · 학부모 {quantSummary.respondentCounts.PARENT} · 교직원{' '}
            {quantSummary.respondentCounts.TEACHER}
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200/90 p-4 shadow-xs">
          <div className="text-xs text-slate-500">전체 영역 3주체 균등 평균</div>
          <div className="mt-1.5 text-2xl font-bold text-[#1B365D] tabular-nums">
            {overallMeanAvg} <span className="text-sm font-medium text-slate-400">/ 5.0</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            분석 평가 영역 {quantSummary.domainScores.length}개
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-red-200/90 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-red-700 font-semibold">
            <span>인식 괴리(Gap ≥ +0.5) 경고</span>
            <AlertTriangle className="w-4 h-4 text-red-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-red-700 tabular-nums">
            {quantSummary.blindSpotDomains.length}개 영역
          </div>
          <div className="mt-1 text-[11px] text-red-600/90 truncate">
            {quantSummary.blindSpotDomains[0]
              ? `최대: ${quantSummary.blindSpotDomains[0].domain} (+${quantSummary.blindSpotDomains[0].gapMax.toFixed(2)})`
              : '임계치 초과 영역 없음'}
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200/90 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{burnoutDomains.length > 0 ? '교직원 소진 신호 (≤ -0.5)' : '전년 대비 하락 영역'}</span>
            {burnoutDomains.length > 0 && <Flame className="w-4 h-4 text-violet-600" />}
          </div>
          <div
            className={`mt-1.5 text-2xl font-bold tabular-nums ${
              burnoutDomains.length > 0 ? 'text-violet-700' : 'text-slate-900'
            }`}
          >
            {burnoutDomains.length > 0
              ? `${burnoutDomains.length}개 영역`
              : `${quantSummary.decliningTop3.length}개`}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 truncate">
            {burnoutDomains.length > 0
              ? `최대: ${burnoutDomains[0].domain} (${burnoutDomains[0].gapMin.toFixed(2)})`
              : quantSummary.decliningTop3[0]
                ? `최대 하락: ${quantSummary.decliningTop3[0].domain} (${quantSummary.decliningTop3[0].yoyDelta?.toFixed(2)})`
                : '전년도 기준치 미입력 또는 상승'}
          </div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">영역별 3주체 만족도 비교</h3>
              <p className="text-xs text-slate-500">
                붉은 음영은 수요자 체감 괴리(+0.5↑), 보라 음영은 교직원 소진 신호(-0.5↓)
              </p>
            </div>
            <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setChartType('bar')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg cursor-pointer transition-colors ${
                  chartType === 'bar' ? 'bg-white text-[#1B365D] shadow-xs' : 'text-slate-600'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                막대
              </button>
              <button
                type="button"
                onClick={() => setChartType('radar')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg cursor-pointer transition-colors ${
                  chartType === 'radar' ? 'bg-white text-[#1B365D] shadow-xs' : 'text-slate-600'
                }`}
              >
                <Radar className="w-3.5 h-3.5" />
                레이더
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-blue-600" />
              학생
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-teal-600" />
              학부모
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-amber-600" />
              교직원
            </span>
          </div>

          {chartType === 'bar' ? (
            <GroupedBarSvg domains={quantSummary.domainScores} />
          ) : (
            <RadarSvg domains={quantSummary.domainScores} />
          )}
        </div>

        <div className="xl:col-span-5 rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">양방향 인식 괴리 덤벨 차트</h3>
            <p className="text-xs text-slate-500">
              수요자 체감 저조(+Gap) 및 교직원 소진 신호(-Gap) 절대 간격 순 정렬
            </p>
          </div>
          <DumbbellGapChart domains={quantSummary.domainScores} />
        </div>
      </div>

      {/* Detailed Statistical & YoY Table */}
      <div className="rounded-2xl bg-white border border-slate-200/90 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 id={tableCaptionId} className="text-sm font-bold text-slate-900">
              영역별 3주체 정량 통계 및 전년 대비 증감표
            </h3>
            <p className="text-xs text-slate-500">
              3주체 균등 가중 평균(μ)·긍정률(4~5점)과 양방향 Gap 지수를 클라이언트에서 100% 결정론적으로 산출
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowQuestions((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B365D] hover:underline cursor-pointer"
          >
            <span>
              세부 문항별 점수 {showQuestions ? '접기' : `펼치기 (${quantSummary.questionScores.length}건)`}
            </span>
            {showQuestions ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        <div tabIndex={0} role="region" aria-labelledby={tableCaptionId} className="eval-table-wrapper">
          <table className="w-full text-xs text-left border-collapse min-w-[780px]">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th scope="col" className="px-4 py-3 font-bold">평가 영역</th>
                <th scope="col" className="px-3 py-3 font-bold text-right text-blue-700">학생 (μ / σ)</th>
                <th scope="col" className="px-3 py-3 font-bold text-right text-teal-700">학부모 (μ / σ)</th>
                <th scope="col" className="px-3 py-3 font-bold text-right text-amber-700">교직원 (μ / σ)</th>
                <th scope="col" className="px-3 py-3 font-bold text-right">균등 긍정률</th>
                <th scope="col" className="px-3 py-3 font-bold text-right">Gap(교-학)</th>
                <th scope="col" className="px-3 py-3 font-bold text-right">Gap(교-부)</th>
                <th scope="col" className="px-4 py-3 font-bold text-right">전년 대비(Δ)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {quantSummary.domainScores.map((d) => (
                <tr
                  key={d.domain}
                  className={
                    d.isBlindSpot
                      ? 'bg-red-50/40 hover:bg-red-50/70'
                      : d.isTeacherBurnoutGap
                        ? 'bg-violet-50/40 hover:bg-violet-50/70'
                        : 'hover:bg-slate-50/70'
                  }
                >
                  <th scope="row" className="px-4 py-3 font-bold text-slate-900 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <span>{d.domain}</span>
                      {d.isBlindSpot && (
                        <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold">
                          경고
                        </span>
                      )}
                      {d.isTeacherBurnoutGap && (
                        <span className="px-1.5 py-0.5 rounded bg-violet-100 text-violet-700 text-[10px] font-bold">
                          소진
                        </span>
                      )}
                    </div>
                  </th>
                  <td className="px-3 py-3 text-right">
                    {d.student ? (
                      <span>
                        <strong className="text-slate-900">{d.student.mean.toFixed(2)}</strong>
                        <span className="text-slate-400"> ({d.student.stdDev.toFixed(2)})</span>
                      </span>
                    ) : (
                      '-'
                    )}
                  </td>
                  <td className="px-3 py-3 text-right">
                    {d.parent ? (
                      <span>
                        <strong className="text-slate-900">{d.parent.mean.toFixed(2)}</strong>
                        <span className="text-slate-400"> ({d.parent.stdDev.toFixed(2)})</span>
                      </span>
                    ) : (
                      '-'
                    )}
                  </td>
                  <td className="px-3 py-3 text-right">
                    {d.teacher ? (
                      <span>
                        <strong className="text-slate-900">{d.teacher.mean.toFixed(2)}</strong>
                        <span className="text-slate-400"> ({d.teacher.stdDev.toFixed(2)})</span>
                      </span>
                    ) : (
                      '-'
                    )}
                  </td>
                  <td
                    className="px-3 py-3 text-right font-semibold text-slate-700"
                    title={`단순 인원 합산 긍정률: ${(d.overallPositiveRatePooled ?? d.overallPositiveRate).toFixed(1)}%`}
                  >
                    {d.overallPositiveRate.toFixed(1)}%
                  </td>
                  <td
                    className={`px-3 py-3 text-right font-bold ${
                      (d.gapTeacherStudent ?? 0) >= 0.5
                        ? 'text-red-600'
                        : (d.gapTeacherStudent ?? 0) <= -0.5
                          ? 'text-violet-700'
                          : 'text-slate-600'
                    }`}
                  >
                    {d.gapTeacherStudent !== null
                      ? `${d.gapTeacherStudent > 0 ? '+' : ''}${d.gapTeacherStudent.toFixed(2)}`
                      : '-'}
                  </td>
                  <td
                    className={`px-3 py-3 text-right font-bold ${
                      (d.gapTeacherParent ?? 0) >= 0.5
                        ? 'text-red-600'
                        : (d.gapTeacherParent ?? 0) <= -0.5
                          ? 'text-violet-700'
                          : 'text-slate-600'
                    }`}
                  >
                    {d.gapTeacherParent !== null
                      ? `${d.gapTeacherParent > 0 ? '+' : ''}${d.gapTeacherParent.toFixed(2)}`
                      : '-'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {d.yoyDelta !== undefined ? (
                      <span
                        className={`inline-flex items-center gap-0.5 font-bold ${
                          d.yoyDelta < 0
                            ? 'text-red-600'
                            : d.yoyDelta > 0
                              ? 'text-emerald-600'
                              : 'text-slate-500'
                        }`}
                      >
                        {d.yoyDelta < 0 ? (
                          <ArrowDownRight className="w-3.5 h-3.5" />
                        ) : d.yoyDelta > 0 ? (
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        ) : null}
                        {d.yoyDelta > 0 ? '+' : ''}
                        {d.yoyDelta.toFixed(2)}
                      </span>
                    ) : (
                      <span className="text-slate-400">-</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {showQuestions && (
          <div className="border-t border-slate-200 p-4 bg-slate-50/60">
            <h4 className="text-xs font-bold text-slate-700 mb-2.5">세부 문항별 점수 (낮은 점수 순)</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-80 overflow-y-auto">
              {[...quantSummary.questionScores]
                .sort((a, b) => a.metric.mean - b.metric.mean)
                .map((q) => (
                  <div
                    key={`${q.group}-${q.columnName}`}
                    className="flex items-center justify-between gap-2 bg-white border border-slate-200/80 rounded-xl px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold text-slate-500 mr-1.5">
                        [{RESPONDENT_GROUP_LABELS[q.group]} · {q.domain}]
                      </span>
                      <span className="text-slate-800">{q.columnName}</span>
                      {q.reverseScored && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 text-[10px] font-semibold">
                          역채점
                        </span>
                      )}
                      {q.scaleMax === 4 && (
                        <span className="ml-1 px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 text-[10px] font-semibold">
                          4점→5점환산
                        </span>
                      )}
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      <div
                        className={`font-bold ${
                          q.metric.mean < 3.5 ? 'text-red-600' : 'text-slate-900'
                        }`}
                      >
                        {q.metric.mean.toFixed(2)}점
                      </div>
                      <div className="text-[10px] text-slate-400">
                        긍정 {q.metric.positiveRate.toFixed(0)}%
                      </div>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
