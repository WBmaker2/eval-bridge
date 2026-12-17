import { useMemo, useState } from 'react';
import { FileSpreadsheet, Filter, MessageSquareQuote, Search, Tag } from 'lucide-react';
import {
  EVAL_DOMAINS,
  RESPONDENT_GROUP_LABELS,
  SENTIMENT_LABELS,
  type CurriculumEvalReport,
  type EvalDomain,
  type RespondentGroup,
  type SentimentType,
} from '../../types/evalBridge';
import { buildOpenEndedClassificationCsv } from '../../services/stats/topicAggregator';

interface OpenEndedExplorerTabProps {
  report: CurriculumEvalReport;
}

const SENTIMENT_BADGE: Record<SentimentType, string> = {
  POSITIVE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  SUGGESTION: 'bg-blue-50 text-blue-700 border-blue-200',
  CONCERN: 'bg-red-50 text-red-700 border-red-200',
  NEUTRAL: 'bg-slate-100 text-slate-600 border-slate-200',
};

const GROUP_BADGE: Record<RespondentGroup, string> = {
  STUDENT: 'bg-blue-50 text-blue-700 border-blue-200',
  PARENT: 'bg-teal-50 text-teal-700 border-teal-200',
  TEACHER: 'bg-amber-50 text-amber-800 border-amber-200',
};

export function OpenEndedExplorerTab({ report }: OpenEndedExplorerTabProps) {
  const { topicClusters, openEndedClassifications } = report;

  const [selectedGroup, setSelectedGroup] = useState<RespondentGroup | 'ALL'>('ALL');
  const [selectedSentiment, setSelectedSentiment] = useState<SentimentType | 'ALL'>('ALL');
  const [selectedTopic, setSelectedTopic] = useState<EvalDomain | 'ALL'>('ALL');
  const [onlyRepresentative, setOnlyRepresentative] = useState(false);
  const [query, setQuery] = useState('');

  const maxTopicMentions = Math.max(1, ...topicClusters.map((c) => c.totalMentions));

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return openEndedClassifications.filter((item) => {
      if (selectedGroup !== 'ALL' && item.group !== selectedGroup) return false;
      if (selectedSentiment !== 'ALL' && item.sentiment !== selectedSentiment) return false;
      if (selectedTopic !== 'ALL' && item.topic !== selectedTopic) return false;
      if (onlyRepresentative && !item.isRepresentativeQuote) return false;
      if (
        q &&
        !item.redactedText.toLowerCase().includes(q) &&
        !item.subKeyword.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [
    openEndedClassifications,
    selectedGroup,
    selectedSentiment,
    selectedTopic,
    onlyRepresentative,
    query,
  ]);

  const handleDownloadFilteredCsv = () => {
    const csv = buildOpenEndedClassificationCsv(filteredItems);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${report.schoolProfile.academicYear}_${report.schoolProfile.schoolName}_주관식분류.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-6">
      {/* Topic Clusters Overview */}
      <section className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              토픽별 주관식 언급 빈도 및 3주체·감성 분포 (총 {openEndedClassifications.length}건)
            </h3>
            <p className="text-xs text-slate-500">
              토픽 막대를 클릭하면 하단 여론 탐색기가 해당 영역으로 즉시 필터링됩니다.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadFilteredCsv}
            disabled={filteredItems.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>주관식 분류 CSV 다운로드 ({filteredItems.length}건)</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {topicClusters.map((cluster) => {
            const isSelected = selectedTopic === cluster.topic;
            const widthPct = Math.max(8, Math.round((cluster.totalMentions / maxTopicMentions) * 100));
            return (
              <button
                key={cluster.topic}
                type="button"
                onClick={() => setSelectedTopic(isSelected ? 'ALL' : cluster.topic)}
                className={`text-left rounded-xl border p-4 transition-all cursor-pointer ${
                  isSelected
                    ? 'border-[#1B365D] bg-[#1B365D]/[0.04] ring-1 ring-[#1B365D]'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-bold text-slate-900">{cluster.topic}</span>
                  <span className="text-xs font-bold text-[#1B365D] tabular-nums">
                    {cluster.totalMentions}건
                  </span>
                </div>

                {/* Stacked Bar by Respondent Group */}
                <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden mb-2">
                  <div className="h-full flex" style={{ width: `${widthPct}%` }}>
                    {cluster.byGroupCounts.STUDENT > 0 && (
                      <div
                        style={{
                          width: `${(cluster.byGroupCounts.STUDENT / cluster.totalMentions) * 100}%`,
                        }}
                        className="bg-blue-600"
                        title={`학생 ${cluster.byGroupCounts.STUDENT}건`}
                      />
                    )}
                    {cluster.byGroupCounts.PARENT > 0 && (
                      <div
                        style={{
                          width: `${(cluster.byGroupCounts.PARENT / cluster.totalMentions) * 100}%`,
                        }}
                        className="bg-teal-600"
                        title={`학부모 ${cluster.byGroupCounts.PARENT}건`}
                      />
                    )}
                    {cluster.byGroupCounts.TEACHER > 0 && (
                      <div
                        style={{
                          width: `${(cluster.byGroupCounts.TEACHER / cluster.totalMentions) * 100}%`,
                        }}
                        className="bg-amber-600"
                        title={`교직원 ${cluster.byGroupCounts.TEACHER}건`}
                      />
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 tabular-nums mb-2">
                  <span>
                    학생 {cluster.byGroupCounts.STUDENT} · 학부모 {cluster.byGroupCounts.PARENT} · 교직원{' '}
                    {cluster.byGroupCounts.TEACHER}
                  </span>
                  <span>
                    <span className="text-emerald-700 font-semibold">
                      긍정 {cluster.sentimentRatio.POSITIVE}%
                    </span>{' '}
                    / <span className="text-blue-700 font-semibold">건의 {cluster.sentimentRatio.SUGGESTION}%</span> /{' '}
                    <span className="text-red-700 font-semibold">우려 {cluster.sentimentRatio.CONCERN}%</span>
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {cluster.topKeywords.slice(0, 4).map((kw) => (
                    <span
                      key={kw.keyword}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-medium"
                    >
                      <Tag className="w-2.5 h-2.5 text-slate-400" />
                      {kw.keyword} ({kw.count})
                    </span>
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Filter Bar & Response Feed */}
      <section className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 mr-1">
            <Filter className="w-4 h-4 text-[#1B365D]" />
            <span>여론 필터</span>
          </div>

          <select
            aria-label="응답 주체 필터"
            value={selectedGroup}
            onChange={(e) => setSelectedGroup(e.target.value as RespondentGroup | 'ALL')}
            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
          >
            <option value="ALL">전체 주체</option>
            <option value="STUDENT">학생</option>
            <option value="PARENT">학부모</option>
            <option value="TEACHER">교직원</option>
          </select>

          <select
            aria-label="감성 유형 필터"
            value={selectedSentiment}
            onChange={(e) => setSelectedSentiment(e.target.value as SentimentType | 'ALL')}
            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
          >
            <option value="ALL">전체 감성</option>
            <option value="CONCERN">불만·우려</option>
            <option value="SUGGESTION">건의</option>
            <option value="POSITIVE">긍정</option>
            <option value="NEUTRAL">중립</option>
          </select>

          <select
            aria-label="토픽 영역 필터"
            value={selectedTopic}
            onChange={(e) => setSelectedTopic(e.target.value as EvalDomain | 'ALL')}
            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
          >
            <option value="ALL">전체 토픽</option>
            {EVAL_DOMAINS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyRepresentative}
              onChange={(e) => setOnlyRepresentative(e.target.checked)}
              className="rounded border-slate-300 accent-[#1B365D]"
            />
            <span>보고서 대표 인용 추천만</span>
          </label>

          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="키워드·내용 검색 (예: 수행평가, 화장실)"
              className="w-full rounded-xl border border-slate-300 pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#1B365D]/25"
            />
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>
            검색 결과 <strong className="text-slate-900 tabular-nums">{filteredItems.length}건</strong> (모든 개인정보 비식별 처리 완료)
          </span>
          {(selectedGroup !== 'ALL' ||
            selectedSentiment !== 'ALL' ||
            selectedTopic !== 'ALL' ||
            onlyRepresentative ||
            query) && (
            <button
              type="button"
              onClick={() => {
                setSelectedGroup('ALL');
                setSelectedSentiment('ALL');
                setSelectedTopic('ALL');
                setOnlyRepresentative(false);
                setQuery('');
              }}
              className="text-[#1B365D] font-semibold hover:underline cursor-pointer"
            >
              필터 초기화
            </button>
          )}
        </div>

        {filteredItems.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            조건에 맞는 주관식 응답이 없습니다.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[540px] overflow-y-auto pr-1">
            {filteredItems.slice(0, 120).map((item) => (
              <article
                key={item.id}
                className="rounded-xl border border-slate-200/90 p-3.5 bg-slate-50/40 hover:bg-white transition-colors space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${GROUP_BADGE[item.group]}`}
                    >
                      {RESPONDENT_GROUP_LABELS[item.group]}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${SENTIMENT_BADGE[item.sentiment]}`}
                    >
                      {SENTIMENT_LABELS[item.sentiment]}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-semibold">
                      {item.topic}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400">{item.id}</span>
                </div>

                <p className="text-xs text-slate-800 leading-relaxed">{item.redactedText}</p>

                <div className="flex items-center justify-between text-[11px] pt-1">
                  <span className="inline-flex items-center gap-1 font-semibold text-[#1B365D]">
                    <Tag className="w-3 h-3" />
                    {item.subKeyword}
                  </span>
                  {item.isRepresentativeQuote && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                      <MessageSquareQuote className="w-3 h-3" />
                      대표 인용 추천
                    </span>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
        {filteredItems.length > 120 && (
          <p className="text-[11px] text-center text-slate-400">
            화면 성능을 위해 상위 120건만 표시합니다. 전체 {filteredItems.length}건은 CSV로 다운로드해 확인하세요.
          </p>
        )}
      </section>
    </div>
  );
}
