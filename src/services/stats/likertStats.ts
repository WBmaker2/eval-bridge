import {
  DEFAULT_EVAL_DOMAINS,
  normalizeDomainList,
  type AlignedQuestionComparison,
  type CurriculumEvalReport,
  type DomainLikertStats,
  type EvalDomain,
  type GapSignificance,
  type GroupMetric,
  type ParsedSurveyDataset,
  type QuantSummary,
  type QuestionLikertStats,
  type RespondentGroup,
  type SubgroupDomainStat,
} from '../../types/evalBridge';

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Standard normal CDF Φ(z) via Abramowitz & Stegun approximation (error < 7.5e-8).
 */
function normalCdf(z: number): number {
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const erf = 1 - (((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t) * Math.exp(-x * x);
  return 0.5 * (1 + sign * erf);
}

/**
 * Computes two-tailed Welch's t-test significance and Cohen's d effect size between two GroupMetrics.
 */
export function computeWelchSignificance(
  a: GroupMetric | null,
  b: GroupMetric | null,
): GapSignificance | null {
  if (!a || !b) return null;
  if (a.count < 2 || b.count < 2) {
    return { tStat: 0, pValue: 1, cohensD: 0, significant: 'NS', lowSampleWarning: true };
  }

  const varA = a.stdDev * a.stdDev;
  const varB = b.stdDev * b.stdDev;
  const se = Math.sqrt(varA / a.count + varB / b.count);
  const diff = a.mean - b.mean;

  const lowSampleWarning = a.count < 15 || b.count < 15;
  if (se < 1e-9) {
    const pVal = Math.abs(diff) > 1e-6 ? 0.0001 : 1;
    return {
      tStat: Math.abs(diff) > 1e-6 ? 99 : 0,
      pValue: pVal,
      cohensD: Math.abs(diff) > 1e-6 ? 2 : 0,
      significant: pVal < 0.01 ? 'P01' : pVal < 0.05 ? 'P05' : 'NS',
      lowSampleWarning,
    };
  }

  const tStat = diff / se;
  // Welch-Satterthwaite degrees of freedom
  const num = Math.pow(varA / a.count + varB / b.count, 2);
  const den =
    Math.pow(varA / a.count, 2) / Math.max(1, a.count - 1) +
    Math.pow(varB / b.count, 2) / Math.max(1, b.count - 1);
  const df = den > 0 ? num / den : a.count + b.count - 2;

  // Accurate Student-t -> standard normal Cornish-Fisher adjustment for df >= 2
  const absT = Math.abs(tStat);
  const zApprox =
    df >= 30
      ? absT
      : absT * (1 - 1 / (4 * df)) / Math.sqrt(1 + (absT * absT) / (2 * df));
  const pValue = Math.min(1, Math.max(0.0001, 2 * (1 - normalCdf(zApprox))));

  const pooledSd = Math.sqrt((varA + varB) / 2);
  const cohensD = pooledSd > 1e-9 ? diff / pooledSd : 0;

  return {
    tStat: round2(tStat),
    pValue: Math.round(pValue * 10000) / 10000,
    cohensD: round2(cohensD),
    significant: pValue < 0.01 ? 'P01' : pValue < 0.05 ? 'P05' : 'NS',
    lowSampleWarning,
  };
}

/**
 * Computes exact descriptive metrics for a 1..5 Likert numeric array
 * including 1..5 distribution and Polarization Index.
 */
export function computeGroupMetric(scores: number[]): GroupMetric | null {
  const valid = scores.filter((s) => Number.isFinite(s) && s >= 1 && s <= 5);
  const count = valid.length;
  if (count === 0) return null;

  const dist: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  let sum = 0;
  let positiveCount = 0;
  let negativeCount = 0;

  for (const s of valid) {
    sum += s;
    const rounded = Math.min(5, Math.max(1, Math.round(s)));
    dist[rounded - 1] += 1;
    // Note: 3.67 (3 on a 4-pt scale) rounds to 4 -> counted as positive; 2.33 rounds to 2 -> negative
    if (rounded >= 4) positiveCount += 1;
    if (rounded <= 2) negativeCount += 1;
  }

  const rawMean = sum / count;
  let sqDiffSum = 0;
  for (const s of valid) {
    const diff = s - rawMean;
    sqDiffSum += diff * diff;
  }
  const stdDev = Math.sqrt(sqDiffSum / count);
  const positiveRate = round2((positiveCount / count) * 100);
  const negativeRate = round2((negativeCount / count) * 100);
  const polarizationIndex = round2(Math.min(positiveRate, negativeRate) * 2);
  const isPolarized = positiveRate >= 25 && negativeRate >= 25 && stdDev >= 1.1;

  return {
    count,
    mean: round2(rawMean),
    stdDev: round2(stdDev),
    positiveRate,
    negativeRate,
    distribution: dist,
    polarizationIndex,
    isPolarized,
  };
}

function normalizeQuestionTokens(columnName: string): Set<string> {
  const stripped = columnName
    .replace(/\[[^\]]+\]/g, ' ')
    .replace(/^\d+[.)]\s*/, '')
    .replace(/[^가-힣a-zA-Z0-9\s]/g, ' ')
    .toLowerCase();
  const stop = new Set(['있다', '한다', '되었다', '이다', '학교', '우리', '대한', '통해', '매우', '잘', '및', '등']);
  const tokens = stripped
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !stop.has(t));
  return new Set(tokens);
}

function tokenJaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const t of a) {
    if (b.has(t)) inter += 1;
  }
  const union = a.size + b.size - inter;
  return union > 0 ? inter / union : 0;
}

/**
 * Matches common Likert items across Student / Parent / Teacher within the same domain
 * for pinpoint Item-to-Item 3-party comparison.
 */
export function computeAlignedQuestions(
  questionScores: QuestionLikertStats[],
): AlignedQuestionComparison[] {
  const byDomain = new Map<EvalDomain, QuestionLikertStats[]>();
  for (const q of questionScores) {
    const list = byDomain.get(q.domain) ?? [];
    list.push(q);
    byDomain.set(q.domain, list);
  }

  const aligned: AlignedQuestionComparison[] = [];
  let seq = 1;

  for (const [domain, list] of byDomain.entries()) {
    const clusters: Array<{
      tokens: Set<string>;
      items: Partial<Record<RespondentGroup, QuestionLikertStats>>;
      canonicalLabel: string;
    }> = [];

    // Order Teacher -> Student -> Parent so anchor labels are clear
    const ordered = [...list].sort((a, b) => {
      const rank = { TEACHER: 0, STUDENT: 1, PARENT: 2 };
      return rank[a.group] - rank[b.group];
    });

    for (const q of ordered) {
      const qTokens = normalizeQuestionTokens(q.columnName);
      let bestCluster: (typeof clusters)[number] | null = null;
      let bestSim = 0;

      for (const c of clusters) {
        if (c.items[q.group]) continue;
        // Exact match (ignoring leading bracket) OR high token overlap
        const cleanA = c.canonicalLabel.replace(/\[[^\]]+\]\s*/, '').trim();
        const cleanB = q.columnName.replace(/\[[^\]]+\]\s*/, '').trim();
        const sim = cleanA === cleanB ? 1 : tokenJaccard(c.tokens, qTokens);
        if (sim >= 0.4 && sim > bestSim) {
          bestSim = sim;
          bestCluster = c;
        }
      }

      if (bestCluster) {
        bestCluster.items[q.group] = q;
      } else {
        clusters.push({
          tokens: qTokens,
          items: { [q.group]: q },
          canonicalLabel: q.columnName.replace(/\[[^\]]+\]\s*/, '').trim(),
        });
      }
    }

    for (const c of clusters) {
      const participating = [c.items.STUDENT, c.items.PARENT, c.items.TEACHER].filter(Boolean);
      if (participating.length < 2) continue;

      const t = c.items.TEACHER?.metric.mean;
      const s = c.items.STUDENT?.metric.mean;
      const p = c.items.PARENT?.metric.mean;
      const gapTS = t !== undefined && s !== undefined ? round2(t - s) : null;
      const gapTP = t !== undefined && p !== undefined ? round2(t - p) : null;
      const gaps = [gapTS, gapTP].filter((g): g is number => g !== null);
      const gapMax = gaps.length > 0 ? round2(Math.max(...gaps)) : 0;
      const gapMin = gaps.length > 0 ? round2(Math.min(...gaps)) : 0;

      aligned.push({
        id: `AQ-${seq++}`,
        domain,
        canonicalLabel: c.canonicalLabel,
        student: c.items.STUDENT,
        parent: c.items.PARENT,
        teacher: c.items.TEACHER,
        gapTeacherStudent: gapTS,
        gapTeacherParent: gapTP,
        gapMax,
        gapMin,
        isBlindSpot: gapMax >= 0.5,
        isTeacherBurnoutGap: gapMin <= -0.5,
      });
    }
  }

  return aligned.sort(
    (a, b) => Math.max(b.gapMax, Math.abs(b.gapMin)) - Math.max(a.gapMax, Math.abs(a.gapMin)),
  );
}

/**
 * Computes Subgroup Cross-tab statistics per SEGMENT column (e.g. 학년, 구분, 부서)
 * with strict k-anonymity protection (subgroups with N < threshold are suppressed).
 */
export function computeSubgroupStats(
  datasets: Partial<Record<RespondentGroup, ParsedSurveyDataset | null>>,
  orderedDomains: string[],
  kAnonymityThreshold = 5,
): SubgroupDomainStat[] {
  const results: SubgroupDomainStat[] = [];
  const groups: RespondentGroup[] = ['STUDENT', 'PARENT', 'TEACHER'];

  for (const group of groups) {
    const ds = datasets[group];
    if (!ds) continue;
    const segmentCols = ds.columns.filter((c) => c.kind === 'SEGMENT');
    const likertCols = ds.columns.filter((c) => c.kind === 'LIKERT');
    if (segmentCols.length === 0 || likertCols.length === 0) continue;

    for (const segCol of segmentCols) {
      const byVal = new Map<string, typeof ds.rows>();
      for (const row of ds.rows) {
        const segVal = row.segments?.[segCol.columnName]?.trim();
        if (!segVal) continue;
        const list = byVal.get(segVal) ?? [];
        list.push(row);
        byVal.set(segVal, list);
      }

      const sortedVals = [...byVal.entries()].sort((a, b) => a[0].localeCompare(b[0], 'ko'));
      for (const [segmentValue, segRows] of sortedVals) {
        const respondentCount = segRows.length;
        const suppressed = respondentCount < kAnonymityThreshold;
        const domainMeans: Record<EvalDomain, { mean: number; count: number; positiveRate: number }> = {};

        if (!suppressed) {
          for (const domain of orderedDomains) {
            const colsForDomain = likertCols.filter((c) => c.domain === domain);
            if (colsForDomain.length === 0) continue;
            const scores: number[] = [];
            for (const row of segRows) {
              for (const col of colsForDomain) {
                const v = row.likertScores[col.columnName];
                if (v !== undefined) scores.push(v);
              }
            }
            const metric = computeGroupMetric(scores);
            if (metric) {
              domainMeans[domain] = {
                mean: metric.mean,
                count: respondentCount,
                positiveRate: metric.positiveRate,
              };
            }
          }
        }

        results.push({
          group,
          segmentColumn: segCol.columnName,
          segmentValue,
          respondentCount,
          suppressed,
          domainMeans,
        });
      }
    }
  }

  return results;
}

/**
 * Deterministically calculates 3-party domain statistics, question statistics,
 * bidirectional Blind Spot Gap indices, Welch's t-test significance, Polarization alerts,
 * Subgroup cross-tabs (with k-anonymity), Item-to-Item alignment, and Archive-based YoY deltas.
 */
export function computeQuantSummary(
  datasets: Partial<Record<RespondentGroup, ParsedSurveyDataset | null>>,
  previousYearBaseline: Partial<Record<EvalDomain, number>> = {},
  activeDomains?: string[],
  options: {
    kAnonymityThreshold?: number;
    yoyReferenceReport?: CurriculumEvalReport | null;
  } = {},
): QuantSummary {
  const { kAnonymityThreshold = 5, yoyReferenceReport = null } = options;
  const groups: RespondentGroup[] = ['STUDENT', 'PARENT', 'TEACHER'];

  const respondentCounts: Record<RespondentGroup, number> = {
    STUDENT: datasets.STUDENT?.rowCount ?? 0,
    PARENT: datasets.PARENT?.rowCount ?? 0,
    TEACHER: datasets.TEACHER?.rowCount ?? 0,
  };

  // Assemble complete domain order from activeDomains + any domains present in uploaded columns
  const orderedDomains = normalizeDomainList(activeDomains ?? [...DEFAULT_EVAL_DOMAINS]);
  for (const group of groups) {
    const ds = datasets[group];
    if (!ds) continue;
    for (const col of ds.columns) {
      if (col.kind === 'LIKERT' && col.domain && !orderedDomains.includes(col.domain)) {
        const etcIdx = orderedDomains.indexOf('기타');
        if (etcIdx >= 0) {
          orderedDomains.splice(etcIdx, 0, col.domain);
        } else {
          orderedDomains.push(col.domain);
        }
      }
    }
  }

  const domainBuckets = new Map<EvalDomain, Record<RespondentGroup, number[]>>();
  for (const d of orderedDomains) {
    domainBuckets.set(d, { STUDENT: [], PARENT: [], TEACHER: [] });
  }

  const questionScores: QuestionLikertStats[] = [];

  for (const group of groups) {
    const ds = datasets[group];
    if (!ds) continue;

    const likertCols = ds.columns.filter((c) => c.kind === 'LIKERT');
    for (const col of likertCols) {
      const colScores: number[] = [];
      for (const row of ds.rows) {
        const val = row.likertScores[col.columnName];
        if (val !== undefined) {
          colScores.push(val);
        }
      }

      const metric = computeGroupMetric(colScores);
      if (metric) {
        questionScores.push({
          columnName: col.columnName,
          domain: col.domain,
          group,
          metric,
          reverseScored: col.reverseScored,
          scaleMax: col.scaleMax,
        });
        const bucket = domainBuckets.get(col.domain);
        if (bucket) {
          bucket[group].push(...colScores);
        }
      }
    }
  }

  const domainScores: DomainLikertStats[] = [];

  for (const domain of orderedDomains) {
    const bucket = domainBuckets.get(domain);
    if (!bucket) continue;

    const student = computeGroupMetric(bucket.STUDENT);
    const parent = computeGroupMetric(bucket.PARENT);
    const teacher = computeGroupMetric(bucket.TEACHER);

    if (!student && !parent && !teacher) continue;

    const availableMetrics = [student, parent, teacher].filter(
      (m): m is GroupMetric => m !== null,
    );
    const allScores = [...bucket.STUDENT, ...bucket.PARENT, ...bucket.TEACHER];
    const pooledMetric = computeGroupMetric(allScores);

    // Equal-weight mean AND positive rate across participating groups for fair 3-party representation
    const groupMeans = availableMetrics.map((m) => m.mean);
    const overallMean = round2(groupMeans.reduce((a, b) => a + b, 0) / groupMeans.length);
    const overallPositiveRate = round2(
      availableMetrics.reduce((acc, m) => acc + m.positiveRate, 0) / availableMetrics.length,
    );
    const overallPositiveRatePooled = pooledMetric ? pooledMetric.positiveRate : 0;

    const gapTeacherParent = teacher && parent ? round2(teacher.mean - parent.mean) : null;
    const gapTeacherStudent = teacher && student ? round2(teacher.mean - student.mean) : null;
    const sigTeacherParent = computeWelchSignificance(teacher, parent);
    const sigTeacherStudent = computeWelchSignificance(teacher, student);

    const directionalGaps = [gapTeacherParent, gapTeacherStudent].filter(
      (g): g is number => g !== null,
    );
    const gapMax = directionalGaps.length > 0 ? round2(Math.max(...directionalGaps)) : 0;
    const gapMin = directionalGaps.length > 0 ? round2(Math.min(...directionalGaps)) : 0;

    let absMaxGap = 0;
    for (let i = 0; i < groupMeans.length; i++) {
      for (let j = i + 1; j < groupMeans.length; j++) {
        absMaxGap = Math.max(absMaxGap, Math.abs(groupMeans[i] - groupMeans[j]));
      }
    }
    absMaxGap = round2(absMaxGap);

    // Positive blind spot: Teacher rates high, student/parent feels low
    const isBlindSpot =
      (gapTeacherParent !== null && gapTeacherParent >= 0.5) ||
      (gapTeacherStudent !== null && gapTeacherStudent >= 0.5);

    // Reverse blind spot (Teacher burnout/overload signal): Student/parent satisfied, teacher rates much lower
    const isTeacherBurnoutGap =
      (gapTeacherParent !== null && gapTeacherParent <= -0.5) ||
      (gapTeacherStudent !== null && gapTeacherStudent <= -0.5);

    // Archive-based longitudinal YoY comparison overrides manual baseline if available for this domain
    const refDomain = yoyReferenceReport?.quantSummary.domainScores.find((d) => d.domain === domain);
    const prev = refDomain?.overallMean ?? previousYearBaseline[domain];
    const hasPrev = typeof prev === 'number' && Number.isFinite(prev) && prev > 0;
    const yoyDelta = hasPrev ? round2(overallMean - prev) : undefined;

    const previousYearGroupMeans: Partial<Record<RespondentGroup, number>> | undefined = refDomain
      ? {
          ...(refDomain.student ? { STUDENT: refDomain.student.mean } : {}),
          ...(refDomain.parent ? { PARENT: refDomain.parent.mean } : {}),
          ...(refDomain.teacher ? { TEACHER: refDomain.teacher.mean } : {}),
        }
      : undefined;

    const yoyGroupDeltas: Partial<Record<RespondentGroup, number>> | undefined = refDomain
      ? {
          ...(student && refDomain.student
            ? { STUDENT: round2(student.mean - refDomain.student.mean) }
            : {}),
          ...(parent && refDomain.parent
            ? { PARENT: round2(parent.mean - refDomain.parent.mean) }
            : {}),
          ...(teacher && refDomain.teacher
            ? { TEACHER: round2(teacher.mean - refDomain.teacher.mean) }
            : {}),
        }
      : undefined;

    domainScores.push({
      domain,
      student,
      parent,
      teacher,
      overallMean,
      overallPositiveRate,
      overallPositiveRatePooled,
      gapTeacherParent,
      gapTeacherStudent,
      sigTeacherParent,
      sigTeacherStudent,
      gapMax,
      gapMin,
      absMaxGap,
      isBlindSpot,
      isTeacherBurnoutGap,
      previousYearMean: hasPrev ? round2(prev) : undefined,
      yoyDelta,
      previousYearGroupMeans,
      yoyGroupDeltas,
    });
  }

  const blindSpotDomains = [...domainScores]
    .filter((d) => d.isBlindSpot)
    .sort((a, b) => b.gapMax - a.gapMax);

  const teacherBurnoutDomains = [...domainScores]
    .filter((d) => d.isTeacherBurnoutGap)
    .sort((a, b) => a.gapMin - b.gapMin);

  const decliningTop3 = [...domainScores]
    .filter((d) => typeof d.yoyDelta === 'number' && d.yoyDelta < 0)
    .sort((a, b) => (a.yoyDelta ?? 0) - (b.yoyDelta ?? 0))
    .slice(0, 3);

  const polarizedQuestions = [...questionScores]
    .filter((q) => q.metric.isPolarized)
    .sort((a, b) => (b.metric.polarizationIndex ?? 0) - (a.metric.polarizationIndex ?? 0));

  const subgroupStats = computeSubgroupStats(datasets, orderedDomains, kAnonymityThreshold);
  const alignedQuestions = computeAlignedQuestions(questionScores);

  return {
    respondentCounts,
    totalRespondents:
      respondentCounts.STUDENT + respondentCounts.PARENT + respondentCounts.TEACHER,
    domainScores,
    questionScores,
    blindSpotDomains,
    teacherBurnoutDomains,
    decliningTop3,
    polarizedQuestions,
    subgroupStats,
    alignedQuestions,
    kAnonymityThreshold,
    yoyReferenceReportId: yoyReferenceReport?.id,
    yoyReferenceYear: yoyReferenceReport?.schoolProfile.academicYear,
  };
}
