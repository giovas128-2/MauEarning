/**
 * MauEarning — SQLite / AsyncStorage cache & durable outbox.
 * Android/iOS: SQLite. Web: AsyncStorage fallback (web local storage).
 * Per-Firebase-UID storage prevents users from seeing each other's cached records.
 */
import { Platform } from 'react-native';
import * as SQLite from 'expo-sqlite';
import AsyncStorage from '@react-native-async-storage/async-storage';

type CollectionName = 'USUARIOS' | 'CONFIGURACIONES' | 'CARPETAS' | 'PENDIENTES' |
  'NOTIFICACIONES' | 'HISTORIALL' | 'PAPELERA';
export type OfflineRecord = { collection: CollectionName; id: string; data: Record<string, unknown> };
export type PendingRecord = OfflineRecord & { sequence: number };
export type CachedRecord = { id: string; data: Record<string, unknown> };

type SqliteDB = Awaited<ReturnType<typeof SQLite.openDatabaseAsync>>;
let dbPromise: Promise<SqliteDB> | null = null;
function db() {
  if (!dbPromise) dbPromise = (async () => {
    const handle = await SQLite.openDatabaseAsync('mauearning_offline_v1.db');
    await handle.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS cached_documents (
        user_id TEXT NOT NULL, collection_name TEXT NOT NULL, document_id TEXT NOT NULL,
        payload TEXT NOT NULL, PRIMARY KEY (user_id, collection_name, document_id)
      );
      CREATE TABLE IF NOT EXISTS pending_writes (
        sequence INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL, collection_name TEXT NOT NULL, document_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        UNIQUE (user_id, collection_name, document_id)
      );
      CREATE INDEX IF NOT EXISTS pending_by_user ON pending_writes(user_id, sequence);
    `);
    return handle;
  })().catch(error => { dbPromise = null; throw error; });
  return dbPromise;
}

// Avoid importing SQLite on web at runtime: openDatabaseAsync is only called on native.
type WebState = {
  documents: Record<string, Record<string, unknown>>;
  pending: Array<{ sequence: number; collection: CollectionName; id: string; data: Record<string, unknown> }>;
  nextSequence: number;
};
const freshWeb = (): WebState => ({ documents: {}, pending: [], nextSequence: 1 });
const webKey = (owner: string) => `mauearning:offline:v1:${owner}`;
let webMutex: Promise<void> = Promise.resolve();
function serializeWeb<T>(work: () => Promise<T>): Promise<T> {
  const operation = webMutex.then(work, work);
  webMutex = operation.then(() => {}, () => {});
  return operation;
}
async function getWeb(owner: string): Promise<WebState> {
  const raw = await AsyncStorage.getItem(webKey(owner));
  if (!raw) return freshWeb();
  const result = JSON.parse(raw) as WebState;
  return result.documents && result.pending ? result : freshWeb();
}
async function putWeb(owner: string, state: WebState): Promise<void> {
  await AsyncStorage.setItem(webKey(owner), JSON.stringify(state));
}
const key = (collection: string, id: string) => `${collection}:${id}`;

/** Atomic local commit: UI sees the change and an outbox item is retained after a crash. */
export async function queueChanges(owner: string, records: OfflineRecord[]): Promise<void> {
  if (!records.length) return;
  if (Platform.OS === 'web') {
    await serializeWeb(async () => {
      const state = await getWeb(owner);
      for (const record of records) {
        const k = key(record.collection, record.id);
        state.documents[k] = record.data;
        const existing = state.pending.find(p => key(p.collection, p.id) === k);
        if (existing) existing.data = record.data;
        else state.pending.push({ sequence: state.nextSequence++, ...record });
      }
      await putWeb(owner, state);
    });
    return;
  }
  const handle = await db();
  await handle.withExclusiveTransactionAsync(async transaction => {
    for (const {collection, id, data} of records) {
      const json = JSON.stringify(data);
      await transaction.runAsync(
        `INSERT INTO cached_documents(user_id, collection_name, document_id, payload)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id, collection_name, document_id) DO UPDATE SET payload=excluded.payload`,
        owner, collection, id, json,
      );
      // Keep the original sequence so a child's references never upload before its parent.
      await transaction.runAsync(
        `INSERT INTO pending_writes(user_id, collection_name, document_id, payload) VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id, collection_name, document_id) DO UPDATE SET payload=excluded.payload`,
        owner, collection, id, json,
      );
    }
  });
}

/** Cloud refresh must NEVER overwrite an unsent local mutation. */
export async function acceptRemote(owner: string, records: OfflineRecord[]): Promise<void> {
  if (Platform.OS === 'web') {
    await serializeWeb(async () => {
      const state = await getWeb(owner);
      const dirty = new Set(state.pending.map(p => key(p.collection, p.id)));
      for (const record of records) {
        const k = key(record.collection, record.id);
        if (!dirty.has(k)) state.documents[k] = record.data;
      }
      await putWeb(owner, state);
    });
    return;
  }
  const handle = await db();
  await handle.withExclusiveTransactionAsync(async transaction => {
    for (const {collection, id, data} of records) {
      const dirty = await transaction.getFirstAsync<{ found: number }>(
        'SELECT 1 AS found FROM pending_writes WHERE user_id=? AND collection_name=? AND document_id=?',
        owner, collection, id,
      );
      if (dirty) continue;
      await transaction.runAsync(
        `INSERT INTO cached_documents(user_id, collection_name, document_id, payload) VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id, collection_name, document_id) DO UPDATE SET payload=excluded.payload`,
        owner, collection, id, JSON.stringify(data),
      );
    }
  });
}

export async function cachedDocs(owner: string, collection: CollectionName): Promise<CachedRecord[]> {
  if (Platform.OS === 'web') {
    const state = await serializeWeb(() => getWeb(owner));
    return Object.entries(state.documents)
      .filter(([k]) => k.startsWith(`${collection}:`))
      .map(([k, data]) => ({ id: k.slice(collection.length + 1), data: data as Record<string, unknown> }));
  }
  const handle = await db();
  const results = await handle.getAllAsync<{ document_id: string; payload: string }>(
    'SELECT document_id, payload FROM cached_documents WHERE user_id=? AND collection_name=?',
    owner, collection,
  );
  return results.map(row => ({id: row.document_id, data: JSON.parse(row.payload) as Record<string, unknown>}));
}

export async function cachedDoc(owner: string, collection: CollectionName, id: string): Promise<Record<string, unknown> | null> {
  if (Platform.OS === 'web') {
    const state = await serializeWeb(() => getWeb(owner));
    return state.documents[key(collection, id)] ?? null;
  }
  const handle = await db();
  const row = await handle.getFirstAsync<{ payload: string }>(
    'SELECT payload FROM cached_documents WHERE user_id=? AND collection_name=? AND document_id=?',
    owner, collection, id,
  );
  return row ? JSON.parse(row.payload) as Record<string, unknown> : null;
}

export async function listPending(owner: string): Promise<PendingRecord[]> {
  if (Platform.OS === 'web') {
    const state = await serializeWeb(() => getWeb(owner));
    return state.pending.sort((a,b) => a.sequence - b.sequence).map(p => ({...p}));
  }
  const handle = await db();
  const rows = await handle.getAllAsync<{
    sequence: number; collection_name: CollectionName; document_id: string; payload: string;
  }>('SELECT sequence, collection_name, document_id, payload FROM pending_writes WHERE user_id=? ORDER BY sequence', owner);
  return rows.map(row => ({
    sequence: row.sequence, collection: row.collection_name, id: row.document_id,
    data: JSON.parse(row.payload) as Record<string, unknown>,
  }));
}

/** Acknowledges only the exact version uploaded; a more recent edit stays pending. */
export async function acknowledge(owner: string, op: PendingRecord): Promise<void> {
  if (Platform.OS === 'web') {
    await serializeWeb(async () => {
      const state = await getWeb(owner);
      state.pending = state.pending.filter(p =>
        !(p.sequence === op.sequence && p.collection === op.collection && p.id === op.id &&
          JSON.stringify(p.data) === JSON.stringify(op.data)));
      await putWeb(owner, state);
    });
    return;
  }
  const handle = await db();
  await handle.runAsync('DELETE FROM pending_writes WHERE user_id=? AND sequence=? AND payload=?', owner, op.sequence, JSON.stringify(op.data));
}
export async function pendingCount(owner: string): Promise<number> {
  if (Platform.OS === 'web') {
    const state = await serializeWeb(() => getWeb(owner));
    return state.pending.length;
  }
  const handle = await db();
  const row = await handle.getFirstAsync<{ n:number }>(
    'SELECT COUNT(*) AS n FROM pending_writes WHERE user_id=?', owner,
  );
  return row?.n ?? 0;
}
export async function cacheSize(owner: string): Promise<number> {
  if (Platform.OS === 'web') {
    const state = await serializeWeb(() => getWeb(owner));
    return Object.keys(state.documents).length;
  }
  const handle = await db();
  const row = await handle.getFirstAsync<{ n:number }>(
    'SELECT COUNT(*) AS n FROM cached_documents WHERE user_id=?', owner,
  );
  return row?.n ?? 0;
}
