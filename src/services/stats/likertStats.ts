import {
  DEFAULT_EVAL_DOMAINS,
  normalizeDomainList,
  type DomainLikertStats,
  type EvalDomain,
  type GroupMetric,
  type ParsedSurveyDataset,
  type QuantSummary,
  type QuestionLikertStats,
  type RespondentGroup,
} from '../../types/evalBridge';

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Computes exact descriptive metrics for a 1..5 Likert numeric array
 * (supports scaled 4-point values such as 2.33 and 3.67 seamlessly).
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

  return {
    count,
    mean: round2(rawMean),
    stdDev: round2(stdDev),
    positiveRate: round2((positiveCount / count) * 100),
    negativeRate: round2((negativeCount / count) * 100),
    distribution: dist,
  };
}

/**
 * Deterministically calculates 3-party domain statistics, question statistics,
 * bidirectional Blind Spot Gap indices (Teacher - Parent, Teacher - Student, and Teacher Burnout),
 * equal-weight 3-party positive rates, and YoY deltas.
 */
export function computeQuantSummary(
  datasets: Partial<Record<RespondentGroup, ParsedSurveyDataset | null>>,
  previousYearBaseline: Partial<Record<EvalDomain, number>> = {},
  activeDomains?: string[],
): QuantSummary {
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

    const prev = previousYearBaseline[domain];
    const hasPrev = typeof prev === 'number' && Number.isFinite(prev) && prev > 0;
    const yoyDelta = hasPrev ? round2(overallMean - prev) : undefined;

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
      gapMax,
      gapMin,
      absMaxGap,
      isBlindSpot,
      isTeacherBurnoutGap,
      previousYearMean: hasPrev ? round2(prev) : undefined,
      yoyDelta,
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

  return {
    respondentCounts,
    totalRespondents:
      respondentCounts.STUDENT + respondentCounts.PARENT + respondentCounts.TEACHER,
    domainScores,
    questionScores,
    blindSpotDomains,
    teacherBurnoutDomains,
    decliningTop3,
  };
}
