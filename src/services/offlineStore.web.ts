/**
 * Almacenamiento de MauEarning exclusivo del navegador.
 *
 * Metro resuelve este archivo en web en lugar de offlineStore.ts.
 * No importar expo-sqlite aquí: su implementación web requiere WASM,
 * y la aplicación ya utiliza AsyncStorage para esta plataforma.
 *
 * Se conserva la misma clave y el formato de cache del almacén anterior,
 * para que la versión web siga leyendo los datos que había guardado.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

type CollectionName = 'USUARIOS' | 'CONFIGURACIONES' | 'CARPETAS' | 'PENDIENTES' |
  'NOTIFICACIONES' | 'HISTORIALL' | 'PAPELERA';

export type OfflineRecord = {
  collection: CollectionName;
  id: string;
  data: Record<string, unknown>;
};
export type PendingRecord = OfflineRecord & { sequence: number };
export type CachedRecord = { id: string; data: Record<string, unknown> };

type WebState = {
  documents: Record<string, Record<string, unknown>>;
  pending: PendingRecord[];
  nextSequence: number;
};

const fresh = (): WebState => ({ documents: {}, pending: [], nextSequence: 1 });
const key = (collection: string, id: string) => collection + ':' + id;
const storageKey = (owner: string) => 'mauearning:offline:v1:' + owner;

// Serializa lecturas y escrituras que alteran el mismo documento de cache
// para evitar que dos cambios de la interfaz se sobrescriban.
let mutex: Promise<void> = Promise.resolve();
function serialize<T>(work: () => Promise<T>): Promise<T> {
  const operation = mutex.then(work, work);
  mutex = operation.then(() => undefined, () => undefined);
  return operation;
}

async function read(owner: string): Promise<WebState> {
  const raw = await AsyncStorage.getItem(storageKey(owner));
  if (!raw) return fresh();
  const parsed = JSON.parse(raw) as Partial<WebState>;
  if (!parsed || !parsed.documents || !Array.isArray(parsed.pending)) return fresh();
  return {
    documents: parsed.documents,
    pending: parsed.pending,
    nextSequence: Number.isFinite(parsed.nextSequence)
      ? Math.max(1, parsed.nextSequence as number)
      : parsed.pending.reduce((m, p) => Math.max(m, p.sequence), 0) + 1,
  };
}

async function write(owner: string, state: WebState): Promise<void> {
  await AsyncStorage.setItem(storageKey(owner), JSON.stringify(state));
}

/** Guarda primero en el navegador y coloca los cambios en la cola de sincronización. */
export async function queueChanges(owner: string, records: OfflineRecord[]): Promise<void> {
  if (records.length === 0) return;
  await serialize(async () => {
    const state = await read(owner);
    for (const entry of records) {
      const k = key(entry.collection, entry.id);
      state.documents[k] = entry.data;
      const pending = state.pending.find(p => key(p.collection, p.id) === k);
      if (pending) {
        pending.data = entry.data;
      } else {
        state.pending.push({ ...entry, sequence: state.nextSequence++ });
      }
    }
    await write(owner, state);
  });
}

/** Nunca sobrescribe cambios locales que aún esperan sincronizarse. */
export async function acceptRemote(owner: string, records: OfflineRecord[]): Promise<void> {
  await serialize(async () => {
    const state = await read(owner);
    const changed = new Set(state.pending.map(p => key(p.collection, p.id)));
    for (const entry of records) {
      const k = key(entry.collection, entry.id);
      if (!changed.has(k)) state.documents[k] = entry.data;
    }
    await write(owner, state);
  });
}

export async function cachedDocs(owner: string, collection: CollectionName): Promise<CachedRecord[]> {
  const state = await serialize(() => read(owner));
  return Object.entries(state.documents)
    .filter(([k]) => k.startsWith(collection + ':'))
    .map(([k, data]) => ({
      id: k.slice(collection.length + 1),
      data,
    }));
}

export async function cachedDoc(
  owner: string, collection: CollectionName, id: string,
): Promise<Record<string, unknown> | null> {
  const state = await serialize(() => read(owner));
  return state.documents[key(collection, id)] ?? null;
}

export async function listPending(owner: string): Promise<PendingRecord[]> {
  const state = await serialize(() => read(owner));
  return state.pending.slice().sort((a, b) => a.sequence - b.sequence);
}

/** Borra solo la versión exacta subida; conserva una edición más reciente. */
export async function acknowledge(owner: string, op: PendingRecord): Promise<void> {
  await serialize(async () => {
    const state = await read(owner);
    state.pending = state.pending.filter(p =>
      !(p.sequence === op.sequence &&
        p.collection === op.collection &&
        p.id === op.id &&
        JSON.stringify(p.data) === JSON.stringify(op.data)),
    );
    await write(owner, state);
  });
}

export async function pendingCount(owner: string): Promise<number> {
  const state = await serialize(() => read(owner));
  return state.pending.length;
}

export async function cacheSize(owner: string): Promise<number> {
  const state = await serialize(() => read(owner));
  return Object.keys(state.documents).length;
}
