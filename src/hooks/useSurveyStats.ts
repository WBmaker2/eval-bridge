import { useMemo } from 'react';
import {
  type DepartmentReflectionDoc,
  type EvalDomain,
  type OpenEndedItem,
  type ParsedSurveyDataset,
  type PiiAuditSummary,
  type QuantSummary,
  type RespondentGroup,
} from '../types/evalBridge';
import {
  auditAndRedactOpenEnded,
  redactPiiText,
  type RedactOptions,
} from '../services/parsers/piiRedactor';
import { computeQuantSummary } from '../services/stats/likertStats';

export interface UseSurveyStatsResult {
  quantSummary: QuantSummary;
  openEndedItems: OpenEndedItem[];
  piiAuditSummary: PiiAuditSummary;
  redactedDepartmentDocs: DepartmentReflectionDoc[];
  hasAnySurveyData: boolean;
}

export function useSurveyStats(
  datasets: Partial<Record<RespondentGroup, ParsedSurveyDataset | null>>,
  redactOptions: RedactOptions,
  previousYearBaseline: Partial<Record<EvalDomain, number>>,
  activeDomains: string[],
  departmentDocs: DepartmentReflectionDoc[] = [],
): UseSurveyStatsResult {
  const quantSummary = useMemo(
    () => computeQuantSummary(datasets, previousYearBaseline, activeDomains),
    [datasets, previousYearBaseline, activeDomains],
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

    return auditAndRedactOpenEnded(rawItems, redactOptions);
  }, [datasets, redactOptions]);

  // Dynamically re-redact all uploaded department docs whenever staff roster / blocklist / allowlist changes
  const redactedDepartmentDocs = useMemo(() => {
    return departmentDocs.map((doc) => {
      if (doc.fileType === 'pdf' && doc.pdfMode === 'SCANNED_MULTIMODAL') {
        return doc;
      }
      const res = redactPiiText(doc.rawText, redactOptions);
      return {
        ...doc,
        redactedText: res.redactedText,
        maskedCount: res.maskedCount,
      };
    });
  }, [departmentDocs, redactOptions]);

  const hasAnySurveyData = quantSummary.totalRespondents > 0;

  return {
    quantSummary,
    openEndedItems,
    piiAuditSummary,
    redactedDepartmentDocs,
    hasAnySurveyData,
  };
}
