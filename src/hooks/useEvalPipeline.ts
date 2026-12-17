import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BlindSpotInsight,
  CurriculumEvalReport,
  DepartmentReflectionDoc,
  EvalDomain,
  NextYearActionItem,
  OpenEndedClassification,
  OpenEndedItem,
  PipelineProgress,
  QuantSummary,
  ReportSummaryMeta,
  SchoolProfile,
  SwotAnalysis,
  WorkshopDiscussionPrompt,
} from '../types/evalBridge';
import {
  runLocalDemoSynthesis,
  runStage2Triangulation,
  runStage3NextYearPlan,
} from '../services/gemini/evalSynthesisPipeline';
import { createGeminiClient, GEMINI_MODEL } from '../services/gemini/geminiClient';
import { runOpenEndedBatchQueue } from '../services/gemini/openEndedBatchQueue';
import { aggregateTopicClusters } from '../services/stats/topicAggregator';
import {
  clearBatchCheckpoint,
  clearStage2Checkpoint,
  deleteReportById,
  listSavedReports,
  loadReportById,
  loadStage2Checkpoint,
  parseReportProjectJson,
  saveLatestReport,
  saveStage2Checkpoint,
} from '../services/storage/evalSessionDb';

const INITIAL_PROGRESS: PipelineProgress = {
  stage: 'IDLE',
  message: '분석 대기 중',
  completedBatches: 0,
  totalBatches: 0,
  processedResponses: 0,
  totalResponses: 0,
  fallbackSequential: false,
};

function fnv1aHash(str: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * Generates a content-sensitive checkpoint session key so replacing CSV files,
 * modifying column mappings, or changing domains never reuses a stale checkpoint.
 */
export function buildSessionKey(params: {
  schoolProfile: SchoolProfile;
  activeDomains: string[];
  quantSummary: QuantSummary;
  openEndedItems: OpenEndedItem[];
  departmentDocs: DepartmentReflectionDoc[];
}): string {
  const { schoolProfile, activeDomains, quantSummary, openEndedItems, departmentDocs } = params;
  const fingerprint = [
    schoolProfile.schoolName,
    schoolProfile.academicYear,
    activeDomains.join('|'),
    quantSummary.domainScores.map((d) => `${d.domain}:${d.overallMean}`).join(','),
    openEndedItems.length,
    openEndedItems.slice(0, 8).map((i) => `${i.id}:${i.redactedText.slice(0, 24)}`).join('|'),
    openEndedItems.slice(-4).map((i) => `${i.id}:${i.redactedText.slice(0, 24)}`).join('|'),
    departmentDocs.map((d) => `${d.fileName}:${d.redactedText.length}`).join('|'),
  ].join('::');

  return `eb-${schoolProfile.academicYear}-${fnv1aHash(fingerprint)}`;
}

export function useEvalPipeline(initialReport: CurriculumEvalReport | null = null) {
  const [report, setReport] = useState<CurriculumEvalReport | null>(initialReport);
  const [savedReports, setSavedReports] = useState<ReportSummaryMeta[]>([]);
  const [progress, setProgress] = useState<PipelineProgress>(INITIAL_PROGRESS);
  const abortControllerRef = useRef<AbortController | null>(null);

  const refreshSavedReports = useCallback(async () => {
    const list = await listSavedReports();
    setSavedReports(list);
  }, []);

  useEffect(() => {
    void refreshSavedReports();
  }, [refreshSavedReports]);

  const isRunning =
    progress.stage === 'STAGE_1_CLUSTERING' ||
    progress.stage === 'STAGE_2_TRIANGULATION' ||
    progress.stage === 'STAGE_3_ACTION_PLAN';

  const cancelPipeline = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
  }, []);

  const persistUpdatedReport = useCallback(
    (updater: (prev: CurriculumEvalReport) => CurriculumEvalReport) => {
      setReport((prev) => {
        if (!prev) return prev;
        const updated = updater(prev);
        void saveLatestReport(updated).then(() => refreshSavedReports());
        return updated;
      });
    },
    [refreshSavedReports],
  );

  const runLiveGeminiPipeline = useCallback(
    async (params: {
      apiKey: string;
      modelId?: string;
      schoolProfile: SchoolProfile;
      activeDomains: string[];
      quantSummary: QuantSummary;
      openEndedItems: OpenEndedItem[];
      departmentDocs: DepartmentReflectionDoc[];
      previousYearBaseline: Partial<Record<EvalDomain, number>>;
      resetCheckpoint?: boolean;
    }): Promise<CurriculumEvalReport | null> => {
      const {
        apiKey,
        modelId,
        schoolProfile,
        activeDomains,
        quantSummary,
        openEndedItems,
        departmentDocs,
        previousYearBaseline,
        resetCheckpoint = false,
      } = params;

      const controller = new AbortController();
      abortControllerRef.current = controller;
      const resolvedModel = modelId || schoolProfile.modelId || GEMINI_MODEL;
      const sessionKey = buildSessionKey({
        schoolProfile,
        activeDomains,
        quantSummary,
        openEndedItems,
        departmentDocs,
      });

      try {
        const client = createGeminiClient(apiKey);
        if (resetCheckpoint) {
          await Promise.all([
            clearBatchCheckpoint(sessionKey),
            clearStage2Checkpoint(sessionKey),
          ]);
        }

        // Stage 1: Batch open-ended classification
        setProgress({
          stage: 'STAGE_1_CLUSTERING',
          message: `Stage 1/3: 비식별 주관식 ${openEndedItems.length}건 배치 군집화 진행 중 (${resolvedModel} · thinking: minimal)...`,
          completedBatches: 0,
          totalBatches: Math.ceil(openEndedItems.length / 60),
          processedResponses: 0,
          totalResponses: openEndedItems.length,
          fallbackSequential: false,
        });

        const classifications = await runOpenEndedBatchQueue({
          client,
          model: resolvedModel,
          items: openEndedItems,
          sessionKey,
          activeDomains,
          batchSize: 60,
          signal: controller.signal,
          onProgress: (q) => {
            setProgress({
              stage: 'STAGE_1_CLUSTERING',
              message: q.fallbackSequential
                ? `Stage 1/3: 429 감지 → 순차 안정 모드로 전환 (${q.processedResponses}/${q.totalResponses}건)`
                : `Stage 1/3: 주관식 배치 군집화 (${q.processedResponses}/${q.totalResponses}건 완료)`,
              completedBatches: q.completedBatches,
              totalBatches: q.totalBatches,
              processedResponses: q.processedResponses,
              totalResponses: q.totalResponses,
              fallbackSequential: q.fallbackSequential,
            });
          },
        });

        const topicClusters = aggregateTopicClusters(classifications, activeDomains);

        // Stage 2: Check Stage 2 checkpoint first so Stage 3 retries don't redo Stage 2
        let triangulation = await loadStage2Checkpoint(sessionKey);
        if (!triangulation) {
          setProgress((prev) => ({
            ...prev,
            stage: 'STAGE_2_TRIANGULATION',
            message: `Stage 2/3: 3주체 객관식·주관식·부서반성 삼각검증 및 Python 교차 검산 중 (thinking: ${schoolProfile.deepAnalysis ? 'high' : 'medium'})...`,
          }));

          triangulation = await runStage2Triangulation(client, {
            schoolProfile,
            activeDomains,
            quantSummary,
            topicClusters,
            departmentDocs,
            previousYearBaseline,
            model: resolvedModel,
            signal: controller.signal,
          });
          await saveStage2Checkpoint(sessionKey, triangulation);
        } else {
          setProgress((prev) => ({
            ...prev,
            stage: 'STAGE_2_TRIANGULATION',
            message: 'Stage 2/3: 저장된 삼각검증 체크포인트를 복원하여 Stage 3로 이어갑니다...',
          }));
        }

        // Stage 3: Next-year SMART Action Plan & Workshop Handout
        setProgress((prev) => ({
          ...prev,
          stage: 'STAGE_3_ACTION_PLAN',
          message: `Stage 3/3: ${schoolProfile.nextAcademicYear}학년도 개선 과제 매트릭스 및 대토론회 발제지 생성 중...`,
        }));

        const stage3 = await runStage3NextYearPlan(client, {
          schoolProfile,
          activeDomains,
          quantSummary,
          triangulation,
          model: resolvedModel,
          signal: controller.signal,
        });

        const finalReport: CurriculumEvalReport = {
          id: `gemini-${Date.now()}`,
          createdAt: new Date().toISOString(),
          sourceMode: 'GEMINI_LIVE',
          schoolProfile: { ...schoolProfile, customDomains: activeDomains, modelId: resolvedModel },
          activeDomains,
          quantSummary,
          openEndedClassifications: classifications,
          topicClusters,
          executiveSummary: triangulation.executiveSummary,
          blindSpots: triangulation.blindSpots,
          swotAnalysis: triangulation.swotAnalysis,
          nextYearActionPlan: stage3.nextYearActionPlan,
          workshopDiscussionPrompts: stage3.workshopDiscussionPrompts,
          departmentDocNames: departmentDocs.map((d) => `${d.departmentName} (${d.fileName})`),
          codeExecutionNotes: triangulation.codeExecutionNotes,
        };

        await saveLatestReport(finalReport);
        await Promise.all([
          clearBatchCheckpoint(sessionKey),
          clearStage2Checkpoint(sessionKey),
        ]);
        await refreshSavedReports();
        setReport(finalReport);
        setProgress((prev) => ({
          ...prev,
          stage: 'COMPLETED',
          message: `${resolvedModel} 3단계 통합 분석이 완료되었습니다.`,
        }));
        return finalReport;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : '분석 중 알 수 없는 오류가 발생했습니다.';
        setProgress((prev) => ({
          ...prev,
          stage: 'ERROR',
          message,
          error: message,
        }));
        return null;
      } finally {
        abortControllerRef.current = null;
      }
    },
    [refreshSavedReports],
  );

  const runDemoPreview = useCallback(
    async (params: {
      schoolProfile: SchoolProfile;
      activeDomains: string[];
      quantSummary: QuantSummary;
      openEndedItems: OpenEndedItem[];
      departmentDocs: DepartmentReflectionDoc[];
    }): Promise<CurriculumEvalReport> => {
      const demoReport = runLocalDemoSynthesis(params);
      await saveLatestReport(demoReport);
      await refreshSavedReports();
      setReport(demoReport);
      setProgress({
        stage: 'COMPLETED',
        message: '로컬 데모 분석 결과로 4-Tab 워크스페이스를 구성했습니다.',
        completedBatches: 1,
        totalBatches: 1,
        processedResponses: params.openEndedItems.length,
        totalResponses: params.openEndedItems.length,
        fallbackSequential: false,
      });
      return demoReport;
    },
    [refreshSavedReports],
  );

  const updateExecutiveSummary = useCallback(
    (executiveSummary: string) => {
      persistUpdatedReport((prev) => ({ ...prev, executiveSummary }));
    },
    [persistUpdatedReport],
  );

  const updateBlindSpots = useCallback(
    (blindSpots: BlindSpotInsight[]) => {
      persistUpdatedReport((prev) => ({ ...prev, blindSpots }));
    },
    [persistUpdatedReport],
  );

  const updateSwotAnalysis = useCallback(
    (swotAnalysis: SwotAnalysis) => {
      persistUpdatedReport((prev) => ({ ...prev, swotAnalysis }));
    },
    [persistUpdatedReport],
  );

  const updateOpenEndedClassifications = useCallback(
    (nextClassifications: OpenEndedClassification[]) => {
      persistUpdatedReport((prev) => ({
        ...prev,
        openEndedClassifications: nextClassifications,
        topicClusters: aggregateTopicClusters(nextClassifications, prev.activeDomains),
      }));
    },
    [persistUpdatedReport],
  );

  const updateActionPlan = useCallback(
    (nextItems: NextYearActionItem[]) => {
      persistUpdatedReport((prev) => ({ ...prev, nextYearActionPlan: nextItems }));
    },
    [persistUpdatedReport],
  );

  const updateWorkshopPrompts = useCallback(
    (nextPrompts: WorkshopDiscussionPrompt[]) => {
      persistUpdatedReport((prev) => ({ ...prev, workshopDiscussionPrompts: nextPrompts }));
    },
    [persistUpdatedReport],
  );

  const selectSavedReport = useCallback(async (id: string): Promise<CurriculumEvalReport | null> => {
    const loaded = await loadReportById(id);
    if (loaded) {
      setReport(loaded);
      await saveLatestReport(loaded);
    }
    return loaded;
  }, []);

  const removeSavedReport = useCallback(
    async (id: string) => {
      await deleteReportById(id);
      await refreshSavedReports();
      setReport((prev) => (prev?.id === id ? null : prev));
    },
    [refreshSavedReports],
  );

  const importReportJson = useCallback(
    async (jsonText: string): Promise<CurriculumEvalReport> => {
      const imported = parseReportProjectJson(jsonText);
      await saveLatestReport(imported);
      await refreshSavedReports();
      setReport(imported);
      return imported;
    },
    [refreshSavedReports],
  );

  return {
    report,
    setReport,
    savedReports,
    progress,
    isRunning,
    runLiveGeminiPipeline,
    runDemoPreview,
    cancelPipeline,
    updateExecutiveSummary,
    updateBlindSpots,
    updateSwotAnalysis,
    updateOpenEndedClassifications,
    updateActionPlan,
    updateWorkshopPrompts,
    selectSavedReport,
    removeSavedReport,
    importReportJson,
  };
}
