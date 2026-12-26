import type { StorageAdapter } from "./types";
import { IndexedDbStorageAdapter } from "./indexeddb";
import { NativeSqliteStorageAdapter } from "./native";

export function createPrivateStorage<T = Record<string, unknown>>(appId: string): StorageAdapter<T> {
  if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) return new NativeSqliteStorageAdapter<T>(appId);
  return new IndexedDbStorageAdapter<T>(appId);
}
