export interface StoredRecord<T = Record<string, unknown>> {
  id: string;
  updatedAt: string;
  data: T;
}

export interface PortableBundle<T = Record<string, unknown>> {
  schemaVersion: number;
  appId: string;
  exportedAt: string;
  records: StoredRecord<T>[];
}

export type ChangeListener<T> = (records: StoredRecord<T>[]) => void;
export type SaveState = { saved: boolean; message?: string };

export interface StorageAdapter<T = Record<string, unknown>> {
  readonly tier: 1;
  readonly saveState: SaveState;
  list(): Promise<StoredRecord<T>[]>;
  get(id: string): Promise<StoredRecord<T> | null>;
  upsert(id: string, data: T): Promise<StoredRecord<T>>;
  remove(id: string): Promise<boolean>;
  subscribe(listener: ChangeListener<T>): () => void;
  subscribeSaveState(listener: (state: SaveState) => void): () => void;
  exportBundle(): Promise<PortableBundle<T>>;
  importBundle(bundle: unknown, mode?: "merge" | "replace"): Promise<number>;
}

export function validateBundle<T>(value: unknown, appId: string): PortableBundle<T> {
  if (!value || typeof value !== "object") throw new Error("Invalid portable bundle");
  const b = value as Partial<PortableBundle<T>>;
  if (b.schemaVersion !== 1 || b.appId !== appId || !Array.isArray(b.records) ||
      typeof b.exportedAt !== "string" || !Number.isFinite(Date.parse(b.exportedAt))) {
    throw new Error("Invalid portable bundle");
  }
  const seen = new Set<string>();
  for (const r of b.records) {
    if (!r || typeof r !== "object" || typeof r.id !== "string" || !r.id.trim() ||
        typeof r.updatedAt !== "string" || !Number.isFinite(Date.parse(r.updatedAt)) ||
        !Object.hasOwn(r, "data") || seen.has(r.id)) throw new Error("Invalid portable bundle record");
    seen.add(r.id);
    try { JSON.stringify(r.data); } catch { throw new Error("Invalid portable bundle record data"); }
  }
  return b as PortableBundle<T>;
}
