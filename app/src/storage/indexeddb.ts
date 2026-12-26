import type { ChangeListener, PortableBundle, SaveState, StorageAdapter, StoredRecord } from "./types";
import { validateBundle } from "./types";

const DB_VERSION = 2;
const STORE = "private-records-v2";
type Row<T> = StoredRecord<T> & { appId: string };

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
  });
}

export class IndexedDbStorageAdapter<T = Record<string, unknown>> implements StorageAdapter<T> {
  readonly tier = 1 as const;
  private readonly listeners = new Set<ChangeListener<T>>();
  private readonly stateListeners = new Set<(state: SaveState) => void>();
  private state: SaveState = { saved: true };
  private dbPromise: Promise<IDBDatabase>;
  get saveState(): SaveState { return this.state; }

  constructor(private readonly appId: string, dbName = `agreement-review:${appId}`, factory: IDBFactory = indexedDB, private readonly beforeWrite?: () => void) {
    this.dbPromise = new Promise((resolve, reject) => {
      const req = factory.open(dbName, DB_VERSION);
      req.onupgradeneeded = event => {
        const db = req.result;
        const tx = req.transaction!;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: ["appId", "id"] });
        if ((event as IDBVersionChangeEvent).oldVersion === 1 && db.objectStoreNames.contains("records")) {
          const legacy = tx.objectStore("records"); const target = tx.objectStore(STORE);
          const cursor = legacy.openCursor();
          cursor.onsuccess = () => {
            const c = cursor.result;
            if (!c) { db.deleteObjectStore("records"); return; }
            const value = c.value as Partial<StoredRecord<T>>;
            if (typeof value.id === "string" && typeof value.updatedAt === "string" && Object.hasOwn(value, "data")) {
              target.put({ id: value.id, updatedAt: value.updatedAt, data: value.data as T, appId: this.appId } satisfies Row<T>);
            }
            c.continue();
          };
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error("Could not open private storage"));
      req.onblocked = () => reject(new Error("Storage upgrade is blocked by another app window"));
    });
  }

  private setState(state: SaveState): void {
    this.state = state;
    for (const fn of this.stateListeners) fn({ ...state });
  }
  private async rows(): Promise<StoredRecord<T>[]> {
    const db = await this.dbPromise;
    const all = await request(db.transaction(STORE, "readonly").objectStore(STORE).getAll() as IDBRequest<Row<T>[]>);
    return all.filter(r => r.appId === this.appId).map(({ appId: _appId, ...r }) => r).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  private async commit(records: StoredRecord<T>[], replace: boolean): Promise<void> {
    this.beforeWrite?.();
    const db = await this.dbPromise;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      if (replace) {
        const cursor = store.openCursor();
        cursor.onsuccess = () => {
          const c = cursor.result;
          if (!c) {
            for (const record of records) store.put({ ...record, appId: this.appId } satisfies Row<T>);
            return;
          }
          if ((c.value as Row<T>).appId === this.appId) c.delete();
          c.continue();
        };
      } else {
        for (const record of records) store.put({ ...record, appId: this.appId } satisfies Row<T>);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Private storage write failed"));
      tx.onabort = () => reject(tx.error ?? new Error("Private storage write failed"));
    });
  }
  private notify(rows: StoredRecord<T>[]): void { for (const fn of this.listeners) fn(rows.map(r => structuredClone(r))); }
  async list(): Promise<StoredRecord<T>[]> { return this.rows(); }
  async get(id: string): Promise<StoredRecord<T> | null> { return (await this.rows()).find(r => r.id === id) ?? null; }
  async upsert(id: string, data: T): Promise<StoredRecord<T>> {
    const next = { id, updatedAt: new Date().toISOString(), data: structuredClone(data) };
    const rows = await this.rows(); const updated = [next, ...rows.filter(r => r.id !== id)];
    try { await this.commit(updated, true); this.setState({ saved: true }); this.notify(await this.rows()); return next; }
    catch (e) { this.setState({ saved: false, message: errorMessage(e) }); throw e; }
  }
  async remove(id: string): Promise<boolean> {
    const rows = await this.rows(); if (!rows.some(r => r.id === id)) return false;
    const next = rows.filter(r => r.id !== id);
    try { await this.commit(next, true); this.setState({ saved: true }); this.notify(next); return true; }
    catch (e) { this.setState({ saved: false, message: errorMessage(e) }); throw e; }
  }
  subscribe(listener: ChangeListener<T>): () => void { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  subscribeSaveState(listener: (state: SaveState) => void): () => void { this.stateListeners.add(listener); return () => this.stateListeners.delete(listener); }
  async exportBundle(): Promise<PortableBundle<T>> { return { schemaVersion: 1, appId: this.appId, exportedAt: new Date().toISOString(), records: await this.rows() }; }
  async importBundle(input: unknown, mode: "merge" | "replace" = "merge"): Promise<number> {
    const bundle = validateBundle<T>(input, this.appId); const existing = mode === "replace" ? [] : await this.rows();
    const map = new Map(existing.map(r => [r.id, r])); let count = 0;
    for (const r of bundle.records) { const prev = map.get(r.id); if (!prev || r.updatedAt >= prev.updatedAt) { map.set(r.id, structuredClone(r)); count++; } }
    const result = [...map.values()];
    try { await this.commit(result, true); this.setState({ saved: true }); this.notify(result); return count; }
    catch (e) { this.setState({ saved: false, message: errorMessage(e) }); throw e; }
  }
}
function errorMessage(e: unknown): string { return e instanceof Error ? e.message : "Could not save private data"; }
