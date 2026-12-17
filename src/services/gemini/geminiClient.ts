import { GoogleGenAI } from '@google/genai';
import type { z } from 'zod';

export const GEMINI_MODEL = 'gemini-3.5-flash-lite';

export type ThinkingLevelOption = 'minimal' | 'low' | 'medium' | 'high';

export class RateLimitError extends Error {
  readonly status = 429;
  constructor(message = 'API 호출 한도(429)에 도달했습니다.') {
    super(message);
    this.name = 'RateLimitError';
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

  // Locate first '{' and last '}' as safety fallback
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export interface StructuredInteractionOptions<T> {
  client: GoogleGenAI;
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
  onRateLimit?: () => void;
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Invokes Gemini 3.5 Flash-Lite via the Interactions API (`ai.interactions.create`)
 * without deprecated temperature/top_p/top_k parameters, enforcing JSON schema + Zod validation.
 */
export async function runStructuredInteraction<T>(
  options: StructuredInteractionOptions<T>,
): Promise<T> {
  const {
    client,
    input,
    systemInstruction,
    jsonSchema,
    zodSchema,
    thinkingLevel,
    enableCodeExecution = false,
    maxRetries = 3,
    onRateLimit,
  } = options;

  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await client.interactions.create({
        model: GEMINI_MODEL,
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

      const rawText = response.output_text;
      if (!rawText) {
        throw new Error('Gemini API가 빈 응답을 반환했습니다.');
      }

      const jsonStr = extractJsonText(rawText);
      const parsedJson: unknown = JSON.parse(jsonStr);
      const validated = zodSchema.parse(parsedJson);
      return validated;
    } catch (error) {
      lastError = error;
      if (isRateLimitError(error)) {
        onRateLimit?.();
        if (attempt < maxRetries) {
          const backoffMs = 2000 * Math.pow(2, attempt) + Math.floor(Math.random() * 500);
          await sleep(backoffMs);
          continue;
        }
        throw new RateLimitError(
          '무료 티어 분당 요청 한도(429)가 초과되었습니다. 진행 내용이 체크포인트에 저장되었으니 잠시 후 이어하기를 실행해 주세요.',
        );
      }

      // Retry once on transient JSON parse / network errors
      if (attempt < 1) {
        await sleep(1200);
        continue;
      }
      throw error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Gemini API 호출에 실패했습니다.');
}
