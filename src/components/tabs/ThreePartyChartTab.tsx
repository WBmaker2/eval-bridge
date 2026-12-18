import { useId, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Flame,
  GitCompareArrows,
  LineChart,
  Lock,
  Radar,
  Split,
  Users,
  X,
} from 'lucide-react';
import {
  RESPONDENT_GROUP_LABELS,
  type CurriculumEvalReport,
  type DomainLikertStats,
  type GapSignificance,
  type GroupMetric,
  type RespondentGroup,
} from '../../types/evalBridge';

interface ThreePartyChartTabProps {
  report: CurriculumEvalReport;
  archivedReports?: CurriculumEvalReport[];
}

const COLORS = {
  STUDENT: '#2563EB',
  PARENT: '#0D9488',
  TEACHER: '#D97706',
  ALERT: '#DC2626',
};

function DistributionBar({ metric }: { metric: GroupMetric }) {
  const total = Math.max(1, metric.count);
  const colors = ['bg-red-500', 'bg-orange-400', 'bg-slate-300', 'bg-sky-400', 'bg-emerald-500'];
  const labels = ['1점', '2점', '3점', '4점', '5점'];
  return (
    <div className="space-y-1">
      <div className="w-full h-2.5 rounded-full overflow-hidden flex bg-slate-100">
        {metric.distribution.map((cnt, idx) => {
          const pct = (cnt / total) * 100;
          if (pct <= 0) return null;
          return (
            <div
              key={idx}
              style={{ width: `${pct}%` }}
              className={colors[idx]}
              title={`${labels[idx]}: ${cnt}명 (${pct.toFixed(1)}%)`}
            />
          );
        })}
      </div>
      <div className="flex justify-between text-[10px] text-slate-400 tabular-nums">
        <span>부정(1~2점) {metric.negativeRate.toFixed(0)}%</span>
        <span>긍정(4~5점) {metric.positiveRate.toFixed(0)}%</span>
      </div>
    </div>
  );
}

function SignificanceBadge({ sig }: { sig?: GapSignificance | null }) {
  if (!sig) return null;
  if (sig.significant === 'P01') {
    return (
      <span
        title={`Welch's t=${sig.tStat}, p=${sig.pValue}, Cohen's d=${sig.cohensD}`}
        className="ml-1 inline-block px-1 py-0.5 rounded bg-slate-100 text-slate-600 text-[9px] font-semibold"
      >
        p&lt;.01
      </span>
    );
  }
  if (sig.significant === 'P05') {
    return (
      <span
        title={`Welch's t=${sig.tStat}, p=${sig.pValue}, Cohen's d=${sig.cohensD}`}
        className="ml-1 inline-block px-1 py-0.5 rounded bg-slate-100 text-slate-500 text-[9px] font-semibold"
      >
        p&lt;.05
      </span>
    );
  }
  return (
    <span
      title={`통계적 비유의 또는 소표본 (t=${sig.tStat}, p=${sig.pValue})`}
      className="ml-1 inline-block px-1 py-0.5 rounded bg-amber-50 text-amber-700 text-[9px] font-medium"
    >
      {sig.lowSampleWarning ? '소표본' : 'n.s.'}
    </span>
  );
}

function GroupedBarSvg({
  domains,
  selectedDomain,
  onSelectDomain,
}: {
  domains: DomainLikertStats[];
  selectedDomain: string | null;
  onSelectDomain: (d: string) => void;
}) {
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
        const isSelected = selectedDomain === d.domain;
        const bars = [
          { key: 'STUDENT', val: d.student?.mean ?? null, color: COLORS.STUDENT, offset: -barW - 3 },
          { key: 'PARENT', val: d.parent?.mean ?? null, color: COLORS.PARENT, offset: 0 },
          { key: 'TEACHER', val: d.teacher?.mean ?? null, color: COLORS.TEACHER, offset: barW + 3 },
        ];

        return (
          <g
            key={d.domain}
            onClick={() => onSelectDomain(d.domain)}
            className="cursor-pointer"
          >
            <rect
              x={padLeft + slotW * idx + 4}
              y={padTop - 8}
              width={slotW - 8}
              height={chartH + 10}
              rx={8}
              fill={
                isSelected
                  ? '#EFF6FF'
                  : d.isBlindSpot
                    ? '#FEF2F2'
                    : d.isTeacherBurnoutGap
                      ? '#F5F3FF'
                      : 'transparent'
              }
              stroke={isSelected ? '#1B365D' : 'none'}
              strokeWidth={isSelected ? 1.5 : 0}
              opacity={isSelected ? 0.95 : 0.78}
            />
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
                      {d.domain} {b.key}: {b.val.toFixed(2)}점 (클릭하여 상세 드릴다운)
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
                isSelected
                  ? 'fill-[#1B365D]'
                  : d.isBlindSpot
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

function DumbbellGapChart({
  domains,
  selectedDomain,
  onSelectDomain,
}: {
  domains: DomainLikertStats[];
  selectedDomain: string | null;
  onSelectDomain: (d: string) => void;
}) {
  const sorted = [...domains].sort(
    (a, b) => Math.max(b.gapMax, Math.abs(b.gapMin)) - Math.max(a.gapMax, Math.abs(a.gapMin)),
  );
  const toPct = (score: number) => ((Math.max(1, Math.min(5, score)) - 1) / 4) * 100;

  return (
    <div className="space-y-2.5">
      {sorted.map((d) => {
        const vals = [d.student?.mean, d.parent?.mean, d.teacher?.mean].filter(
          (v): v is number => typeof v === 'number',
        );
        const minV = vals.length > 0 ? Math.min(...vals) : 3;
        const maxV = vals.length > 0 ? Math.max(...vals) : 3;
        const isSelected = selectedDomain === d.domain;

        return (
          <button
            key={d.domain}
            type="button"
            onClick={() => onSelectDomain(d.domain)}
            className={`w-full text-left rounded-xl p-2 transition-colors cursor-pointer space-y-1 ${
              isSelected
                ? 'bg-sky-50 ring-1 ring-[#1B365D]'
                : 'hover:bg-slate-50'
            }`}
          >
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

            <div className="relative h-6 rounded-lg bg-slate-100/90 px-2 flex items-center">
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
                  className="absolute -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-blue-600 border-2 border-white shadow-xs"
                />
              )}
              {d.parent && (
                <div
                  style={{ left: `${toPct(d.parent.mean)}%` }}
                  title={`학부모: ${d.parent.mean.toFixed(2)}점`}
                  className="absolute -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-teal-600 border-2 border-white shadow-xs"
                />
              )}
              {d.teacher && (
                <div
                  style={{ left: `${toPct(d.teacher.mean)}%` }}
                  title={`교직원: ${d.teacher.mean.toFixed(2)}점`}
                  className="absolute -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-amber-600 border-2 border-white shadow-xs"
                />
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}

export function ThreePartyChartTab({ report, archivedReports = [] }: ThreePartyChartTabProps) {
  const { quantSummary, topicClusters } = report;
  const [chartType, setChartType] = useState<'bar' | 'radar'>('bar');
  const [selectedDomain, setSelectedDomain] = useState<string | null>(null);
  const [detailMode, setDetailMode] = useState<'QUESTIONS' | 'ALIGNED' | 'SUBGROUPS' | 'TREND'>('QUESTIONS');
  const [showDetailPanel, setShowDetailPanel] = useState(false);
  const tableCaptionId = useId();
  const burnoutDomains = quantSummary.teacherBurnoutDomains ?? [];
  const polarizedQuestions = quantSummary.polarizedQuestions ?? [];
  const alignedQuestions = quantSummary.alignedQuestions ?? [];
  const subgroupStats = quantSummary.subgroupStats ?? [];

  // Multi-year trend across saved archive reports for the same school (up to 3 distinct years)
  const multiYearReports = useMemo(() => {
    const byYear = new Map<number, CurriculumEvalReport>();
    for (const r of archivedReports) {
      if (r.schoolProfile.schoolName === report.schoolProfile.schoolName) {
        if (!byYear.has(r.schoolProfile.academicYear)) {
          byYear.set(r.schoolProfile.academicYear, r);
        }
      }
    }
    byYear.set(report.schoolProfile.academicYear, report);
    return [...byYear.values()].sort((a, b) => a.schoolProfile.academicYear - b.schoolProfile.academicYear).slice(-3);
  }, [archivedReports, report]);

  const drillDomainStat = selectedDomain
    ? quantSummary.domainScores.find((d) => d.domain === selectedDomain) ?? null
    : null;
  const drillQuestions = selectedDomain
    ? quantSummary.questionScores.filter((q) => q.domain === selectedDomain)
    : [];
  const drillCluster = selectedDomain
    ? topicClusters.find((c) => c.topic === selectedDomain) ?? null
    : null;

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
            공통 문항 매칭 {alignedQuestions.length}쌍 · 양극화 {polarizedQuestions.length}건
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

      {/* Charts Grid (Interactive Drill-down) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">영역별 3주체 만족도 비교 (영역 클릭 → 드릴다운)</h3>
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
            <GroupedBarSvg
              domains={quantSummary.domainScores}
              selectedDomain={selectedDomain}
              onSelectDomain={(d) => setSelectedDomain((cur) => (cur === d ? null : d))}
            />
          ) : (
            <RadarSvg domains={quantSummary.domainScores} />
          )}
        </div>

        <div className="xl:col-span-5 rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">양방향 인식 괴리 덤벨 차트</h3>
            <p className="text-xs text-slate-500">
              행 클릭 시 해당 영역의 응답 분포(1~5점)와 주관식 목소리를 아래에서 즉시 확인합니다
            </p>
          </div>
          <DumbbellGapChart
            domains={quantSummary.domainScores}
            selectedDomain={selectedDomain}
            onSelectDomain={(d) => setSelectedDomain((cur) => (cur === d ? null : d))}
          />
        </div>
      </div>

      {/* Interactive Domain Drill-Down Card */}
      {drillDomainStat && (
        <section className="rounded-2xl bg-sky-50/70 border-2 border-[#1B365D]/30 p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-bold text-[#1B365D] uppercase">영역 심층 드릴다운</span>
              <h3 className="text-base font-extrabold text-slate-900">
                {drillDomainStat.domain} — 1~5점 응답 분포 · 세부 문항 · 주관식 목소리
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setSelectedDomain(null)}
              aria-label="드릴다운 닫기"
              className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {(['STUDENT', 'PARENT', 'TEACHER'] as RespondentGroup[]).map((g) => {
              const m =
                g === 'STUDENT'
                  ? drillDomainStat.student
                  : g === 'PARENT'
                    ? drillDomainStat.parent
                    : drillDomainStat.teacher;
              return (
                <div key={g} className="rounded-xl bg-white border border-slate-200 p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>{RESPONDENT_GROUP_LABELS[g]} 응답 분포</span>
                    <span className="tabular-nums text-[#1B365D]">
                      {m ? `평균 ${m.mean.toFixed(2)} (N=${m.count})` : '미참여'}
                    </span>
                  </div>
                  {m ? <DistributionBar metric={m} /> : <p className="text-[11px] text-slate-400">데이터 없음</p>}
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl bg-white border border-slate-200 p-3.5 space-y-2">
              <h4 className="text-xs font-bold text-slate-800">해당 영역 세부 문항 ({drillQuestions.length}건)</h4>
              <div className="space-y-1.5 max-h-44 overflow-y-auto">
                {drillQuestions
                  .sort((a, b) => a.metric.mean - b.metric.mean)
                  .map((q) => (
                    <div key={`${q.group}-${q.columnName}`} className="flex items-center justify-between gap-2 text-xs border-b border-slate-100 pb-1">
                      <span className="truncate text-slate-700">
                        <strong className="text-slate-500">[{RESPONDENT_GROUP_LABELS[q.group]}]</strong> {q.columnName}
                      </span>
                      <span className="font-bold tabular-nums shrink-0 text-slate-900">
                        {q.metric.mean.toFixed(2)}점
                      </span>
                    </div>
                  ))}
              </div>
            </div>

            <div className="rounded-xl bg-white border border-slate-200 p-3.5 space-y-2">
              <h4 className="text-xs font-bold text-slate-800">
                관련 주관식 대표 목소리 ({drillCluster?.totalMentions ?? 0}건)
              </h4>
              {drillCluster && drillCluster.sampleQuotes.length > 0 ? (
                <ul className="space-y-1.5 text-xs text-slate-700 max-h-44 overflow-y-auto">
                  {drillCluster.sampleQuotes.slice(0, 4).map((q) => (
                    <li key={q.id} className="pl-2.5 border-l-2 border-[#1B365D]/40 leading-relaxed">
                      <span className="font-bold text-[#1B365D]">[{RESPONDENT_GROUP_LABELS[q.group]}]</span> {q.text}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-slate-400">해당 영역에 분류된 주관식 의견이 없습니다.</p>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Detailed Statistical & YoY Table */}
      <div className="rounded-2xl bg-white border border-slate-200/90 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 id={tableCaptionId} className="text-sm font-bold text-slate-900">
              영역별 3주체 정량 통계 · Welch's t-검정 유의성 · 전년 대비 증감표
            </h3>
            <p className="text-xs text-slate-500">
              3주체 균등 가중 평균(μ)·표준편차(σ)·양방향 Gap과 통계적 유의성(p-value)을 클라이언트에서 결정론적으로 산출
              {quantSummary.yoyReferenceYear ? ` · ${quantSummary.yoyReferenceYear}학년도 아카이브 자동 비교 적용` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowDetailPanel((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B365D] hover:underline cursor-pointer"
          >
            <span>
              심층 분석 탭(세부문항·공통문항 매칭·하위집단 교차분석·다년도 추이) {showDetailPanel ? '접기' : '펼치기'}
            </span>
            {showDetailPanel ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        <div tabIndex={0} role="region" aria-labelledby={tableCaptionId} className="eval-table-wrapper">
          <table className="w-full text-xs text-left border-collapse min-w-[820px]">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th scope="col" className="px-4 py-3 font-bold">평가 영역</th>
                <th scope="col" className="px-3 py-3 font-bold text-right text-blue-700">학생 (μ / σ)</th>
                <th scope="col" className="px-3 py-3 font-bold text-right text-teal-700">학부모 (μ / σ)</th>
                <th scope="col" className="px-3 py-3 font-bold text-right text-amber-700">교직원 (μ / σ)</th>
                <th scope="col" className="px-3 py-3 font-bold text-right">균등 긍정률</th>
                <th scope="col" className="px-3 py-3 font-bold text-right">Gap(교-학) · 유의성</th>
                <th scope="col" className="px-3 py-3 font-bold text-right">Gap(교-부) · 유의성</th>
                <th scope="col" className="px-4 py-3 font-bold text-right">전년 대비(Δ)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {quantSummary.domainScores.map((d) => (
                <tr
                  key={d.domain}
                  onClick={() => setSelectedDomain((cur) => (cur === d.domain ? null : d.domain))}
                  className={`cursor-pointer ${
                    d.isBlindSpot
                      ? 'bg-red-50/40 hover:bg-red-50/70'
                      : d.isTeacherBurnoutGap
                        ? 'bg-violet-50/40 hover:bg-violet-50/70'
                        : 'hover:bg-slate-50/70'
                  }`}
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
                    className={`px-3 py-3 text-right font-bold whitespace-nowrap ${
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
                    <SignificanceBadge sig={d.sigTeacherStudent} />
                  </td>
                  <td
                    className={`px-3 py-3 text-right font-bold whitespace-nowrap ${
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
                    <SignificanceBadge sig={d.sigTeacherParent} />
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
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

        {/* Advanced Analytics Sub-Tabs */}
        {showDetailPanel && (
          <div className="border-t border-slate-200 p-4 bg-slate-50/70 space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'QUESTIONS', label: `세부 문항 & 양극화 (${quantSummary.questionScores.length})`, Icon: Split },
                  { id: 'ALIGNED', label: `공통 문항 1:1 매칭 (${alignedQuestions.length})`, Icon: GitCompareArrows },
                  { id: 'SUBGROUPS', label: `하위 집단 교차분석 (${subgroupStats.length})`, Icon: Users },
                  { id: 'TREND', label: `다년도 추이 (${multiYearReports.length}개년)`, Icon: LineChart },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setDetailMode(id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    detailMode === id
                      ? 'bg-[#1B365D] text-white border-[#1B365D]'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {detailMode === 'QUESTIONS' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-96 overflow-y-auto">
                {[...quantSummary.questionScores]
                  .sort((a, b) => a.metric.mean - b.metric.mean)
                  .map((q) => (
                    <div
                      key={`${q.group}-${q.columnName}`}
                      className="bg-white border border-slate-200/80 rounded-xl p-3 text-xs space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-[10px] font-bold text-slate-500 mr-1.5">
                            [{RESPONDENT_GROUP_LABELS[q.group]} · {q.domain}]
                          </span>
                          <span className="text-slate-800">{q.columnName}</span>
                          {q.metric.isPolarized && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-orange-100 text-orange-800 text-[10px] font-bold">
                              양극화 주의
                            </span>
                          )}
                          {q.reverseScored && (
                            <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 text-[10px] font-semibold">
                              역채점
                            </span>
                          )}
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                          <div className={`font-bold ${q.metric.mean < 3.5 ? 'text-red-600' : 'text-slate-900'}`}>
                            {q.metric.mean.toFixed(2)}점
                          </div>
                        </div>
                      </div>
                      <DistributionBar metric={q.metric} />
                    </div>
                  ))}
              </div>
            )}

            {detailMode === 'ALIGNED' && (
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {alignedQuestions.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center">
                    3주체 간 공통으로 매칭된 문항이 없습니다.
                  </p>
                ) : (
                  alignedQuestions.map((aq) => (
                    <div
                      key={aq.id}
                      className={`rounded-xl border bg-white p-3 text-xs flex flex-col lg:flex-row lg:items-center justify-between gap-2 ${
                        aq.isBlindSpot ? 'border-red-200' : 'border-slate-200'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[#1B365D] font-bold text-[10px] mr-1.5">
                          {aq.domain}
                        </span>
                        <span className="font-semibold text-slate-900">{aq.canonicalLabel}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 tabular-nums shrink-0">
                        <span className="text-blue-700">학생 {aq.student ? aq.student.metric.mean.toFixed(2) : '-'}</span>
                        <span className="text-teal-700">학부모 {aq.parent ? aq.parent.metric.mean.toFixed(2) : '-'}</span>
                        <span className="text-amber-700">교직원 {aq.teacher ? aq.teacher.metric.mean.toFixed(2) : '-'}</span>
                        <span
                          className={`font-bold px-2 py-0.5 rounded ${
                            aq.isBlindSpot
                              ? 'bg-red-100 text-red-700'
                              : aq.isTeacherBurnoutGap
                                ? 'bg-violet-100 text-violet-700'
                                : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {aq.isTeacherBurnoutGap && !aq.isBlindSpot
                            ? `소진 ${aq.gapMin.toFixed(2)}`
                            : `Gap +${aq.gapMax.toFixed(2)}`}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {detailMode === 'SUBGROUPS' && (
              <div className="space-y-3">
                <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-emerald-600" />
                  개인 식별 방지를 위해 응답자 수 N &lt; {quantSummary.kAnonymityThreshold ?? 5}인 하위 집단은 자동 비공개(k-익명성) 처리됩니다.
                </p>
                {subgroupStats.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center">
                    설문 파일에 학년·부서·구분 등 '교차분석 기준(SEGMENT)' 열이 없어 하위 집단 통계가 생성되지 않았습니다.
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="px-3 py-2 font-bold">주체 · 세부 집단</th>
                          <th className="px-2 py-2 font-bold text-right">응답 N</th>
                          {quantSummary.domainScores.map((d) => (
                            <th key={d.domain} className="px-2.5 py-2 font-bold text-right whitespace-nowrap">
                              {d.domain}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 tabular-nums">
                        {subgroupStats.map((sg) => (
                          <tr key={`${sg.group}-${sg.segmentColumn}-${sg.segmentValue}`}>
                            <td className="px-3 py-2 font-semibold text-slate-800 whitespace-nowrap">
                              [{RESPONDENT_GROUP_LABELS[sg.group]}] {sg.segmentColumn}: {sg.segmentValue}
                            </td>
                            <td className="px-2 py-2 text-right text-slate-600">{sg.respondentCount}명</td>
                            {sg.suppressed ? (
                              <td
                                colSpan={quantSummary.domainScores.length}
                                className="px-3 py-2 text-center text-amber-700 bg-amber-50/50 font-medium"
                              >
                                표본 소규모 비공개 (N &lt; {quantSummary.kAnonymityThreshold ?? 5} · 익명성 보호)
                              </td>
                            ) : (
                              quantSummary.domainScores.map((d) => {
                                const stat = sg.domainMeans[d.domain];
                                return (
                                  <td
                                    key={d.domain}
                                    className={`px-2.5 py-2 text-right font-semibold ${
                                      stat && stat.mean < 3.4 ? 'text-red-600' : 'text-slate-700'
                                    }`}
                                  >
                                    {stat ? stat.mean.toFixed(2) : '-'}
                                  </td>
                                );
                              })
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {detailMode === 'TREND' && (
              <div className="space-y-3">
                {multiYearReports.length < 2 ? (
                  <p className="text-xs text-slate-500 py-4 text-center">
                    동일 학교({report.schoolProfile.schoolName})의 다른 학년도 리포트가 아카이브에 2개년 이상 저장되면 연도별 영역 추이표가 자동으로 표시됩니다.
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="px-3 py-2 font-bold">평가 영역</th>
                          {multiYearReports.map((r) => (
                            <th key={r.id} className="px-3 py-2 font-bold text-right">
                              {r.schoolProfile.academicYear}학년도
                            </th>
                          ))}
                          <th className="px-3 py-2 font-bold text-right">누적 변화</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 tabular-nums">
                        {quantSummary.domainScores.map((d) => {
                          const vals = multiYearReports.map(
                            (r) => r.quantSummary.domainScores.find((x) => x.domain === d.domain)?.overallMean,
                          );
                          const first = vals.find((v) => v !== undefined);
                          const last = vals[vals.length - 1];
                          const delta = first !== undefined && last !== undefined ? last - first : null;
                          return (
                            <tr key={d.domain}>
                              <td className="px-3 py-2 font-bold text-slate-800">{d.domain}</td>
                              {vals.map((v, idx) => (
                                <td key={idx} className="px-3 py-2 text-right text-slate-700">
                                  {v !== undefined ? v.toFixed(2) : '-'}
                                </td>
                              ))}
                              <td
                                className={`px-3 py-2 text-right font-bold ${
                                  delta === null
                                    ? 'text-slate-400'
                                    : delta > 0
                                      ? 'text-emerald-600'
                                      : delta < 0
                                        ? 'text-red-600'
                                        : 'text-slate-500'
                                }`}
                              >
                                {delta !== null ? `${delta > 0 ? '+' : ''}${delta.toFixed(2)}` : '-'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
