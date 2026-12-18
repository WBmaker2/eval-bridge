import Papa from 'papaparse';
import {
  DEFAULT_EVAL_DOMAINS,
  normalizeDomainList,
  RESPONDENT_GROUP_LABELS,
  SENTIMENT_LABELS,
  type CurriculumEvalReport,
  type EvalDomain,
  type OpenEndedClassification,
  type RespondentGroup,
  type SentimentType,
  type TopicCluster,
} from '../../types/evalBridge';
import { round2 } from './likertStats';

/**
 * Automatically normalizes near-duplicate subKeywords within the same topic
 * (e.g., "화장실 청결 개선" -> "화장실 청결") by mapping lower-frequency suffixed variants
 * to the highest-frequency canonical root keyword.
 */
export function normalizeAndMergeSimilarKeywords(
  classifications: OpenEndedClassification[],
): OpenEndedClassification[] {
  const countsByTopic = new Map<string, Map<string, number>>();
  for (const item of classifications) {
    const kw = item.subKeyword.trim();
    if (!kw) continue;
    const map = countsByTopic.get(item.topic) ?? new Map<string, number>();
    map.set(kw, (map.get(kw) ?? 0) + 1);
    countsByTopic.set(item.topic, map);
  }

  const stripSuffix = (kw: string) =>
    kw
      .replace(/\s*(개선|강화|확대|요청|필요|문제|부족|불만|관련|건의|제안|방안|관리)$/g, '')
      .replace(/\s+/g, ' ')
      .trim();

  const redirectMap = new Map<string, string>();
  for (const [topic, freqMap] of countsByTopic.entries()) {
    const sorted = [...freqMap.entries()].sort((a, b) => b[1] - a[1]);
    const canonicalByStem = new Map<string, string>();
    for (const [kw] of sorted) {
      const stem = stripSuffix(kw);
      if (stem.length >= 2) {
        const existing = canonicalByStem.get(stem);
        if (existing) {
          redirectMap.set(`${topic}::${kw}`, existing);
        } else {
          canonicalByStem.set(stem, kw);
        }
      }
    }
  }

  return classifications.map((item) => {
    const canonical = redirectMap.get(`${item.topic}::${item.subKeyword.trim()}`);
    return canonical ? { ...item, subKeyword: canonical } : item;
  });
}

/**
 * Manually merges selected source keywords into a single canonical target keyword.
 */
export function mergeOpenEndedKeywords(
  classifications: OpenEndedClassification[],
  sourceKeywords: string[],
  targetKeyword: string,
): OpenEndedClassification[] {
  const target = targetKeyword.trim();
  if (!target || sourceKeywords.length === 0) return classifications;
  const sourceSet = new Set(sourceKeywords.map((s) => s.trim()));
  return classifications.map((item) =>
    sourceSet.has(item.subKeyword.trim())
      ? { ...item, subKeyword: target, manuallyEdited: true }
      : item,
  );
}

/**
 * Deterministically aggregates Stage 1 open-ended classifications into topic clusters
 * with exact respondent group counts, sentiment ratios, top keywords, and representative quotes.
 */
export function aggregateTopicClusters(
  classifications: OpenEndedClassification[],
  activeDomains?: string[],
): TopicCluster[] {
  const orderedDomains = normalizeDomainList(activeDomains ?? [...DEFAULT_EVAL_DOMAINS]);
  for (const item of classifications) {
    if (item.topic && !orderedDomains.includes(item.topic)) {
      const etcIdx = orderedDomains.indexOf('기타');
      if (etcIdx >= 0) orderedDomains.splice(etcIdx, 0, item.topic);
      else orderedDomains.push(item.topic);
    }
  }

  const byTopic = new Map<EvalDomain, OpenEndedClassification[]>();
  for (const domain of orderedDomains) {
    byTopic.set(domain, []);
  }

  for (const item of classifications) {
    const bucket = byTopic.get(item.topic) ?? byTopic.get('기타')!;
    bucket.push(item);
  }

  const clusters: TopicCluster[] = [];

  for (const topic of orderedDomains) {
    const list = byTopic.get(topic) ?? [];
    if (list.length === 0) continue;

    const byGroupCounts: Record<RespondentGroup, number> = {
      STUDENT: 0,
      PARENT: 0,
      TEACHER: 0,
    };

    const sentimentCounts: Record<SentimentType, number> = {
      POSITIVE: 0,
      SUGGESTION: 0,
      CONCERN: 0,
      NEUTRAL: 0,
    };

    const keywordCounts = new Map<string, number>();

    for (const item of list) {
      byGroupCounts[item.group] += 1;
      sentimentCounts[item.sentiment] += 1;
      const kw = item.subKeyword.trim();
      if (kw) {
        keywordCounts.set(kw, (keywordCounts.get(kw) ?? 0) + 1);
      }
    }

    const total = list.length;
    const sentimentRatio: Record<SentimentType, number> = {
      POSITIVE: round2((sentimentCounts.POSITIVE / total) * 100),
      SUGGESTION: round2((sentimentCounts.SUGGESTION / total) * 100),
      CONCERN: round2((sentimentCounts.CONCERN / total) * 100),
      NEUTRAL: round2((sentimentCounts.NEUTRAL / total) * 100),
    };

    const topKeywords = [...keywordCounts.entries()]
      .map(([keyword, count]) => ({ keyword, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    const repQuotes = list.filter((x) => x.isRepresentativeQuote);
    const quotePool = repQuotes.length >= 3 ? repQuotes : list;
    const sortedQuotes = [...quotePool].sort((a, b) => {
      const weight = (s: SentimentType) =>
        s === 'CONCERN' ? 3 : s === 'SUGGESTION' ? 2 : s === 'POSITIVE' ? 1 : 0;
      const diff = weight(b.sentiment) - weight(a.sentiment);
      if (diff !== 0) return diff;
      return b.redactedText.length - a.redactedText.length;
    });

    const seenTexts = new Set<string>();
    const uniqueSortedQuotes = sortedQuotes.filter((q) => {
      const key = q.redactedText.replace(/\s+/g, ' ').trim();
      if (seenTexts.has(key)) return false;
      seenTexts.add(key);
      return true;
    });

    const sampleQuotes = uniqueSortedQuotes.slice(0, 6).map((q) => ({
      id: q.id,
      group: q.group,
      sentiment: q.sentiment,
      text: q.redactedText,
      subKeyword: q.subKeyword,
    }));

    clusters.push({
      topic,
      totalMentions: total,
      byGroupCounts,
      sentimentCounts,
      sentimentRatio,
      topKeywords,
      sampleQuotes,
    });
  }

  return clusters.sort((a, b) => b.totalMentions - a.totalMentions);
}

/**
 * Exports classified open-ended items as a UTF-8 BOM CSV string for Excel / Hangul spreadsheets.
 */
export function buildOpenEndedClassificationCsv(
  classifications: OpenEndedClassification[],
): string {
  const rows = classifications.map((item) => ({
    응답ID: item.id,
    응답주체: RESPONDENT_GROUP_LABELS[item.group],
    분류토픽: item.topic,
    감성유형: SENTIMENT_LABELS[item.sentiment],
    핵심쟁점: item.subKeyword,
    대표인용추천: item.isRepresentativeQuote ? '예' : '아니오',
    수동교정: item.manuallyEdited ? '예' : '아니오',
    비식별응답원문: item.redactedText,
  }));

  const csv = Papa.unparse(rows, { header: true });
  return `\uFEFF${csv}`;
}

/**
 * Generates an integrated multi-sheet Excel workbook (.xlsx) for school administration & budget planning:
 * Sheet 1: 3주체 영역통계, Sheet 2: 세부문항통계, Sheet 3: 주관식 분류 전체, Sheet 4: 차년도 개선과제 매트릭스, Sheet 5: 하위집단 교차분석(if present).
 */
export async function buildFullExcelWorkbookBlob(report: CurriculumEvalReport): Promise<Blob> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();

  // Sheet 1: 3-party Domain Stats
  const domainSheetRows = report.quantSummary.domainScores.map((d) => ({
    평가영역: d.domain,
    학생평균: d.student?.mean ?? '',
    학생표준편차: d.student?.stdDev ?? '',
    학생긍정률: d.student ? `${d.student.positiveRate}%` : '',
    학부모평균: d.parent?.mean ?? '',
    학부모표준편차: d.parent?.stdDev ?? '',
    학부모긍정률: d.parent ? `${d.parent.positiveRate}%` : '',
    교직원평균: d.teacher?.mean ?? '',
    교직원표준편차: d.teacher?.stdDev ?? '',
    교직원긍정률: d.teacher ? `${d.teacher.positiveRate}%` : '',
    '3주체균등평균': d.overallMean,
    '3주체균등긍정률': `${d.overallPositiveRate}%`,
    'Gap(교-학)': d.gapTeacherStudent ?? '',
    'Gap(교-부)': d.gapTeacherParent ?? '',
    통계유의성_교학: d.sigTeacherStudent
      ? `p=${d.sigTeacherStudent.pValue} (d=${d.sigTeacherStudent.cohensD})`
      : '',
    통계유의성_교부: d.sigTeacherParent
      ? `p=${d.sigTeacherParent.pValue} (d=${d.sigTeacherParent.cohensD})`
      : '',
    전년평균: d.previousYearMean ?? '',
    전년대비증감: d.yoyDelta ?? '',
    경고상태: d.isBlindSpot
      ? '수요자 체감 괴리(+0.5↑)'
      : d.isTeacherBurnoutGap
        ? '교직원 소진 신호(-0.5↓)'
        : '정상',
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(domainSheetRows), '3주체_영역통계');

  // Sheet 2: Question-level Stats (with 1..5 distribution & polarization)
  const qRows = report.quantSummary.questionScores.map((q) => ({
    응답주체: RESPONDENT_GROUP_LABELS[q.group],
    평가영역: q.domain,
    설문문항: q.columnName,
    응답수: q.metric.count,
    평균: q.metric.mean,
    표준편차: q.metric.stdDev,
    긍정률: `${q.metric.positiveRate}%`,
    부정률: `${q.metric.negativeRate}%`,
    '1점': q.metric.distribution[0],
    '2점': q.metric.distribution[1],
    '3점': q.metric.distribution[2],
    '4점': q.metric.distribution[3],
    '5점': q.metric.distribution[4],
    양극화경고: q.metric.isPolarized ? '예' : '아니오',
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(qRows), '세부문항통계');

  // Sheet 3: Open-ended Classifications
  const openRows = report.openEndedClassifications.map((c) => ({
    응답ID: c.id,
    응답주체: RESPONDENT_GROUP_LABELS[c.group],
    분류토픽: c.topic,
    감성유형: SENTIMENT_LABELS[c.sentiment],
    핵심쟁점: c.subKeyword,
    대표인용: c.isRepresentativeQuote ? '예' : '아니오',
    수동교정: c.manuallyEdited ? '예' : '아니오',
    비식별응답원문: c.redactedText,
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(openRows.length > 0 ? openRows : [{ 안내: '주관식 응답 없음' }]),
    '주관식_분류전체',
  );

  // Sheet 4: Next-Year Action Plan Matrix
  const planRows = report.nextYearActionPlan.map((a) => ({
    과제ID: a.id,
    우선순위: a.priority,
    평가영역: a.domain,
    현행문제점: a.currentIssue,
    차년도목표: a.nextYearGoal,
    세부추진방안: a.actionItems.map((x) => `• ${x}`).join('\n'),
    담당부서: a.ownerDepartment,
    추진시기: a.timeline,
    예산자원메모: a.budgetHint,
    성과검증지표: a.successMetric,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(planRows), '차년도_개선과제');

  // Sheet 5: Subgroup Cross-tab (with k-anonymity respected)
  const subgroups = report.quantSummary.subgroupStats ?? [];
  if (subgroups.length > 0) {
    const subRows = subgroups.map((sg) => {
      const row: Record<string, string | number> = {
        응답주체: RESPONDENT_GROUP_LABELS[sg.group],
        분류기준: sg.segmentColumn,
        세부집단: sg.segmentValue,
        응답인원: sg.respondentCount,
        익명성보호: sg.suppressed ? `비공개 (N<${report.quantSummary.kAnonymityThreshold ?? 5})` : '공개',
      };
      if (!sg.suppressed) {
        for (const [dom, stat] of Object.entries(sg.domainMeans)) {
          row[dom] = stat.mean;
        }
      }
      return row;
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(subRows), '하위집단_교차분석');
  }

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
