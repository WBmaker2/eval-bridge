import { useMemo } from 'react';
import {
  type EvalDomain,
  type OpenEndedItem,
  type ParsedSurveyDataset,
  type PiiAuditSummary,
  type QuantSummary,
  type RespondentGroup,
} from '../types/evalBridge';
import { auditAndRedactOpenEnded } from '../services/parsers/piiRedactor';
import { computeQuantSummary } from '../services/stats/likertStats';

export interface UseSurveyStatsResult {
  quantSummary: QuantSummary;
  openEndedItems: OpenEndedItem[];
  piiAuditSummary: PiiAuditSummary;
  hasAnySurveyData: boolean;
}

export function useSurveyStats(
  datasets: Partial<Record<RespondentGroup, ParsedSurveyDataset | null>>,
  staffNames: string[],
  previousYearBaseline: Partial<Record<EvalDomain, number>>,
): UseSurveyStatsResult {
  const quantSummary = useMemo(
    () => computeQuantSummary(datasets, previousYearBaseline),
    [datasets, previousYearBaseline],
  );

  const { items: openEndedItems, summary: piiAuditSummary } = useMemo(() => {
    const rawItems: Array<{
      id: string;
      group: RespondentGroup;
      columnName: string;
      rawText: string;
    }> = [];

    const groups: RespondentGroup[] = ['STUDENT', 'PARENT', 'TEACHER'];
    for (const group of groups) {
      const ds = datasets[group];
      if (!ds) continue;
      const prefix = group === 'STUDENT' ? 'S' : group === 'PARENT' ? 'P' : 'T';
      let seq = 1;
      for (const row of ds.rows) {
        for (const [columnName, text] of Object.entries(row.openEndedTexts)) {
          const trimmed = text.trim();
          if (trimmed.length >= 2) {
            rawItems.push({
              id: `${prefix}-${seq++}`,
              group,
              columnName,
              rawText: trimmed,
            });
          }
        }
      }
    }

    return auditAndRedactOpenEnded(rawItems, { staffNames });
  }, [datasets, staffNames]);

  const hasAnySurveyData = quantSummary.totalRespondents > 0;

  return {
    quantSummary,
    openEndedItems,
    piiAuditSummary,
    hasAnySurveyData,
  };
}
