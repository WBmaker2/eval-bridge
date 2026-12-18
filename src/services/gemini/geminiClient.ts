import { GoogleGenAI } from '@google/genai';
import type { z } from 'zod';
import type { LocalAiConfig } from '../../types/evalBridge';

export const GEMINI_MODEL = 'gemini-3.5-flash-lite';

export const GEMINI_MODEL_OPTIONS: Array<{
  id: string;
  label: string;
  description: string;
}> = [
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite (권장·무료 티어 최적)',
    description: '1M 컨텍스트 + 고속 배치 군집화 + Code Execution 지원',
  },
  {
    id: 'gemini-3.5-flash',
    label: 'Gemini 3.5 Flash (고정밀 균형)',
    description: '복잡한 부서 반성자료 다량 투입 시 심층 추론 강화',
  },
  {
    id: 'gemini-2.5-flash',
    label: 'Gemini 2.5 Flash (호환 폴백)',
    description: '구형 키 또는 특정 리전 할당량 대응용',
  },
];

export type ThinkingLevelOption = 'minimal' | 'low' | 'medium' | 'high';

export class RateLimitError extends Error {
  readonly status = 429;
  constructor(message = 'API 호출 한도(429)에 도달했습니다.') {
    super(message);
    this.name = 'RateLimitError';
  }
}

export class AbortPipelineError extends Error {
  constructor(message = '사용자에 의해 분석이 중단되었습니다.') {
    super(message);
    this.name = 'AbortPipelineError';
  }
}

export function isRateLimitError(error: unknown): boolean {
  if (error instanceof RateLimitError) return true;
  if (!error || typeof error !== 'object') return false;
  const errObj = error as { status?: number; code?: number; message?: string };
  if (errObj.status === 429 || errObj.code === 429) return true;
  const msg = String(errObj.message ?? '');
  return /429|RESOURCE_EXHAUSTED|quota|rate.?limit/i.test(msg);
}

export function createGeminiClient(apiKey: string): GoogleGenAI {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    throw new Error('Google AI Studio API 키가 입력되지 않았습니다.');
  }
  return new GoogleGenAI({ apiKey: trimmed });
}

function extractJsonText(rawText: string): string {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced) return fenced[1].trim();

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

function extractCodeExecutionNotes(response: unknown): string | undefined {
  if (!response || typeof response !== 'object') return undefined;
  const outputs = (response as { outputs?: unknown[] }).outputs;
  if (!Array.isArray(outputs)) return undefined;

  const chunks: string[] = [];
  for (const out of outputs) {
    if (!out || typeof out !== 'object') continue;
    const rec = out as Record<string, unknown>;
    const type = String(rec.type ?? '');
    if (type === 'code_execution_call' && rec.arguments && typeof rec.arguments === 'object') {
      const code = (rec.arguments as Record<string, unknown>).code;
      if (typeof code === 'string' && code.trim()) {
        chunks.push(`[Python 검산 코드]\n${code.trim()}`);
      }
    } else if (type === 'code_execution_result') {
      const result = rec.result ?? rec.output;
      if (typeof result === 'string' && result.trim()) {
        chunks.push(`[Python 실행 결과]\n${result.trim()}`);
      }
    }
  }

  return chunks.length > 0 ? chunks.join('\n\n') : undefined;
}

async function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    throw new AbortPipelineError();
  }
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new AbortPipelineError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export interface StructuredInteractionOptions<T> {
  client: GoogleGenAI;
  model?: string;
  input:
    | string
    | Array<
        | { type: 'text'; text: string }
        | { type: 'document'; data: string; mime_type: 'application/pdf' }
      >;
  systemInstruction?: string;
  jsonSchema: Record<string, unknown>;
  zodSchema: z.ZodType<T>;
  thinkingLevel: ThinkingLevelOption;
  enableCodeExecution?: boolean;
  maxRetries?: number;
  signal?: AbortSignal;
  onRateLimit?: () => void;
}

export interface StructuredInteractionMetaResult<T> {
  data: T;
  codeExecutionNotes?: string;
}

/**
 * Invokes Gemini via the Interactions API (`ai.interactions.create`)
 * with AbortSignal awareness, exponential backoff on 429, and JSON schema + Zod validation.
 */
export async function runStructuredInteractionWithMeta<T>(
  options: StructuredInteractionOptions<T>,
): Promise<StructuredInteractionMetaResult<T>> {
  const {
    client,
    model = GEMINI_MODEL,
    input,
    systemInstruction,
    jsonSchema,
    zodSchema,
    thinkingLevel,
    enableCodeExecution = false,
    maxRetries = 3,
    signal,
    onRateLimit,
  } = options;

  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (signal?.aborted) {
      throw new AbortPipelineError();
    }

    try {
      const response = await client.interactions.create({
        model,
        input,
        ...(systemInstruction ? { system_instruction: systemInstruction } : {}),
        ...(enableCodeExecution ? { tools: [{ type: 'code_execution' }] } : {}),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: jsonSchema,
        },
        generation_config: {
          thinking_level: thinkingLevel,
        },
        store: false,
      });

      if (signal?.aborted) {
        throw new AbortPipelineError();
      }

      const rawText = response.output_text;
      if (!rawText) {
        throw new Error('Gemini API가 빈 응답을 반환했습니다.');
      }

      const jsonStr = extractJsonText(rawText);
      const parsedJson: unknown = JSON.parse(jsonStr);
      const validated = zodSchema.parse(parsedJson);
      const codeExecutionNotes = enableCodeExecution
        ? extractCodeExecutionNotes(response)
        : undefined;

      return { data: validated, codeExecutionNotes };
    } catch (error) {
      if (error instanceof AbortPipelineError || signal?.aborted) {
        throw new AbortPipelineError();
      }
      lastError = error;
      if (isRateLimitError(error)) {
        onRateLimit?.();
        if (attempt < maxRetries) {
          const backoffMs = 2000 * Math.pow(2, attempt) + Math.floor(Math.random() * 500);
          await sleepWithAbort(backoffMs, signal);
          continue;
        }
        throw new RateLimitError(
          '무료 티어 분당 요청 한도(429)가 초과되었습니다. 진행 내용이 체크포인트에 저장되었으니 잠시 후 이어하기를 실행해 주세요.',
        );
      }

      if (attempt < 1) {
        await sleepWithAbort(1200, signal);
        continue;
      }
      throw error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Gemini API 호출에 실패했습니다.');
}

export async function runStructuredInteraction<T>(
  options: StructuredInteractionOptions<T>,
): Promise<T> {
  const { data } = await runStructuredInteractionWithMeta(options);
  return data;
}

/**
 * Lightweight connectivity check to validate an API key & model before running a full pipeline.
 */
export async function testGeminiApiKey(
  apiKey: string,
  model = GEMINI_MODEL,
): Promise<{ ok: boolean; latencyMs: number; message: string }> {
  const start = Date.now();
  try {
    const client = createGeminiClient(apiKey);
    const response = await client.interactions.create({
      model,
      input: 'Reply with OK.',
      generation_config: { thinking_level: 'minimal' },
      store: false,
    });
    const latencyMs = Date.now() - start;
    if (response.output_text) {
      return {
        ok: true,
        latencyMs,
        message: `${model} 연결 확인 완료 (${latencyMs}ms)`,
      };
    }
    return { ok: false, latencyMs, message: '응답은 수신되었으나 출력 텍스트가 비어 있습니다.' };
  } catch (err) {
    const latencyMs = Date.now() - start;
    const msg = err instanceof Error ? err.message : '알 수 없는 API 오류';
    return {
      ok: false,
      latencyMs,
      message: isRateLimitError(err)
        ? 'API 키는 유효하나 현재 분당 호출 한도(429)에 도달했습니다.'
        : `연결 실패: ${msg}`,
    };
  }
}

/**
 * Invokes a local Ollama server (`POST /api/chat` with `format: "json"`) for 100% offline/on-premise AI analysis.
 */
export async function runLocalOllamaStructuredInteraction<T>(options: {
  config: LocalAiConfig;
  prompt: string;
  systemInstruction?: string;
  zodSchema: z.ZodType<T>;
  signal?: AbortSignal;
}): Promise<T> {
  const { config, prompt, systemInstruction, zodSchema, signal } = options;
  if (signal?.aborted) throw new AbortPipelineError();

  const endpoint = config.endpoint.replace(/\/+$/, '');
  const res = await fetch(`${endpoint}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      model: config.model,
      stream: false,
      format: 'json',
      messages: [
        ...(systemInstruction ? [{ role: 'system', content: systemInstruction }] : []),
        { role: 'user', content: prompt },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`로컬 Ollama 서버 오류 (${res.status}): ${res.statusText}`);
  }
  const payload = (await res.json()) as { message?: { content?: string }; response?: string };
  const rawText = payload.message?.content ?? payload.response ?? '';
  if (!rawText) {
    throw new Error('로컬 Ollama 모델이 빈 응답을 반환했습니다.');
  }
  const jsonStr = extractJsonText(rawText);
  return zodSchema.parse(JSON.parse(jsonStr));
}

export async function testLocalOllamaConnection(
  config: LocalAiConfig,
): Promise<{ ok: boolean; latencyMs: number; message: string; models?: string[] }> {
  const start = Date.now();
  try {
    const endpoint = config.endpoint.replace(/\/+$/, '');
    const res = await fetch(`${endpoint}/api/tags`);
    const latencyMs = Date.now() - start;
    if (!res.ok) {
      return { ok: false, latencyMs, message: `Ollama 연결 실패 (HTTP ${res.status})` };
    }
    const data = (await res.json()) as { models?: Array<{ name?: string }> };
    const names = (data.models ?? []).map((m) => m.name ?? '').filter(Boolean);
    const hasModel = names.some((n) => n === config.model || n.startsWith(`${config.model}:`));
    return {
      ok: true,
      latencyMs,
      models: names,
      message: hasModel
        ? `로컬 Ollama 연결 완료 · 모델(${config.model}) 확인 (${latencyMs}ms)`
        : `Ollama 연결 성공 (${latencyMs}ms). 설치된 모델: ${names.slice(0, 5).join(', ') || '없음'}`,
    };
  } catch (err) {
    const latencyMs = Date.now() - start;
    const msg = err instanceof Error ? err.message : '알 수 없는 오류';
    return {
      ok: false,
      latencyMs,
      message: `로컬 Ollama 접속 불가 (${msg}). OLLAMA_ORIGINS="*" 로 실행했는지 확인하세요.`,
    };
  }
}

/**
 * Runs a free-form text query (used by Eval Copilot) against Gemini or Local Ollama.
 */
export async function runTextInteraction(params: {
  apiKey?: string;
  model?: string;
  localAiConfig?: LocalAiConfig;
  systemInstruction: string;
  prompt: string;
}): Promise<string> {
  const { apiKey, model = GEMINI_MODEL, localAiConfig, systemInstruction, prompt } = params;

  if (localAiConfig) {
    const endpoint = localAiConfig.endpoint.replace(/\/+$/, '');
    const res = await fetch(`${endpoint}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: localAiConfig.model,
        stream: false,
        messages: [
          { role: 'system', content: systemInstruction },
          { role: 'user', content: prompt },
        ],
      }),
    });
    if (!res.ok) {
      throw new Error(`로컬 Ollama 오류 (${res.status})`);
    }
    const data = (await res.json()) as { message?: { content?: string } };
    return data.message?.content?.trim() || '응답을 생성하지 못했습니다.';
  }

  if (apiKey?.trim()) {
    const client = createGeminiClient(apiKey);
    const res = await client.interactions.create({
      model,
      input: prompt,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'low' },
      store: false,
    });
    return res.output_text?.trim() || '응답을 생성하지 못했습니다.';
  }

  throw new Error('NO_AI_PROVIDER');
}
