import { useCallback, useRef, useState } from 'react';
import type {
  CurriculumEvalReport,
  DepartmentReflectionDoc,
  EvalDomain,
  NextYearActionItem,
  OpenEndedItem,
  PipelineProgress,
  QuantSummary,
  SchoolProfile,
  WorkshopDiscussionPrompt,
} from '../types/evalBridge';
import {
  runLocalDemoSynthesis,
  runStage2Triangulation,
  runStage3NextYearPlan,
} from '../services/gemini/evalSynthesisPipeline';
import { createGeminiClient } from '../services/gemini/geminiClient';
import { runOpenEndedBatchQueue } from '../services/gemini/openEndedBatchQueue';
import { aggregateTopicClusters } from '../services/stats/topicAggregator';
import {
  clearBatchCheckpoint,
  saveLatestReport,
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

export function buildSessionKey(
  schoolProfile: SchoolProfile,
  quantSummary: QuantSummary,
  openEndedCount: number,
): string {
  return `${schoolProfile.schoolName}-${schoolProfile.academicYear}-${quantSummary.totalRespondents}-${openEndedCount}`;
}

export function useEvalPipeline(initialReport: CurriculumEvalReport | null = null) {
  const [report, setReport] = useState<CurriculumEvalReport | null>(initialReport);
  const [progress, setProgress] = useState<PipelineProgress>(INITIAL_PROGRESS);
  const abortControllerRef = useRef<AbortController | null>(null);

  const isRunning =
    progress.stage === 'STAGE_1_CLUSTERING' ||
    progress.stage === 'STAGE_2_TRIANGULATION' ||
    progress.stage === 'STAGE_3_ACTION_PLAN';

  const cancelPipeline = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
  }, []);

  const runLiveGeminiPipeline = useCallback(
    async (params: {
      apiKey: string;
      schoolProfile: SchoolProfile;
      quantSummary: QuantSummary;
      openEndedItems: OpenEndedItem[];
      departmentDocs: DepartmentReflectionDoc[];
      previousYearBaseline: Partial<Record<EvalDomain, number>>;
      resetCheckpoint?: boolean;
    }): Promise<CurriculumEvalReport | null> => {
      const {
        apiKey,
        schoolProfile,
        quantSummary,
        openEndedItems,
        departmentDocs,
        previousYearBaseline,
        resetCheckpoint = false,
      } = params;

      const controller = new AbortController();
      abortControllerRef.current = controller;
      const sessionKey = buildSessionKey(schoolProfile, quantSummary, openEndedItems.length);

      try {
        const client = createGeminiClient(apiKey);
        if (resetCheckpoint) {
          await clearBatchCheckpoint(sessionKey);
        }

        // Stage 1: Batch open-ended classification (thinking_level: minimal, 60 items/batch, IndexedDB checkpoint)
        setProgress({
          stage: 'STAGE_1_CLUSTERING',
          message: `Stage 1/3: 비식별 주관식 ${openEndedItems.length}건 배치 군집화 진행 중 (thinking: minimal)...`,
          completedBatches: 0,
          totalBatches: Math.ceil(openEndedItems.length / 60),
          processedResponses: 0,
          totalResponses: openEndedItems.length,
          fallbackSequential: false,
        });

        const classifications = await runOpenEndedBatchQueue({
          client,
          items: openEndedItems,
          sessionKey,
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

        const topicClusters = aggregateTopicClusters(classifications);

        // Stage 2: 3-Party + Department Reflection Triangulation (1M context + code_execution)
        setProgress((prev) => ({
          ...prev,
          stage: 'STAGE_2_TRIANGULATION',
          message: `Stage 2/3: 3주체 객관식·주관식·부서반성 삼각검증 및 Python 교차 검산 중 (thinking: ${schoolProfile.deepAnalysis ? 'high' : 'medium'})...`,
        }));

        const triangulation = await runStage2Triangulation(client, {
          schoolProfile,
          quantSummary,
          topicClusters,
          departmentDocs,
          previousYearBaseline,
        });

        // Stage 3: Next-year SMART Action Plan & Workshop Handout
        setProgress((prev) => ({
          ...prev,
          stage: 'STAGE_3_ACTION_PLAN',
          message: `Stage 3/3: ${schoolProfile.nextAcademicYear}학년도 개선 과제 매트릭스 및 대토론회 발제지 생성 중...`,
        }));

        const stage3 = await runStage3NextYearPlan(
          client,
          schoolProfile,
          quantSummary,
          triangulation,
        );

        const finalReport: CurriculumEvalReport = {
          id: `gemini-${Date.now()}`,
          createdAt: new Date().toISOString(),
          sourceMode: 'GEMINI_LIVE',
          schoolProfile,
          quantSummary,
          openEndedClassifications: classifications,
          topicClusters,
          executiveSummary: triangulation.executiveSummary,
          blindSpots: triangulation.blindSpots,
          swotAnalysis: triangulation.swotAnalysis,
          nextYearActionPlan: stage3.nextYearActionPlan,
          workshopDiscussionPrompts: stage3.workshopDiscussionPrompts,
          departmentDocNames: departmentDocs.map((d) => `${d.departmentName} (${d.fileName})`),
        };

        await saveLatestReport(finalReport);
        await clearBatchCheckpoint(sessionKey);
        setReport(finalReport);
        setProgress((prev) => ({
          ...prev,
          stage: 'COMPLETED',
          message: 'Gemini 3.5 Flash-Lite 3단계 통합 분석이 완료되었습니다.',
        }));
        return finalReport;
      } catch (err) {
        const message = err instanceof Error ? err.message : '분석 중 알 수 없는 오류가 발생했습니다.';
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
    [],
  );

  const runDemoPreview = useCallback(
    async (params: {
      schoolProfile: SchoolProfile;
      quantSummary: QuantSummary;
      openEndedItems: OpenEndedItem[];
      departmentDocs: DepartmentReflectionDoc[];
    }): Promise<CurriculumEvalReport> => {
      const demoReport = runLocalDemoSynthesis(params);
      await saveLatestReport(demoReport);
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
    [],
  );

  const updateActionPlan = useCallback((nextItems: NextYearActionItem[]) => {
    setReport((prev) => {
      if (!prev) return prev;
      const updated = { ...prev, nextYearActionPlan: nextItems };
      void saveLatestReport(updated);
      return updated;
    });
  }, []);

  const updateWorkshopPrompts = useCallback((nextPrompts: WorkshopDiscussionPrompt[]) => {
    setReport((prev) => {
      if (!prev) return prev;
      const updated = { ...prev, workshopDiscussionPrompts: nextPrompts };
      void saveLatestReport(updated);
      return updated;
    });
  }, []);

  return {
    report,
    setReport,
    progress,
    isRunning,
    runLiveGeminiPipeline,
    runDemoPreview,
    cancelPipeline,
    updateActionPlan,
    updateWorkshopPrompts,
  };
}
