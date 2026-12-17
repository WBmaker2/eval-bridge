import type { GoogleGenAI } from '@google/genai';
import { openEndedBatchJsonSchema, openEndedBatchZodSchema } from '../../schemas/evalSchemas';
import {
  EVAL_DOMAINS,
  type OpenEndedClassification,
  type OpenEndedItem,
  type RespondentGroup,
} from '../../types/evalBridge';
import { loadBatchCheckpoint, saveBatchCheckpoint } from '../storage/evalSessionDb';
import { runStructuredInteraction } from './geminiClient';

export interface BatchQueueProgress {
  completedBatches: number;
  totalBatches: number;
  processedResponses: number;
  totalResponses: number;
  fallbackSequential: boolean;
}

export interface RunOpenEndedQueueParams {
  client: GoogleGenAI;
  items: OpenEndedItem[];
  sessionKey: string;
  batchSize?: number; // 50~80 recommended, default 60
  onProgress?: (progress: BatchQueueProgress) => void;
  signal?: AbortSignal;
}

interface BatchChunk {
  group: RespondentGroup;
  items: OpenEndedItem[];
}

function buildStage1Prompt(group: RespondentGroup, batch: OpenEndedItem[]): string {
  return `응답 주체: ${group} ("STUDENT"=학생 | "PARENT"=학부모 | "TEACHER"=교직원)
아래 ${batch.length}건의 학교 교육과정 평가 자유 서술 응답(개인정보 마스킹 완료)을 분석해 JSON으로 분류해줘.
모든 응답 ID를 빠짐없이 반환해야 한다.

분류 기준:
- topic: 다음 7개 중 정확히 1개 선택 — ${EVAL_DOMAINS.map((d) => `"${d}"`).join(' | ')}
- sentiment:
  - "POSITIVE": 칭찬, 만족, 감사, 긍정 평가
  - "SUGGESTION": 구체적인 개선 제안, 희망 사항, 요청
  - "CONCERN": 불만, 문제 지적, 어려움 호소, 우려
  - "NEUTRAL": 단순 사실 진술, 의견 없음, 모호한 응답
- subKeyword: 2~4단어 핵심 쟁점 (예: "수행평가 일정 집중", "화장실 청결 개선", "알림장 소통 강화")
- isRepresentativeQuote: 학교 보고서에 익명 인용할 가치가 있는 구체적·건설적 의견 여부 (boolean)

응답 목록:
${batch.map((r) => `[${r.id}] ${r.redactedText}`).join('\n')}`;
}

export function createBatchesByGroup(items: OpenEndedItem[], batchSize = 60): BatchChunk[] {
  const groups: RespondentGroup[] = ['STUDENT', 'PARENT', 'TEACHER'];
  const chunks: BatchChunk[] = [];

  for (const group of groups) {
    const groupItems = items.filter((item) => item.group === group);
    for (let i = 0; i < groupItems.length; i += batchSize) {
      chunks.push({
        group,
        items: groupItems.slice(i, i + batchSize),
      });
    }
  }
  return chunks;
}

/**
 * Processes hundreds of redacted open-ended survey responses in 60-item batches
 * with max concurrency 2, automatic sequential fallback on 429, and IndexedDB checkpointing.
 */
export async function runOpenEndedBatchQueue(
  params: RunOpenEndedQueueParams,
): Promise<OpenEndedClassification[]> {
  const { client, items, sessionKey, batchSize = 60, onProgress, signal } = params;

  if (items.length === 0) return [];

  // Load any previously completed classifications from IndexedDB checkpoint
  const completedMap = await loadBatchCheckpoint(sessionKey);
  const pendingItems = items.filter((item) => !completedMap[item.id]);

  const allBatches = createBatchesByGroup(pendingItems, Math.max(20, Math.min(80, batchSize)));
  const totalBatches = allBatches.length;
  let completedBatches = 0;
  let fallbackSequential = false;

  const emitProgress = () => {
    onProgress?.({
      completedBatches,
      totalBatches,
      processedResponses: Object.keys(completedMap).filter((id) =>
        items.some((item) => item.id === id),
      ).length,
      totalResponses: items.length,
      fallbackSequential,
    });
  };

  emitProgress();

  const processBatch = async (chunk: BatchChunk) => {
    if (signal?.aborted) {
      throw new Error('사용자에 의해 분석이 중단되었습니다.');
    }

    const result = await runStructuredInteraction({
      client,
      input: buildStage1Prompt(chunk.group, chunk.items),
      systemInstruction:
        '당신은 대한민국 학교 교육과정 평가 데이터 분석 전문가입니다. 모든 응답을 누락 없이 정확하게 분류하고 지정된 JSON 스키마만 출력하세요.',
      jsonSchema: openEndedBatchJsonSchema,
      zodSchema: openEndedBatchZodSchema,
      thinkingLevel: 'minimal',
      onRateLimit: () => {
        fallbackSequential = true;
        emitProgress();
      },
    });

    const itemById = new Map(chunk.items.map((x) => [x.id, x]));
    const returnedIds = new Set<string>();

    for (const classified of result.items) {
      const src = itemById.get(classified.id);
      if (!src) continue;
      returnedIds.add(classified.id);
      completedMap[classified.id] = {
        id: classified.id,
        group: src.group,
        topic: classified.topic,
        sentiment: classified.sentiment,
        subKeyword: classified.subKeyword,
        isRepresentativeQuote: classified.isRepresentativeQuote,
        redactedText: src.redactedText,
      };
    }

    // Safety fallback for any ID omitted by the LLM
    for (const src of chunk.items) {
      if (!returnedIds.has(src.id)) {
        completedMap[src.id] = {
          id: src.id,
          group: src.group,
          topic: '기타',
          sentiment: 'NEUTRAL',
          subKeyword: '기타 의견',
          isRepresentativeQuote: false,
          redactedText: src.redactedText,
        };
      }
    }

    completedBatches += 1;
    await saveBatchCheckpoint(sessionKey, items.length, completedMap);
    emitProgress();
  };

  let cursor = 0;
  while (cursor < allBatches.length) {
    if (signal?.aborted) {
      throw new Error('사용자에 의해 분석이 중단되었습니다.');
    }

    const concurrency = fallbackSequential ? 1 : 2;
    const slice = allBatches.slice(cursor, cursor + concurrency);
    cursor += slice.length;

    if (slice.length === 1) {
      await processBatch(slice[0]);
    } else {
      await Promise.all(slice.map((chunk) => processBatch(chunk)));
    }
  }

  return items.map((item) => completedMap[item.id]).filter(Boolean);
}
