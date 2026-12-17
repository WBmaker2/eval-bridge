import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  CurriculumEvalReport,
  EvalDomain,
  OpenEndedClassification,
} from '../../types/evalBridge';

interface BatchCheckpointRecord {
  sessionKey: string;
  updatedAt: string;
  totalItems: number;
  completedMap: Record<string, OpenEndedClassification>;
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

interface EvalBridgeDbSchema extends DBSchema {
  checkpoints: {
    key: string;
    value: BatchCheckpointRecord;
  };
  baselines: {
    key: string;
    value: BaselineRecord;
  };
  reports: {
    key: string;
    value: ReportSnapshotRecord;
  };
}

const DB_NAME = 'eval-bridge-db';
const DB_VERSION = 1;
const API_KEY_STORAGE = 'eval_bridge_gemini_api_key';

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
        if (!db.objectStoreNames.contains('baselines')) {
          db.createObjectStore('baselines', { keyPath: 'schoolKey' });
        }
        if (!db.objectStoreNames.contains('reports')) {
          db.createObjectStore('reports', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export function loadStoredApiKey(): string {
  try {
    return localStorage.getItem(API_KEY_STORAGE) ?? '';
  } catch {
    return '';
  }
}

export function saveStoredApiKey(apiKey: string): void {
  try {
    const trimmed = apiKey.trim();
    if (!trimmed) {
      localStorage.removeItem(API_KEY_STORAGE);
    } else {
      localStorage.setItem(API_KEY_STORAGE, trimmed);
    }
  } catch {
    // Ignore storage quota / private mode errors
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

export async function savePreviousYearBaseline(
  schoolKey: string,
  baseline: Partial<Record<EvalDomain, number>>,
): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.put('baselines', {
    schoolKey,
    updatedAt: new Date().toISOString(),
    baseline,
  });
}

export async function loadPreviousYearBaseline(
  schoolKey: string,
): Promise<Partial<Record<EvalDomain, number>>> {
  const db = await getDb();
  if (!db) return {};
  const record = await db.get('baselines', schoolKey);
  return record?.baseline ?? {};
}

export async function saveLatestReport(report: CurriculumEvalReport): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.put('reports', {
    id: 'latest',
    updatedAt: new Date().toISOString(),
    report,
  });
}

export async function loadLatestReport(): Promise<CurriculumEvalReport | null> {
  const db = await getDb();
  if (!db) return null;
  const record = await db.get('reports', 'latest');
  return record?.report ?? null;
}

export async function clearLatestReport(): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.delete('reports', 'latest');
}
