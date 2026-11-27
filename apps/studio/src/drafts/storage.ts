// SPDX-License-Identifier: EPL-2.0

/** What is kept of a draft between visits: its changed files, and its undo and redo steps. */
export interface StoredDraft {
  readonly version: 1;
  /** The changed files of each step, oldest first: file by repo path. */
  readonly past: readonly Record<string, unknown>[];
  readonly present: Record<string, unknown>;
  /** Steps undone, the next to redo first. */
  readonly future: readonly Record<string, unknown>[];
  /** A fingerprint of each saved file the draft changes, as it was when kept. */
  readonly basis: Readonly<Record<string, string>>;
  /** The renames already made in the code of the suite's methods, which the steps' renames are counted from. */
  readonly applied?: readonly unknown[];
}

/** Where drafts are kept, by model. Never throws: a store that fails keeps drafts in memory. */
export interface DraftStorage {
  /** Whether drafts survive a reload (false once IndexedDB has failed). */
  readonly persistent: boolean;
  load(id: string): Promise<StoredDraft | undefined>;
  save(id: string, draft: StoredDraft): Promise<void>;
  remove(id: string): Promise<void>;
}

/** Drafts in memory only: for tests, and where IndexedDB is not there. */
export function memoryStorage(): DraftStorage {
  const kept = new Map<string, StoredDraft>();
  return {
    persistent: false,
    load: (id) => Promise.resolve(kept.get(id)),
    save: (id, draft) => {
      kept.set(id, draft);
      return Promise.resolve();
    },
    remove: (id) => {
      kept.delete(id);
      return Promise.resolve();
    },
  };
}

const DATABASE = 'metascape';
const STORE = 'drafts';

const request = <T>(from: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    from.onsuccess = () => resolve(from.result);
    from.onerror = () => reject(from.error ?? new Error('IndexedDB failed'));
  });

function openDatabase(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const opening = factory.open(DATABASE, 1);
    opening.onupgradeneeded = () => {
      if (!opening.result.objectStoreNames.contains(STORE)) opening.result.createObjectStore(STORE);
    };
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = () => reject(opening.error ?? new Error('IndexedDB failed'));
    opening.onblocked = () => reject(new Error('IndexedDB is blocked'));
  });
}

/**
 * Drafts in IndexedDB, one record per model. If IndexedDB is missing or fails
 * (a private window, blocked or full storage), the drafts of the visit are
 * kept in memory instead, and `persistent` says so.
 */
export function indexedDbStorage(
  factory: IDBFactory | undefined = globalThis.indexedDB,
): DraftStorage {
  const memory = memoryStorage();
  let database: Promise<IDBDatabase> | undefined;
  let failed = factory === undefined;
  const fail = (): void => {
    failed = true;
  };
  const transact = async <T>(
    work: (store: IDBObjectStore) => IDBRequest<T>,
    mode: IDBTransactionMode,
  ): Promise<T> => {
    const open = await (database ??= openDatabase(factory!));
    const transaction = open.transaction(STORE, mode);
    const result = await request(work(transaction.objectStore(STORE)));
    return result;
  };
  return {
    get persistent() {
      return !failed;
    },
    async load(id) {
      if (failed) return memory.load(id);
      try {
        return (await transact(
          (store) => store.get(id) as IDBRequest<StoredDraft | undefined>,
          'readonly',
        )) as StoredDraft | undefined;
      } catch {
        fail();
        return memory.load(id);
      }
    },
    async save(id, draft) {
      if (failed) return memory.save(id, draft);
      try {
        await transact((store) => store.put(draft, id), 'readwrite');
      } catch {
        fail();
        await memory.save(id, draft);
      }
    },
    async remove(id) {
      if (failed) return memory.remove(id);
      try {
        await transact((store) => store.delete(id), 'readwrite');
      } catch {
        fail();
        await memory.remove(id);
      }
    },
  };
}
