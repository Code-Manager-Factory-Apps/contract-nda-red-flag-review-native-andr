import type { ReviewTransfer, SelectedReview } from '../peers/types';

export interface PeerReviewRecord {
  id: string;
  updatedAt: string;
  data: SelectedReview & { receivedAt: string; senderFingerprint: string };
}

/** Separate Tier 2 collection; accepted peer copies remain available offline after disconnect. */
export interface PeerReviewStorage {
  readonly tier: 2;
  list(): Promise<PeerReviewRecord[]>;
  get(reviewId: string): Promise<PeerReviewRecord | null>;
  accept(transfer: ReviewTransfer, senderFingerprint: string): Promise<PeerReviewRecord>;
  remove(reviewId: string): Promise<boolean>;
}

const DB_NAME = 'contract-review-peer-v1';
const STORE = 'accepted-reviews';
const FALLBACK_KEY = 'contract-review-peer-reviews-v1';

export function createPeerReviewStorage(): PeerReviewStorage {
  return {
    tier: 2,
    async list() {
      const records = await readAll();
      return records.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    async get(reviewId) { return (await readAll()).find((record) => record.id === reviewId) ?? null; },
    async accept(transfer, senderFingerprint) {
      if (!transfer || transfer.kind !== 'selected-review' || transfer.version !== 1 || typeof senderFingerprint !== 'string' || !/^[a-f0-9]{64}$/i.test(senderFingerprint)) throw new Error('Invalid peer review receipt.');
      const record: PeerReviewRecord = {
        id: transfer.review.reviewId,
        updatedAt: new Date().toISOString(),
        data: { ...transfer.review, receivedAt: new Date().toISOString(), senderFingerprint },
      };
      await writeRecord(record);
      return record;
    },
    async remove(reviewId) {
      const records = await readAll();
      const next = records.filter((record) => record.id !== reviewId);
      if (next.length === records.length) return false;
      await replaceAll(next);
      return true;
    },
  };
}

function hasIndexedDb(): boolean { return typeof indexedDB !== 'undefined'; }
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open peer storage.'));
  });
}
async function readAll(): Promise<PeerReviewRecord[]> {
  if (!hasIndexedDb()) return readFallback();
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
    request.onsuccess = () => { resolve(request.result as PeerReviewRecord[]); db.close(); };
    request.onerror = () => { reject(request.error); db.close(); };
  });
}
async function writeRecord(record: PeerReviewRecord): Promise<void> {
  if (!hasIndexedDb()) { const all = readFallback().filter((item) => item.id !== record.id); all.push(record); writeFallback(all); return; }
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const request = db.transaction(STORE, 'readwrite').objectStore(STORE).put(record);
    request.onsuccess = () => resolve(); request.onerror = () => reject(request.error);
  });
  db.close();
}
async function replaceAll(records: PeerReviewRecord[]): Promise<void> {
  if (!hasIndexedDb()) { writeFallback(records); return; }
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE, 'readwrite');
    const store = transaction.objectStore(STORE); store.clear();
    for (const record of records) store.put(record);
    transaction.oncomplete = () => resolve(); transaction.onerror = () => reject(transaction.error);
  });
  db.close();
}
function readFallback(): PeerReviewRecord[] {
  if (typeof localStorage === 'undefined') return [];
  try { const value: unknown = JSON.parse(localStorage.getItem(FALLBACK_KEY) ?? '[]'); return Array.isArray(value) ? value as PeerReviewRecord[] : []; }
  catch { return []; }
}
function writeFallback(records: PeerReviewRecord[]): void {
  if (typeof localStorage === 'undefined') throw new Error('Local peer storage is unavailable.');
  localStorage.setItem(FALLBACK_KEY, JSON.stringify(records));
}
