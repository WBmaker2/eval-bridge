import type { GoogleGenAI } from '@google/genai';
import { buildOpenEndedBatchSchemas } from '../../schemas/evalSchemas';
import {
  DEFAULT_EVAL_DOMAINS,
  normalizeDomainList,
  type LocalAiConfig,
  type OpenEndedClassification,
  type OpenEndedItem,
  type RespondentGroup,
} from '../../types/evalBridge';
import { normalizeAndMergeSimilarKeywords } from '../stats/topicAggregator';
import { loadBatchCheckpoint, saveBatchCheckpoint } from '../storage/evalSessionDb';
import {
  AbortPipelineError,
  GEMINI_MODEL,
  runLocalOllamaStructuredInteraction,
  runStructuredInteraction,
} from './geminiClient';

export interface BatchQueueProgress {
  completedBatches: number;
  totalBatches: number;
  processedResponses: number;
  totalResponses: number;
  fallbackSequential: boolean;
  preFilteredCount?: number;
}

export interface RunOpenEndedQueueParams {
  client?: GoogleGenAI;
  localAiConfig?: LocalAiConfig;
  model?: string;
  items: OpenEndedItem[];
  sessionKey: string;
  activeDomains?: string[];
  batchSize?: number; // 50~80 recommended, default 60
  onProgress?: (progress: BatchQueueProgress) => void;
  signal?: AbortSignal;
}

const TRIVIAL_NEUTRAL_RE =
  /^(?:없음|없습니다|없어요|없다|별도\s*의견\s*없음|특이\s*사항\s*없음|해당\s*없음|모름|모르겠음|모르겠습니다|잘\s*모르겠습니다|잘\s*모르겠어요|괜찮음|괜찮습니다|괜찮아요|보통|보통입니다|그냥\s*그래요|무난합니다|없습니다\.?|없어요\.?|none|n\/a|x|-|\.+)$/i;

const TRIVIAL_POSITIVE_RE =
  /^(?:감사합니다|고맙습니다|수고\s*많으셨습니다|수고하셨습니다|항상\s*감사합니다|선생님\s*감사합니다|좋습니다|좋아요|좋았습니다|만족합니다|매우\s*만족합니다|최고입니다|화이팅|응원합니다)[.!~\s]*$/i;

/**
 * Classifies unambiguous trivial/no-opinion responses deterministically on the client
 * to save 20~40% of LLM tokens and free-tier RPM budget.
 */
export function preClassifyTrivialResponse(item: OpenEndedItem): OpenEndedClassification | null {
  const clean = item.redactedText.replace(/\s+/g, ' ').trim();
  if (clean.length <= 24 && TRIVIAL_NEUTRAL_RE.test(clean)) {
    return {
      id: item.id,
      group: item.group,
      topic: '기타',
      sentiment: 'NEUTRAL',
      subKeyword: '별도 의견 없음',
      isRepresentativeQuote: false,
      redactedText: item.redactedText,
    };
  }
  if (clean.length <= 28 && TRIVIAL_POSITIVE_RE.test(clean)) {
    return {
      id: item.id,
      group: item.group,
      topic: '기타',
      sentiment: 'POSITIVE',
      subKeyword: '전반적 감사·만족',
      isRepresentativeQuote: false,
      redactedText: item.redactedText,
    };
  }
  return null;
}

interface BatchChunk {
  group: RespondentGroup;
  items: OpenEndedItem[];
}

function getTopCarryOverKeywords(
  completedMap: Record<string, OpenEndedClassification>,
  limit = 25,
): string[] {
  const counts = new Map<string, number>();
  for (const item of Object.values(completedMap)) {
    const kw = item.subKeyword?.trim();
    if (!kw || kw === '기타 의견') continue;
    counts.set(kw, (counts.get(kw) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([kw]) => kw);
}

function buildStage1Prompt(
  group: RespondentGroup,
  batch: OpenEndedItem[],
  domains: string[],
  existingKeywords: string[],
): string {
  const vocabHint =
    existingKeywords.length > 0
      ? `\n기존 배치에서 추출된 핵심 쟁점 키워드(동일한 의미라면 아래 표현을 우선 재사용하여 표기를 통일하세요):\n- ${existingKeywords.join(', ')}\n`
      : '';

  return `응답 주체: ${group} ("STUDENT"=학생 | "PARENT"=학부모 | "TEACHER"=교직원)
아래 ${batch.length}건의 학교 교육과정 평가 자유 서술 응답(개인정보 마스킹 완료)을 분석해 JSON으로 분류해줘.
모든 응답 ID를 빠짐없이 반환해야 한다.

분류 기준:
- topic: 다음 ${domains.length}개 중 정확히 1개 선택 — ${domains.map((d) => `"${d}"`).join(' | ')}
- sentiment:
  - "POSITIVE": 칭찬, 만족, 감사, 긍정 평가
  - "SUGGESTION": 구체적인 개선 제안, 희망 사항, 요청
  - "CONCERN": 불만, 문제 지적, 어려움 호소, 우려
  - "NEUTRAL": 단순 사실 진술, 의견 없음, 모호한 응답
- subKeyword: 2~4단어 핵심 쟁점 (예: "수행평가 일정 집중", "화장실 청결 개선", "알림장 소통 강화")
- isRepresentativeQuote: 학교 보고서에 익명 인용할 가치가 있는 구체적·건설적 의견 여부 (boolean)
${vocabHint}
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
 * with max concurrency 2, automatic sequential fallback on 429, Vocabulary Carry-over,
 * AbortSignal propagation, and IndexedDB checkpointing.
 */
export async function runOpenEndedBatchQueue(
  params: RunOpenEndedQueueParams,
): Promise<OpenEndedClassification[]> {
  const {
    client,
    localAiConfig,
    model = GEMINI_MODEL,
    items,
    sessionKey,
    activeDomains,
    batchSize = 60,
    onProgress,
    signal,
  } = params;

  if (items.length === 0) return [];

  const domains = normalizeDomainList(activeDomains ?? [...DEFAULT_EVAL_DOMAINS]);
  const { jsonSchema, zodSchema } = buildOpenEndedBatchSchemas(domains);

  const completedMap = await loadBatchCheckpoint(sessionKey);

  // Pre-filter trivial / no-opinion short answers locally before hitting the LLM
  let preFilteredCount = 0;
  for (const item of items) {
    if (completedMap[item.id]) continue;
    const trivial = preClassifyTrivialResponse(item);
    if (trivial) {
      completedMap[item.id] = trivial;
      preFilteredCount += 1;
    }
  }

  const pendingItems = items.filter((item) => !completedMap[item.id]);

  // Smaller batch size for local Ollama models to ensure strict JSON reliability
  const effectiveBatchSize = localAiConfig
    ? Math.min(25, batchSize)
    : Math.max(20, Math.min(80, batchSize));
  const allBatches = createBatchesByGroup(pendingItems, effectiveBatchSize);
  const totalBatches = allBatches.length;
  let completedBatches = 0;
  let fallbackSequential = Boolean(localAiConfig);

  const itemIdSet = new Set(items.map((item) => item.id));

  const emitProgress = () => {
    let processed = 0;
    for (const id of Object.keys(completedMap)) {
      if (itemIdSet.has(id)) processed += 1;
    }
    onProgress?.({
      completedBatches,
      totalBatches,
      processedResponses: processed,
      totalResponses: items.length,
      fallbackSequential,
      preFilteredCount,
    });
  };

  emitProgress();

  const processBatch = async (chunk: BatchChunk) => {
    if (signal?.aborted) {
      throw new AbortPipelineError();
    }

    const carryOverKeywords = getTopCarryOverKeywords(completedMap, 25);
    const promptText = buildStage1Prompt(chunk.group, chunk.items, domains, carryOverKeywords);
    const systemPrompt =
      '당신은 대한민국 학교 교육과정 평가 데이터 분석 전문가입니다. 모든 응답을 누락 없이 정확하게 분류하고 지정된 JSON 스키마만 출력하세요.';

    const result = localAiConfig
      ? await runLocalOllamaStructuredInteraction({
          config: localAiConfig,
          prompt: `${promptText}\n\n반드시 {"items": [{"id":"...", "topic":"...", "sentiment":"...", "subKeyword":"...", "isRepresentativeQuote": true}]} 형태의 JSON만 출력하세요.`,
          systemInstruction: systemPrompt,
          zodSchema,
          signal,
        })
      : await runStructuredInteraction({
          client: client!,
          model,
          input: promptText,
          systemInstruction: systemPrompt,
          jsonSchema,
          zodSchema,
          thinkingLevel: 'minimal',
          signal,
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
      throw new AbortPipelineError();
    }

    const concurrency =
      fallbackSequential || (cursor === 0 && Object.keys(completedMap).length === 0) ? 1 : 2;
    const slice = allBatches.slice(cursor, cursor + concurrency);
    cursor += slice.length;

    if (slice.length === 1) {
      await processBatch(slice[0]);
    } else {
      await Promise.all(slice.map((chunk) => processBatch(chunk)));
    }
  }

  const ordered = items.map((item) => completedMap[item.id]).filter(Boolean);
  return normalizeAndMergeSimilarKeywords(ordered);
}
