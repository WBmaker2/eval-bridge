import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AiProviderMode,
  BlindSpotInsight,
  CurriculumEvalReport,
  DepartmentReflectionDoc,
  EvalDomain,
  LocalAiConfig,
  NextYearActionItem,
  OpenEndedClassification,
  OpenEndedItem,
  PipelineProgress,
  QuantSummary,
  ReportSummaryMeta,
  SchoolProfile,
  SwotAnalysis,
  WorkshopConsensusEntry,
  WorkshopDiscussionPrompt,
} from '../types/evalBridge';
import {
  mergeWorkshopConsensusIntoPlan,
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
      aiProvider?: AiProviderMode;
      localAiConfig?: LocalAiConfig;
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
        aiProvider = 'GEMINI',
        localAiConfig,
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
      const isLocalOllama = aiProvider === 'LOCAL_OLLAMA' && Boolean(localAiConfig);
      const resolvedModel = isLocalOllama
        ? localAiConfig!.model
        : modelId || schoolProfile.modelId || GEMINI_MODEL;
      const sessionKey = buildSessionKey({
        schoolProfile,
        activeDomains,
        quantSummary,
        openEndedItems,
        departmentDocs,
      });

      try {
        const client = isLocalOllama ? undefined : createGeminiClient(apiKey);
        if (resetCheckpoint) {
          await Promise.all([
            clearBatchCheckpoint(sessionKey),
            clearStage2Checkpoint(sessionKey),
          ]);
        }

        // Stage 1: Batch open-ended classification (with local trivial-noise pre-filter)
        setProgress({
          stage: 'STAGE_1_CLUSTERING',
          message: `Stage 1/3: 비식별 주관식 ${openEndedItems.length}건 배치 군집화 진행 중 (${resolvedModel})...`,
          completedBatches: 0,
          totalBatches: Math.ceil(openEndedItems.length / (isLocalOllama ? 25 : 60)),
          processedResponses: 0,
          totalResponses: openEndedItems.length,
          fallbackSequential: isLocalOllama,
        });

        const classifications = await runOpenEndedBatchQueue({
          client,
          localAiConfig: isLocalOllama ? localAiConfig : undefined,
          model: resolvedModel,
          items: openEndedItems,
          sessionKey,
          activeDomains,
          batchSize: isLocalOllama ? 25 : 60,
          signal: controller.signal,
          onProgress: (q) => {
            const filterNote = q.preFilteredCount ? ` · 단답 ${q.preFilteredCount}건 로컬 즉시분류` : '';
            setProgress({
              stage: 'STAGE_1_CLUSTERING',
              message: q.fallbackSequential && !isLocalOllama
                ? `Stage 1/3: 429 감지 → 순차 안정 모드로 전환 (${q.processedResponses}/${q.totalResponses}건${filterNote})`
                : `Stage 1/3: 주관식 배치 군집화 (${q.processedResponses}/${q.totalResponses}건 완료${filterNote})`,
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
            message: isLocalOllama
              ? `Stage 2/3: 로컬 Ollama(${resolvedModel})로 3주체·부서반성 삼각검증 중...`
              : `Stage 2/3: 3주체 객관식·주관식·부서반성 삼각검증 및 Python 교차 검산 중 (thinking: ${schoolProfile.deepAnalysis ? 'high' : 'medium'})...`,
          }));

          triangulation = await runStage2Triangulation(client, {
            schoolProfile,
            activeDomains,
            quantSummary,
            topicClusters,
            departmentDocs,
            previousYearBaseline,
            model: resolvedModel,
            localAiConfig: isLocalOllama ? localAiConfig : undefined,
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
          localAiConfig: isLocalOllama ? localAiConfig : undefined,
          signal: controller.signal,
        });

        const finalReport: CurriculumEvalReport = {
          id: `${isLocalOllama ? 'ollama' : 'gemini'}-${Date.now()}`,
          createdAt: new Date().toISOString(),
          sourceMode: isLocalOllama ? 'LOCAL_AI' : 'GEMINI_LIVE',
          schoolProfile: {
            ...schoolProfile,
            customDomains: activeDomains,
            modelId: resolvedModel,
            aiProvider,
          },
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

  /**
   * Partial Re-synthesis: Re-runs ONLY Stage 2 & Stage 3 using manually corrected open-ended classifications
   * without repeating Stage 1 batch clustering!
   */
  const rerunFromStage2 = useCallback(
    async (params: {
      apiKey: string;
      modelId?: string;
      aiProvider?: AiProviderMode;
      localAiConfig?: LocalAiConfig;
      departmentDocs: DepartmentReflectionDoc[];
      previousYearBaseline: Partial<Record<EvalDomain, number>>;
    }): Promise<boolean> => {
      if (!report) return false;
      const { apiKey, modelId, aiProvider = 'GEMINI', localAiConfig, departmentDocs, previousYearBaseline } =
        params;
      const isLocalOllama = aiProvider === 'LOCAL_OLLAMA' && Boolean(localAiConfig);
      const resolvedModel = isLocalOllama
        ? localAiConfig!.model
        : modelId || report.schoolProfile.modelId || GEMINI_MODEL;
      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const client = isLocalOllama ? undefined : createGeminiClient(apiKey);
        const activeDomains = report.activeDomains ?? report.schoolProfile.customDomains;
        const freshClusters = aggregateTopicClusters(report.openEndedClassifications, activeDomains);

        setProgress({
          stage: 'STAGE_2_TRIANGULATION',
          message: `부분 재분석(Stage 2/3): 교정된 주관식 ${report.openEndedClassifications.length}건 집계로 삼각검증 재실행 중...`,
          completedBatches: 1,
          totalBatches: 1,
          processedResponses: report.openEndedClassifications.length,
          totalResponses: report.openEndedClassifications.length,
          fallbackSequential: false,
        });

        const triangulation = await runStage2Triangulation(client, {
          schoolProfile: report.schoolProfile,
          activeDomains,
          quantSummary: report.quantSummary,
          topicClusters: freshClusters,
          departmentDocs,
          previousYearBaseline,
          model: resolvedModel,
          localAiConfig: isLocalOllama ? localAiConfig : undefined,
          signal: controller.signal,
        });

        setProgress((prev) => ({
          ...prev,
          stage: 'STAGE_3_ACTION_PLAN',
          message: '부분 재분석(Stage 3/3): 새 삼각검증 기반 차년도 개선 과제·발제지 재생성 중...',
        }));

        const stage3 = await runStage3NextYearPlan(client, {
          schoolProfile: report.schoolProfile,
          activeDomains,
          quantSummary: report.quantSummary,
          triangulation,
          model: resolvedModel,
          localAiConfig: isLocalOllama ? localAiConfig : undefined,
          signal: controller.signal,
        });

        persistUpdatedReport((prev) => ({
          ...prev,
          topicClusters: freshClusters,
          executiveSummary: triangulation.executiveSummary,
          blindSpots: triangulation.blindSpots,
          swotAnalysis: triangulation.swotAnalysis,
          nextYearActionPlan: stage3.nextYearActionPlan,
          workshopDiscussionPrompts: stage3.workshopDiscussionPrompts,
          codeExecutionNotes: triangulation.codeExecutionNotes ?? prev.codeExecutionNotes,
        }));

        setProgress((prev) => ({
          ...prev,
          stage: 'COMPLETED',
          message: '교정된 주관식 집계를 반영한 Stage 2·3 부분 재분석이 완료되었습니다.',
        }));
        return true;
      } catch (err) {
        const message = err instanceof Error ? err.message : '부분 재분석 중 오류가 발생했습니다.';
        setProgress((prev) => ({ ...prev, stage: 'ERROR', message, error: message }));
        return false;
      } finally {
        abortControllerRef.current = null;
      }
    },
    [report, persistUpdatedReport],
  );

  /**
   * Partial Re-synthesis: Re-runs ONLY Stage 3 (Action Plan & Workshop Handout)
   * using user-edited Blind Spots, SWOT, and School Vision.
   */
  const rerunStage3Only = useCallback(
    async (params: {
      apiKey: string;
      modelId?: string;
      aiProvider?: AiProviderMode;
      localAiConfig?: LocalAiConfig;
    }): Promise<boolean> => {
      if (!report) return false;
      const { apiKey, modelId, aiProvider = 'GEMINI', localAiConfig } = params;
      const isLocalOllama = aiProvider === 'LOCAL_OLLAMA' && Boolean(localAiConfig);
      const resolvedModel = isLocalOllama
        ? localAiConfig!.model
        : modelId || report.schoolProfile.modelId || GEMINI_MODEL;
      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const client = isLocalOllama ? undefined : createGeminiClient(apiKey);
        const activeDomains = report.activeDomains ?? report.schoolProfile.customDomains;

        setProgress({
          stage: 'STAGE_3_ACTION_PLAN',
          message: '부분 재분석(Stage 3): 수정된 인식 괴리·SWOT으로 차년도 과제와 발제지 재생성 중...',
          completedBatches: 1,
          totalBatches: 1,
          processedResponses: report.openEndedClassifications.length,
          totalResponses: report.openEndedClassifications.length,
          fallbackSequential: false,
        });

        const stage3 = await runStage3NextYearPlan(client, {
          schoolProfile: report.schoolProfile,
          activeDomains,
          quantSummary: report.quantSummary,
          triangulation: {
            executiveSummary: report.executiveSummary,
            blindSpots: report.blindSpots,
            swotAnalysis: report.swotAnalysis,
          },
          model: resolvedModel,
          localAiConfig: isLocalOllama ? localAiConfig : undefined,
          signal: controller.signal,
        });

        persistUpdatedReport((prev) => ({
          ...prev,
          nextYearActionPlan: stage3.nextYearActionPlan,
          workshopDiscussionPrompts: stage3.workshopDiscussionPrompts,
        }));

        setProgress((prev) => ({
          ...prev,
          stage: 'COMPLETED',
          message: '차년도 개선 과제와 대토론회 발제지가 새롭게 재생성되었습니다.',
        }));
        return true;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Stage 3 재생성 중 오류가 발생했습니다.';
        setProgress((prev) => ({ ...prev, stage: 'ERROR', message, error: message }));
        return false;
      } finally {
        abortControllerRef.current = null;
      }
    },
    [report, persistUpdatedReport],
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

  const updateWorkshopConsensus = useCallback(
    (nextConsensus: WorkshopConsensusEntry[]) => {
      persistUpdatedReport((prev) => ({ ...prev, workshopConsensus: nextConsensus }));
    },
    [persistUpdatedReport],
  );

  const mergeConsensusToActionPlan = useCallback(() => {
    persistUpdatedReport((prev) => {
      const entries = prev.workshopConsensus ?? [];
      const mergedPlan = mergeWorkshopConsensusIntoPlan(
        prev.nextYearActionPlan,
        entries,
        prev.schoolProfile.nextAcademicYear,
      );
      return {
        ...prev,
        nextYearActionPlan: mergedPlan,
        workshopConsensus: entries.map((e) => ({ ...e, mergedToPlan: true })),
      };
    });
  }, [persistUpdatedReport]);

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
    rerunFromStage2,
    rerunStage3Only,
    runDemoPreview,
    cancelPipeline,
    updateExecutiveSummary,
    updateBlindSpots,
    updateSwotAnalysis,
    updateOpenEndedClassifications,
    updateActionPlan,
    updateWorkshopPrompts,
    updateWorkshopConsensus,
    mergeConsensusToActionPlan,
    selectSavedReport,
    removeSavedReport,
    importReportJson,
  };
}
