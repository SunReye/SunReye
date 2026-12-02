// The page's layers in IndexedDB (ADR 37, #999): one object store of bytes under string keys.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- IndexedDB's requests and bytes. */
import type { Store } from "./store.ts";

const NAME = "sunreye-results";
const LAYERS = "layers";

/** What `request` answers once it succeeds. */
function answered<Value>(request: IDBRequest<Value>): Promise<Value> {
  return new Promise((resolve, reject) => {
    request.addEventListener("success", () => {
      resolve(request.result);
    });
    request.addEventListener("error", () => {
      reject(request.error ?? new Error("IndexedDB refused"));
    });
  });
}

/** The page's store in IndexedDB; none in a browser without it, or where it will not open. */
export async function indexedStore(): Promise<Store | undefined> {
  if (typeof indexedDB === "undefined") return undefined;

  const opening = indexedDB.open(NAME, 1);

  opening.addEventListener("upgradeneeded", () => {
    opening.result.createObjectStore(LAYERS);
  });

  let database: IDBDatabase;

  try {
    database = await answered(opening);
  } catch {
    return undefined;
  }

  const layers = (mode: IDBTransactionMode) =>
    database.transaction(LAYERS, mode).objectStore(LAYERS);

  return {
    read: async (key) => {
      const value: unknown = await answered(layers("readonly").get(key));

      return value instanceof Uint8Array ? value : undefined;
    },
    write: async (key, bytes) => {
      await answered(layers("readwrite").put(bytes, key));
    },
    // Only this store writes there, each key a string.
    keys: async () => (await answered(layers("readonly").getAllKeys())).map(String),
    remove: async (key) => {
      await answered(layers("readwrite").delete(key));
    },
  };
}
