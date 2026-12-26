import { beforeEach, describe, expect, it } from "vitest";
import "fake-indexeddb/auto";
import { IndexedDbStorageAdapter } from "../../src/storage/indexeddb";
import { NativeSqliteStorageAdapter, type NativeStorageBridge } from "../../src/storage/native";
import type { StoredRecord } from "../../src/storage/types";

type Data = { title: string; tags: string[] };
class MemoryNativeBridge implements NativeStorageBridge<Data> {
  rows = new Map<string, StoredRecord<Data>>(); fail = false;
  async list() { return [...this.rows.values()]; }
  async get(_app: string, id: string) { return this.rows.get(id) ?? null; }
  async upsert(_app: string, r: StoredRecord<Data>) { if (this.fail) throw new Error("simulated disk full"); this.rows.set(r.id, structuredClone(r)); }
  async remove(_app: string, id: string) { return this.rows.delete(id); }
  async replace(_app: string, records: StoredRecord<Data>[]) {
    if (this.fail) throw new Error("simulated disk full");
    this.rows = new Map(records.map(r => [r.id, structuredClone(r)]));
  }
}
const bundle = (records: StoredRecord<Data>[]) => ({ schemaVersion: 1, appId: "test-app", exportedAt: "2026-01-01T00:00:00.000Z", records });

describe.each(["indexeddb", "native"] as const)("private storage: %s", backend => {
  let adapter: IndexedDbStorageAdapter<Data> | NativeSqliteStorageAdapter<Data>;
  let bridge: MemoryNativeBridge;
  let dbName: string;
  beforeEach(() => {
    bridge = new MemoryNativeBridge();
    dbName = `test-${crypto.randomUUID()}`;
    adapter = backend === "indexeddb"
      ? new IndexedDbStorageAdapter<Data>("test-app", dbName)
      : new NativeSqliteStorageAdapter<Data>("test-app", bridge);
  });
  it("supports CRUD, subscription, and restart persistence", async () => {
    let changes = 0; const off = adapter.subscribe(() => changes++);
    await adapter.upsert("r1", { title: "First", tags: ["nda"] });
    expect((await adapter.get("r1"))?.data.title).toBe("First");
    expect(changes).toBe(1);
    const restarted = backend === "indexeddb" ? new IndexedDbStorageAdapter<Data>("test-app", dbName) : adapter;
    // Native persistence is represented by a bridge shared across adapter instances.
    const check = backend === "native" ? new NativeSqliteStorageAdapter<Data>("test-app", bridge) : restarted;
    expect((await check.list()).map(r => r.id)).toContain("r1");
    expect(await adapter.remove("r1")).toBe(true); expect(await adapter.get("r1")).toBeNull();
    off();
  });
  it("merges by timestamp, replaces, and rejects malformed bundles atomically", async () => {
    const old = { id: "same", updatedAt: "2025-01-01T00:00:00.000Z", data: { title: "Old", tags: [] } };
    const newer = { id: "same", updatedAt: "2026-01-01T00:00:00.000Z", data: { title: "New", tags: [] } };
    await adapter.importBundle(bundle([old]));
    expect(await adapter.importBundle(bundle([newer]))).toBe(1);
    expect((await adapter.get("same"))?.data.title).toBe("New");
    await adapter.importBundle(bundle([{ ...newer, id: "other" }]), "replace");
    expect((await adapter.list()).map(r => r.id)).toEqual(["other"]);
    await expect(adapter.importBundle({ schemaVersion: 1, appId: "test-app", exportedAt: "bad", records: [] })).rejects.toThrow();
    expect((await adapter.list()).map(r => r.id)).toEqual(["other"]);
  });
  it("preserves the prior record and exposes unsaved state after a failed write", async () => {
    await adapter.upsert("r1", { title: "Saved", tags: [] });
    if (backend === "native") bridge.fail = true;
    else adapter = new IndexedDbStorageAdapter<Data>("test-app", dbName, indexedDB, () => { throw new Error("simulated disk full"); });
    await expect(adapter.upsert("r1", { title: "Unsaved", tags: [] })).rejects.toThrow("simulated disk full");
    expect((await adapter.get("r1"))?.data.title).toBe("Saved");
    expect(adapter.saveState).toMatchObject({ saved: false, message: expect.stringContaining("simulated disk full") });
  });
});

it("upgrades the browser store from schema v1", async () => {
  const name = `migration-${crypto.randomUUID()}`;
  const open = indexedDB.open(name, 1);
  await new Promise<void>((resolve, reject) => {
    open.onupgradeneeded = () => { const s = open.result.createObjectStore("records", { keyPath: "id" }); s.put({ id: "legacy", updatedAt: "2025-01-01T00:00:00.000Z", data: { title: "Migrated", tags: [] } }); };
    open.onsuccess = () => { open.result.close(); resolve(); }; open.onerror = () => reject(open.error);
  });
  const storage = new IndexedDbStorageAdapter<Data>("test-app", name);
  expect((await storage.get("legacy"))?.data.title).toBe("Migrated");
});
