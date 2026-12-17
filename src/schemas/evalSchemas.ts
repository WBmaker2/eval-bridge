import { z } from 'zod';
import { EVAL_DOMAINS } from '../types/evalBridge';

export const evalDomainSchema = z.enum(EVAL_DOMAINS);
export const sentimentSchema = z.enum(['POSITIVE', 'SUGGESTION', 'CONCERN', 'NEUTRAL']);

// Stage 1: Batch open-ended classification schema
export const openEndedBatchItemZodSchema = z.object({
  id: z.string(),
  topic: evalDomainSchema,
  sentiment: sentimentSchema,
  subKeyword: z.string().min(1),
  isRepresentativeQuote: z.boolean(),
});

export const openEndedBatchZodSchema = z.object({
  items: z.array(openEndedBatchItemZodSchema),
});

export const openEndedBatchJsonSchema = {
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
            enum: [...EVAL_DOMAINS],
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

// Stage 2: 3-party triangulation & blind spots & SWOT schema
export const blindSpotZodSchema = z.object({
  domain: evalDomainSchema,
  title: z.string().min(1),
  gapDescription: z.string().min(1),
  quantEvidence: z.string().min(1),
  studentParentVoice: z.array(z.string()).min(1),
  departmentContext: z.string().min(1),
  rootCause: z.string().min(1),
  severity: z.enum(['HIGH', 'MEDIUM', 'LOW']),
});

export const swotZodSchema = z.object({
  strengths: z.array(z.string()).min(1),
  weaknesses: z.array(z.string()).min(1),
  opportunities: z.array(z.string()).min(1),
  threats: z.array(z.string()).min(1),
});

export const triangulationInsightZodSchema = z.object({
  executiveSummary: z.string().min(1),
  blindSpots: z.array(blindSpotZodSchema).min(1),
  swotAnalysis: swotZodSchema,
});

export const triangulationInsightJsonSchema = {
  type: 'object',
  properties: {
    executiveSummary: { type: 'string' },
    blindSpots: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          domain: { type: 'string', enum: [...EVAL_DOMAINS] },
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

// Stage 3: Next-year action plan & workshop discussion prompts schema
export const nextYearActionZodSchema = z.object({
  id: z.string(),
  priority: z.enum(['P1', 'P2', 'P3']),
  domain: evalDomainSchema,
  currentIssue: z.string().min(1),
  nextYearGoal: z.string().min(1),
  actionItems: z.array(z.string()).min(1),
  ownerDepartment: z.string().min(1),
  budgetHint: z.string().min(1),
  timeline: z.string().min(1),
  successMetric: z.string().min(1),
});

export const workshopPromptZodSchema = z.object({
  id: z.string(),
  agendaTitle: z.string().min(1),
  relatedDomain: evalDomainSchema,
  backgroundStat: z.string().min(1),
  guidingQuestions: z.array(z.string()).min(1),
});

export const nextYearPlanZodSchema = z.object({
  nextYearActionPlan: z.array(nextYearActionZodSchema).min(1),
  workshopDiscussionPrompts: z.array(workshopPromptZodSchema).min(1),
});

export const nextYearPlanJsonSchema = {
  type: 'object',
  properties: {
    nextYearActionPlan: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          priority: { type: 'string', enum: ['P1', 'P2', 'P3'] },
          domain: { type: 'string', enum: [...EVAL_DOMAINS] },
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
          relatedDomain: { type: 'string', enum: [...EVAL_DOMAINS] },
          backgroundStat: { type: 'string' },
          guidingQuestions: { type: 'array', items: { type: 'string' } },
        },
        required: ['id', 'agendaTitle', 'relatedDomain', 'backgroundStat', 'guidingQuestions'],
      },
    },
  },
  required: ['nextYearActionPlan', 'workshopDiscussionPrompts'],
};
