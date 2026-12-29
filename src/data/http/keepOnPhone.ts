// The catalog answers (products, vendors, places) kept on the phone between visits (29/12: 10,000+ products,
// ~3 MB, were downloaded again every time the app was opened). The server still decides: the phone sends the
// version it holds and gets "unchanged" (a few bytes) or the new answer. IndexedDB, not localStorage: the
// product list is bigger than localStorage allows on some phones. Anything going wrong here just means a
// normal download, never an error.
const DB = "mbvi-keep";
const STORE = "answers";

function open(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

let db: Promise<IDBDatabase | null> | null = null;
const handle = () => (db ??= open());

export interface Kept {
  version: string;
  result: unknown;
}

export async function readKept(key: string): Promise<Kept | null> {
  const d = await handle();
  if (!d) return null;
  return new Promise((resolve) => {
    try {
      const req = d.transaction(STORE, "readonly").objectStore(STORE).get(key);
      req.onsuccess = () => resolve((req.result as Kept | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function writeKept(key: string, value: Kept): Promise<void> {
  const d = await handle();
  if (!d) return;
  try {
    d.transaction(STORE, "readwrite").objectStore(STORE).put(value, key);
  } catch {
    /* full or private mode: next visit downloads again */
  }
}

/** On sign-out: nothing of this person's stays on a shared phone. */
export async function forgetKept(): Promise<void> {
  const d = await handle();
  if (!d) return;
  try {
    d.transaction(STORE, "readwrite").objectStore(STORE).clear();
  } catch {
    /* ignore */
  }
}
