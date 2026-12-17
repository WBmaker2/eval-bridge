import Papa from 'papaparse';
import {
  DEFAULT_EVAL_DOMAINS,
  normalizeDomainList,
  RESPONDENT_GROUP_LABELS,
  SENTIMENT_LABELS,
  type EvalDomain,
  type OpenEndedClassification,
  type RespondentGroup,
  type SentimentType,
  type TopicCluster,
} from '../../types/evalBridge';
import { round2 } from './likertStats';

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
