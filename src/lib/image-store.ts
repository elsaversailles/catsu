/**
 * Screenshots are too large for localStorage, so they live in IndexedDB.
 * When IndexedDB isn't available (tests, some private modes) an in-memory
 * map keeps the app working for the current session.
 */

const DB_NAME = "portfolio-labs";
const STORE = "images";

const memory = new Map<string, string>();
let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    });
  }
  return dbPromise;
}

async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T | undefined> {
  const db = await openDb();
  if (!db) {
    return undefined;
  }
  return new Promise((resolve, reject) => {
    const request = action(db.transaction(STORE, mode).objectStore(STORE));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export const imageStore = {
  async put(key: string, dataUrl: string): Promise<void> {
    if (!(await openDb())) {
      memory.set(key, dataUrl);
      return;
    }
    await run("readwrite", (store) => store.put(dataUrl, key));
  },

  async get(key: string): Promise<string | null> {
    if (!(await openDb())) {
      return memory.get(key) ?? null;
    }
    const value = await run<string>("readonly", (store) => store.get(key));
    return typeof value === "string" ? value : null;
  },

  async remove(key: string): Promise<void> {
    if (!(await openDb())) {
      memory.delete(key);
      return;
    }
    await run("readwrite", (store) => store.delete(key));
  },

  /** Removes every image whose key starts with `prefix`. */
  async removePrefix(prefix: string): Promise<void> {
    for (const key of [...memory.keys()]) {
      if (key.startsWith(prefix)) {
        memory.delete(key);
      }
    }
    if (!(await openDb())) {
      return;
    }
    const keys = await run<IDBValidKey[]>("readonly", (store) =>
      store.getAllKeys(IDBKeyRange.bound(prefix, `${prefix}\uffff`)),
    );
    for (const key of keys ?? []) {
      await run("readwrite", (store) => store.delete(key));
    }
  },
  async copy(from: string, to: string): Promise<boolean> {
    const value = await imageStore.get(from);
    if (!value) {
      return false;
    }
    await imageStore.put(to, value);
    return true;
  },

  async clear(): Promise<void> {
    memory.clear();
    if (await openDb()) {
      await run("readwrite", (store) => store.clear());
    }
  },
};
