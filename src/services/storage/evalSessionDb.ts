import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  AiProviderMode,
  ApiKeyStorageMode,
  BlindSpotInsight,
  CurriculumEvalReport,
  DraftWorkspaceSettings,
  EvalDomain,
  LocalAiConfig,
  OpenEndedClassification,
  ReportSummaryMeta,
  SwotAnalysis,
} from '../../types/evalBridge';

interface BatchCheckpointRecord {
  sessionKey: string;
  updatedAt: string;
  totalItems: number;
  completedMap: Record<string, OpenEndedClassification>;
}

export interface Stage2CheckpointPayload {
  executiveSummary: string;
  blindSpots: BlindSpotInsight[];
  swotAnalysis: SwotAnalysis;
  codeExecutionNotes?: string;
}

interface Stage2CheckpointRecord {
  sessionKey: string;
  updatedAt: string;
  payload: Stage2CheckpointPayload;
}

interface BaselineRecord {
  schoolKey: string;
  updatedAt: string;
  baseline: Partial<Record<EvalDomain, number>>;
}

interface ReportSnapshotRecord {
  id: string;
  updatedAt: string;
  report: CurriculumEvalReport;
}

interface DraftSettingsRecord {
  id: string;
  settings: DraftWorkspaceSettings;
}

interface EvalBridgeDbSchema extends DBSchema {
  checkpoints: {
    key: string;
    value: BatchCheckpointRecord;
  };
  stage2Checkpoints: {
    key: string;
    value: Stage2CheckpointRecord;
  };
  baselines: {
    key: string;
    value: BaselineRecord;
  };
  reports: {
    key: string;
    value: ReportSnapshotRecord;
  };
  draftSettings: {
    key: string;
    value: DraftSettingsRecord;
  };
}

const DB_NAME = 'eval-bridge-db';
const DB_VERSION = 3;
const API_KEY_STORAGE = 'eval_bridge_gemini_api_key';
const API_KEY_MODE_STORAGE = 'eval_bridge_api_key_storage_mode_v2';
const MODEL_STORAGE = 'eval_bridge_gemini_model';
const AI_PROVIDER_STORAGE = 'eval_bridge_ai_provider';
const LOCAL_AI_CONFIG_STORAGE = 'eval_bridge_local_ai_config';

export const DEFAULT_LOCAL_AI_CONFIG: LocalAiConfig = {
  endpoint: 'http://localhost:11434',
  model: 'gemma3:4b',
};

let dbPromise: Promise<IDBPDatabase<EvalBridgeDbSchema>> | null = null;

function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

async function getDb(): Promise<IDBPDatabase<EvalBridgeDbSchema> | null> {
  if (!isIndexedDbAvailable()) return null;
  if (!dbPromise) {
    dbPromise = openDB<EvalBridgeDbSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('checkpoints')) {
          db.createObjectStore('checkpoints', { keyPath: 'sessionKey' });
        }
        if (!db.objectStoreNames.contains('stage2Checkpoints')) {
          db.createObjectStore('stage2Checkpoints', { keyPath: 'sessionKey' });
        }
        if (!db.objectStoreNames.contains('baselines')) {
          db.createObjectStore('baselines', { keyPath: 'schoolKey' });
        }
        if (!db.objectStoreNames.contains('reports')) {
          db.createObjectStore('reports', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('draftSettings')) {
          db.createObjectStore('draftSettings', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export function loadApiKeyStorageMode(): ApiKeyStorageMode {
  try {
    const raw = localStorage.getItem(API_KEY_MODE_STORAGE);
    return raw === 'LOCAL' ? 'LOCAL' : 'SESSION';
  } catch {
    return 'SESSION';
  }
}

export function loadStoredApiKey(): string {
  try {
    // Check sessionStorage first (default), then localStorage (opt-in persistent mode)
    const sessionKey = sessionStorage.getItem(API_KEY_STORAGE);
    if (sessionKey) return sessionKey;
    const localKey = localStorage.getItem(API_KEY_STORAGE) ?? '';
    if (localKey && loadApiKeyStorageMode() === 'SESSION') {
      // 예전 기본값으로 계속 남아 있던 키는 현재 창으로 옮기고 지운다.
      sessionStorage.setItem(API_KEY_STORAGE, localKey);
      localStorage.removeItem(API_KEY_STORAGE);
    }
    return localKey;
  } catch {
    return '';
  }
}

export function saveStoredApiKey(
  apiKey: string,
  mode: ApiKeyStorageMode = loadApiKeyStorageMode(),
): void {
  try {
    localStorage.setItem(API_KEY_MODE_STORAGE, mode);
    const trimmed = apiKey.trim();
    if (!trimmed) {
      localStorage.removeItem(API_KEY_STORAGE);
      sessionStorage.removeItem(API_KEY_STORAGE);
      return;
    }
    if (mode === 'SESSION') {
      sessionStorage.setItem(API_KEY_STORAGE, trimmed);
      localStorage.removeItem(API_KEY_STORAGE);
    } else {
      localStorage.setItem(API_KEY_STORAGE, trimmed);
      sessionStorage.removeItem(API_KEY_STORAGE);
    }
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function loadAiProviderMode(): AiProviderMode {
  try {
    const raw = localStorage.getItem(AI_PROVIDER_STORAGE);
    return raw === 'LOCAL_OLLAMA' ? 'LOCAL_OLLAMA' : 'GEMINI';
  } catch {
    return 'GEMINI';
  }
}

export function saveAiProviderMode(mode: AiProviderMode): void {
  try {
    localStorage.setItem(AI_PROVIDER_STORAGE, mode);
  } catch {
    // Ignore storage errors
  }
}

export function loadLocalAiConfig(): LocalAiConfig {
  try {
    const raw = localStorage.getItem(LOCAL_AI_CONFIG_STORAGE);
    if (!raw) return DEFAULT_LOCAL_AI_CONFIG;
    const parsed = JSON.parse(raw) as Partial<LocalAiConfig>;
    return {
      endpoint: parsed.endpoint?.trim() || DEFAULT_LOCAL_AI_CONFIG.endpoint,
      model: parsed.model?.trim() || DEFAULT_LOCAL_AI_CONFIG.model,
    };
  } catch {
    return DEFAULT_LOCAL_AI_CONFIG;
  }
}

export function saveLocalAiConfig(config: LocalAiConfig): void {
  try {
    localStorage.setItem(
      LOCAL_AI_CONFIG_STORAGE,
      JSON.stringify({
        endpoint: config.endpoint.trim() || DEFAULT_LOCAL_AI_CONFIG.endpoint,
        model: config.model.trim() || DEFAULT_LOCAL_AI_CONFIG.model,
      }),
    );
  } catch {
    // Ignore storage errors
  }
}

export async function saveDraftSettings(settings: DraftWorkspaceSettings): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.put('draftSettings', { id: 'default', settings });
}

export async function loadDraftSettings(): Promise<DraftWorkspaceSettings | null> {
  const db = await getDb();
  if (!db) return null;
  const rec = await db.get('draftSettings', 'default');
  return rec?.settings ?? null;
}

export function loadStoredModelId(): string {
  try {
    return localStorage.getItem(MODEL_STORAGE) ?? 'gemini-3.5-flash-lite';
  } catch {
    return 'gemini-3.5-flash-lite';
  }
}

export function saveStoredModelId(modelId: string): void {
  try {
    const trimmed = modelId.trim();
    if (trimmed) {
      localStorage.setItem(MODEL_STORAGE, trimmed);
    }
  } catch {
    // Ignore storage errors
  }
}

export async function loadBatchCheckpoint(
  sessionKey: string,
): Promise<Record<string, OpenEndedClassification>> {
  const db = await getDb();
  if (!db) return {};
  const record = await db.get('checkpoints', sessionKey);
  return record?.completedMap ?? {};
}

export async function saveBatchCheckpoint(
  sessionKey: string,
  totalItems: number,
  completedMap: Record<string, OpenEndedClassification>,
): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.put('checkpoints', {
    sessionKey,
    updatedAt: new Date().toISOString(),
    totalItems,
    completedMap,
  });
}

export async function clearBatchCheckpoint(sessionKey: string): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.delete('checkpoints', sessionKey);
}

export async function loadStage2Checkpoint(
  sessionKey: string,
): Promise<Stage2CheckpointPayload | null> {
  const db = await getDb();
  if (!db) return null;
  const record = await db.get('stage2Checkpoints', sessionKey);
  return record?.payload ?? null;
}

export async function saveStage2Checkpoint(
  sessionKey: string,
  payload: Stage2CheckpointPayload,
): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.put('stage2Checkpoints', {
    sessionKey,
    updatedAt: new Date().toISOString(),
    payload,
  });
}

export async function clearStage2Checkpoint(sessionKey: string): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.delete('stage2Checkpoints', sessionKey);
}

export async function savePreviousYearBaseline(
  schoolKey: string,
  baseline: Partial<Record<EvalDomain, number>>,
): Promise<void> {
  const db = await getDb();
  if (!db) return;
  const key = schoolKey.trim();
  if (!key) return;
  await db.put('baselines', {
    schoolKey: key,
    updatedAt: new Date().toISOString(),
    baseline,
  });
}

export async function loadPreviousYearBaseline(
  schoolKey: string,
): Promise<Partial<Record<EvalDomain, number>>> {
  const db = await getDb();
  if (!db) return {};
  const key = schoolKey.trim();
  if (!key) return {};
  const record = await db.get('baselines', key);
  return record?.baseline ?? {};
}

/**
 * Saves a report both under its unique `report.id` (archive history) and updates the `'latest'` pointer.
 */
export async function saveLatestReport(report: CurriculumEvalReport): Promise<void> {
  const db = await getDb();
  if (!db) return;
  const now = new Date().toISOString();
  const stamped: CurriculumEvalReport = { ...report, updatedAt: now };

  await db.put('reports', {
    id: stamped.id,
    updatedAt: now,
    report: stamped,
  });
  await db.put('reports', {
    id: 'latest',
    updatedAt: now,
    report: stamped,
  });
}

export async function loadLatestReport(): Promise<CurriculumEvalReport | null> {
  const db = await getDb();
  if (!db) return null;
  const record = await db.get('reports', 'latest');
  return record?.report ?? null;
}

export async function listSavedReports(): Promise<ReportSummaryMeta[]> {
  const db = await getDb();
  if (!db) return [];
  const all = await db.getAll('reports');
  const seen = new Set<string>();
  const summaries: ReportSummaryMeta[] = [];

  for (const rec of all) {
    if (rec.id === 'latest') continue;
    if (seen.has(rec.report.id)) continue;
    seen.add(rec.report.id);
    summaries.push({
      id: rec.report.id,
      createdAt: rec.report.createdAt,
      updatedAt: rec.updatedAt,
      schoolName: rec.report.schoolProfile.schoolName,
      academicYear: rec.report.schoolProfile.academicYear,
      nextAcademicYear: rec.report.schoolProfile.nextAcademicYear,
      sourceMode: rec.report.sourceMode,
      totalRespondents: rec.report.quantSummary.totalRespondents,
      openEndedCount: rec.report.openEndedClassifications.length,
      blindSpotCount: rec.report.quantSummary.blindSpotDomains.length,
      note: rec.report.note,
    });
  }

  // Fallback if only legacy 'latest' existed before v2 upgrade
  if (summaries.length === 0) {
    const latest = all.find((r) => r.id === 'latest');
    if (latest) {
      summaries.push({
        id: latest.report.id,
        createdAt: latest.report.createdAt,
        updatedAt: latest.updatedAt,
        schoolName: latest.report.schoolProfile.schoolName,
        academicYear: latest.report.schoolProfile.academicYear,
        nextAcademicYear: latest.report.schoolProfile.nextAcademicYear,
        sourceMode: latest.report.sourceMode,
        totalRespondents: latest.report.quantSummary.totalRespondents,
        openEndedCount: latest.report.openEndedClassifications.length,
        blindSpotCount: latest.report.quantSummary.blindSpotDomains.length,
        note: latest.report.note,
      });
    }
  }

  return summaries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function loadReportById(id: string): Promise<CurriculumEvalReport | null> {
  const db = await getDb();
  if (!db) return null;
  const direct = await db.get('reports', id);
  if (direct) return direct.report;
  const latest = await db.get('reports', 'latest');
  if (latest && latest.report.id === id) return latest.report;
  return null;
}

export async function loadAllSavedReports(): Promise<CurriculumEvalReport[]> {
  const db = await getDb();
  if (!db) return [];
  const all = await db.getAll('reports');
  const seen = new Set<string>();
  const reports: CurriculumEvalReport[] = [];
  for (const rec of all) {
    if (rec.id === 'latest') continue;
    if (seen.has(rec.report.id)) continue;
    seen.add(rec.report.id);
    reports.push(rec.report);
  }
  if (reports.length === 0) {
    const latest = all.find((r) => r.id === 'latest');
    if (latest) reports.push(latest.report);
  }
  return reports.sort((a, b) => (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt));
}

export async function deleteReportById(id: string): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.delete('reports', id);
  const latest = await db.get('reports', 'latest');
  if (latest && latest.report.id === id) {
    await db.delete('reports', 'latest');
  }
}

export async function clearLatestReport(): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.delete('reports', 'latest');
}

export interface EvalBridgeProjectPackage {
  format: 'eval-bridge-project';
  version: 2;
  exportedAt: string;
  report: CurriculumEvalReport;
}

export function serializeReportProjectJson(report: CurriculumEvalReport): string {
  const pkg: EvalBridgeProjectPackage = {
    format: 'eval-bridge-project',
    version: 2,
    exportedAt: new Date().toISOString(),
    report,
  };
  return JSON.stringify(pkg, null, 2);
}

export function parseReportProjectJson(jsonText: string): CurriculumEvalReport {
  const parsed: unknown = JSON.parse(jsonText);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('유효한 EvalBridge 프로젝트 JSON 형식이 아닙니다.');
  }
  const obj = parsed as Record<string, unknown>;
  const candidate =
    obj.format === 'eval-bridge-project' && obj.report && typeof obj.report === 'object'
      ? (obj.report as Record<string, unknown>)
      : obj;

  if (
    typeof candidate.id !== 'string' ||
    !candidate.schoolProfile ||
    !candidate.quantSummary ||
    !Array.isArray(candidate.nextYearActionPlan)
  ) {
    throw new Error('프로젝트 파일에 필수 보고서 데이터(schoolProfile, quantSummary, nextYearActionPlan)가 누락되었습니다.');
  }

  // Normalize legacy reports missing v1.1 fields
  const report = candidate as unknown as CurriculumEvalReport;
  const quant = report.quantSummary;
  if (!Array.isArray(quant.teacherBurnoutDomains)) {
    quant.teacherBurnoutDomains = [];
  }
  quant.domainScores = quant.domainScores.map((d) => ({
    ...d,
    overallPositiveRatePooled: d.overallPositiveRatePooled ?? d.overallPositiveRate,
    gapMin: d.gapMin ?? Math.min(d.gapTeacherParent ?? 0, d.gapTeacherStudent ?? 0),
    isTeacherBurnoutGap: d.isTeacherBurnoutGap ?? false,
  }));

  return report;
}
