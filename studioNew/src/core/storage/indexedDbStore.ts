/** Runs one IndexedDB operation with a bounded wait and closes the connection afterwards. */
export async function withIndexedDbStore<T>(
  databaseName: string,
  storeName: string,
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    let database: IDBDatabase | undefined;
    let transaction: IDBTransaction | undefined;
    let settled = false;
    const finish = (error?: unknown, value?: T) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      database?.close();
      if (error) reject(error);
      else resolve(value as T);
    };
    const timeout = setTimeout(() => {
      finish(new Error('IndexedDB storage timed out'));
      try {
        transaction?.abort();
      } catch {
        /* The transaction may already have completed. */
      }
    }, 1500);
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(databaseName, 1);
    } catch (error) {
      finish(error);
      return;
    }
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onerror = () => finish(request.error ?? new Error('IndexedDB storage unavailable'));
    request.onsuccess = () => {
      database = request.result;
      if (settled) {
        database.close();
        return;
      }
      try {
        transaction = database.transaction(storeName, mode);
        const result = operation(transaction.objectStore(storeName));
        transaction.oncomplete = () => finish(undefined, result.result);
        transaction.onabort = transaction.onerror = () =>
          finish(transaction?.error ?? new Error('IndexedDB storage failed'));
      } catch (error) {
        finish(error);
      }
    };
  });
}
