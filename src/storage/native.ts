import { invoke } from "@tauri-apps/api/core";
import type { ChangeListener, PortableBundle, SaveState, StorageAdapter, StoredRecord } from "./types";
import { validateBundle } from "./types";

export interface NativeStorageBridge<T> {
  list(appId: string): Promise<StoredRecord<T>[]>;
  get(appId: string, id: string): Promise<StoredRecord<T> | null>;
  upsert(appId: string, record: StoredRecord<T>): Promise<void>;
  remove(appId: string, id: string): Promise<boolean>;
  replace(appId: string, records: StoredRecord<T>[]): Promise<void>;
}

/** Native calls are made only when Tauri has installed its runtime marker. */
export class NativeSqliteStorageAdapter<T = Record<string, unknown>> implements StorageAdapter<T> {
  readonly tier = 1 as const;
  private readonly listeners = new Set<ChangeListener<T>>();
  private readonly stateListeners = new Set<(state: SaveState) => void>();
  private state: SaveState = { saved: true };
  get saveState(): SaveState { return this.state; }
  constructor(private readonly appId: string, private readonly bridge: NativeStorageBridge<T> = tauriBridge<T>()) {}
  private setState(s: SaveState): void { this.state = s; for (const fn of this.stateListeners) fn({ ...s }); }
  private async changed(): Promise<void> { const records = await this.list(); for (const fn of this.listeners) fn(records); }
  async list(): Promise<StoredRecord<T>[]> { return (await this.bridge.list(this.appId)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)); }
  async get(id: string): Promise<StoredRecord<T> | null> { return this.bridge.get(this.appId, id); }
  async upsert(id: string, data: T): Promise<StoredRecord<T>> {
    const r = { id, updatedAt: new Date().toISOString(), data: structuredClone(data) };
    try { await this.bridge.upsert(this.appId, r); this.setState({ saved: true }); await this.changed(); return r; }
    catch (e) { this.setState({ saved: false, message: message(e) }); throw e; }
  }
  async remove(id: string): Promise<boolean> {
    try { const removed = await this.bridge.remove(this.appId, id); if (removed) { this.setState({ saved: true }); await this.changed(); } return removed; }
    catch (e) { this.setState({ saved: false, message: message(e) }); throw e; }
  }
  subscribe(fn: ChangeListener<T>): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  subscribeSaveState(fn: (state: SaveState) => void): () => void { this.stateListeners.add(fn); return () => this.stateListeners.delete(fn); }
  async exportBundle(): Promise<PortableBundle<T>> { return { schemaVersion: 1, appId: this.appId, exportedAt: new Date().toISOString(), records: await this.list() }; }
  async importBundle(input: unknown, mode: "merge" | "replace" = "merge"): Promise<number> {
    const bundle = validateBundle<T>(input, this.appId);
    const current = mode === "replace" ? [] : await this.list(); const merged = new Map(current.map(r => [r.id, r])); let count = 0;
    for (const r of bundle.records) { const prev = merged.get(r.id); if (!prev || r.updatedAt >= prev.updatedAt) { merged.set(r.id, structuredClone(r)); count++; } }
    try {
      await this.bridge.replace(this.appId, [...merged.values()]);
      this.setState({ saved: true }); await this.changed(); return count;
    } catch (e) { this.setState({ saved: false, message: message(e) }); throw e; }
  }
}

function tauriBridge<T>(): NativeStorageBridge<T> {
  const call = async <R>(command: string, args: Record<string, unknown>): Promise<R> => {
    if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) throw new Error("Native private storage is unavailable");
    return invoke<R>(command, args);
  };
  return {
    list: appId => call("storage_list", { appId }),
    get: (appId, id) => call("storage_get", { appId, id }),
    upsert: (appId, record) => call("storage_upsert", { appId, record }),
    remove: (appId, id) => call("storage_remove", { appId, id }),
    replace: (appId, records) => call("storage_replace", { appId, records }),
  };
}
function message(e: unknown): string { return e instanceof Error ? e.message : "Could not save private data"; }
