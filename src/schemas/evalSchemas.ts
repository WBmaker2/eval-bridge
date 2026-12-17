import { z } from 'zod';
import { DEFAULT_EVAL_DOMAINS, normalizeDomainList } from '../types/evalBridge';

export const sentimentSchema = z.enum(['POSITIVE', 'SUGGESTION', 'CONCERN', 'NEUTRAL']);

export function createDomainZodSchema(domains?: string[]) {
  const list = normalizeDomainList(domains);
  return z
    .string()
    .min(1)
    .transform((val) => (list.includes(val) ? val : '기타'));
}

export function buildOpenEndedBatchSchemas(domains?: string[]) {
  const domainList = normalizeDomainList(domains);
  const domainZod = createDomainZodSchema(domainList);

  const itemZod = z.object({
    id: z.string(),
    topic: domainZod,
    sentiment: sentimentSchema,
    subKeyword: z.string().min(1),
    isRepresentativeQuote: z.boolean(),
  });

  const zodSchema = z.object({
    items: z.array(itemZod),
  });

  const jsonSchema = {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            topic: {
              type: 'string',
              enum: domainList,
            },
            sentiment: {
              type: 'string',
              enum: ['POSITIVE', 'SUGGESTION', 'CONCERN', 'NEUTRAL'],
            },
            subKeyword: { type: 'string' },
            isRepresentativeQuote: { type: 'boolean' },
          },
          required: ['id', 'topic', 'sentiment', 'subKeyword', 'isRepresentativeQuote'],
        },
      },
    },
    required: ['items'],
  };

  return { zodSchema, jsonSchema };
}

export function buildTriangulationSchemas(domains?: string[]) {
  const domainList = normalizeDomainList(domains);
  const domainZod = createDomainZodSchema(domainList);

  const blindSpotZod = z.object({
    domain: domainZod,
    title: z.string().min(1),
    gapDescription: z.string().min(1),
    quantEvidence: z.string().min(1),
    studentParentVoice: z.array(z.string()).min(1),
    departmentContext: z.string().min(1),
    rootCause: z.string().min(1),
    severity: z.enum(['HIGH', 'MEDIUM', 'LOW']),
  });

  const swotZod = z.object({
    strengths: z.array(z.string()).min(1),
    weaknesses: z.array(z.string()).min(1),
    opportunities: z.array(z.string()).min(1),
    threats: z.array(z.string()).min(1),
  });

  const zodSchema = z.object({
    executiveSummary: z.string().min(1),
    blindSpots: z.array(blindSpotZod).min(1),
    swotAnalysis: swotZod,
  });

  const jsonSchema = {
    type: 'object',
    properties: {
      executiveSummary: { type: 'string' },
      blindSpots: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            domain: { type: 'string', enum: domainList },
            title: { type: 'string' },
            gapDescription: { type: 'string' },
            quantEvidence: { type: 'string' },
            studentParentVoice: {
              type: 'array',
              items: { type: 'string' },
            },
            departmentContext: { type: 'string' },
            rootCause: { type: 'string' },
            severity: { type: 'string', enum: ['HIGH', 'MEDIUM', 'LOW'] },
          },
          required: [
            'domain',
            'title',
            'gapDescription',
            'quantEvidence',
            'studentParentVoice',
            'departmentContext',
            'rootCause',
            'severity',
          ],
        },
      },
      swotAnalysis: {
        type: 'object',
        properties: {
          strengths: { type: 'array', items: { type: 'string' } },
          weaknesses: { type: 'array', items: { type: 'string' } },
          opportunities: { type: 'array', items: { type: 'string' } },
          threats: { type: 'array', items: { type: 'string' } },
        },
        required: ['strengths', 'weaknesses', 'opportunities', 'threats'],
      },
    },
    required: ['executiveSummary', 'blindSpots', 'swotAnalysis'],
  };

  return { zodSchema, jsonSchema };
}

export function buildNextYearPlanSchemas(domains?: string[]) {
  const domainList = normalizeDomainList(domains);
  const domainZod = createDomainZodSchema(domainList);

  const actionZod = z.object({
    id: z.string(),
    priority: z.enum(['P1', 'P2', 'P3']),
    domain: domainZod,
    currentIssue: z.string().min(1),
    nextYearGoal: z.string().min(1),
    actionItems: z.array(z.string()).min(1),
    ownerDepartment: z.string().min(1),
    budgetHint: z.string().min(1),
    timeline: z.string().min(1),
    successMetric: z.string().min(1),
  });

  const workshopPromptZod = z.object({
    id: z.string(),
    agendaTitle: z.string().min(1),
    relatedDomain: domainZod,
    backgroundStat: z.string().min(1),
    guidingQuestions: z.array(z.string()).min(1),
  });

  const zodSchema = z.object({
    nextYearActionPlan: z.array(actionZod).min(1),
    workshopDiscussionPrompts: z.array(workshopPromptZod).min(1),
  });

  const jsonSchema = {
    type: 'object',
    properties: {
      nextYearActionPlan: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            priority: { type: 'string', enum: ['P1', 'P2', 'P3'] },
            domain: { type: 'string', enum: domainList },
            currentIssue: { type: 'string' },
            nextYearGoal: { type: 'string' },
            actionItems: { type: 'array', items: { type: 'string' } },
            ownerDepartment: { type: 'string' },
            budgetHint: { type: 'string' },
            timeline: { type: 'string' },
            successMetric: { type: 'string' },
          },
          required: [
            'id',
            'priority',
            'domain',
            'currentIssue',
            'nextYearGoal',
            'actionItems',
            'ownerDepartment',
            'budgetHint',
            'timeline',
            'successMetric',
          ],
        },
      },
      workshopDiscussionPrompts: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            agendaTitle: { type: 'string' },
            relatedDomain: { type: 'string', enum: domainList },
            backgroundStat: { type: 'string' },
            guidingQuestions: { type: 'array', items: { type: 'string' } },
          },
          required: ['id', 'agendaTitle', 'relatedDomain', 'backgroundStat', 'guidingQuestions'],
        },
      },
    },
    required: ['nextYearActionPlan', 'workshopDiscussionPrompts'],
  };

  return { zodSchema, jsonSchema };
}

// Backward-compatible default exports
const defaultStage1 = buildOpenEndedBatchSchemas([...DEFAULT_EVAL_DOMAINS]);
const defaultStage2 = buildTriangulationSchemas([...DEFAULT_EVAL_DOMAINS]);
const defaultStage3 = buildNextYearPlanSchemas([...DEFAULT_EVAL_DOMAINS]);

export const evalDomainSchema = createDomainZodSchema([...DEFAULT_EVAL_DOMAINS]);
export const openEndedBatchZodSchema = defaultStage1.zodSchema;
export const openEndedBatchJsonSchema = defaultStage1.jsonSchema;
export const triangulationInsightZodSchema = defaultStage2.zodSchema;
export const triangulationInsightJsonSchema = defaultStage2.jsonSchema;
export const nextYearPlanZodSchema = defaultStage3.zodSchema;
export const nextYearPlanJsonSchema = defaultStage3.jsonSchema;
