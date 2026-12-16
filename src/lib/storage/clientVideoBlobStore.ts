'use client';

const DB_NAME = 'iportal_client_videos_db';
const DB_VERSION = 1;
const STORE_NAME = 'videos';
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export const IDB_VIDEO_PREFIX = 'idb-video://';

interface StoredVideoRecord {
  id: string;
  blob: Blob;
  mimeType: string;
  projectId?: string;
  title?: string;
  createdAt: number;
}

function openVideoDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB is unavailable'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open video DB'));
  });
}

export function isIndexedDbVideoUrl(url?: string | null): boolean {
  return Boolean(url && url.startsWith(IDB_VIDEO_PREFIX));
}

export function getIndexedDbVideoId(url: string): string {
  return url.slice(IDB_VIDEO_PREFIX.length).split('?')[0].split('#')[0];
}

export async function saveClientVideoBlob(params: {
  blob: Blob;
  projectId?: string;
  title?: string;
}): Promise<{ id: string; url: string; objectUrl: string }> {
  const id = `cvid-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const url = `${IDB_VIDEO_PREFIX}${id}`;
  const objectUrl = URL.createObjectURL(params.blob);

  try {
    const db = await openVideoDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const record: StoredVideoRecord = {
        id,
        blob: params.blob,
        mimeType: params.blob.type || 'video/mp4',
        projectId: params.projectId,
        title: params.title,
        createdAt: Date.now(),
      };
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to write video blob'));
    });
    db.close();
    // Prune expired records asynchronously
    pruneExpiredClientVideos().catch(() => {});
  } catch (err) {
    console.warn('[ClientVideoBlobStore] Save fallback (memory only):', err);
  }

  return { id, url, objectUrl };
}

export async function loadClientVideoBlob(urlOrId: string): Promise<Blob | null> {
  try {
    const id = isIndexedDbVideoUrl(urlOrId) ? getIndexedDbVideoId(urlOrId) : urlOrId;
    const db = await openVideoDb();
    const record = await new Promise<StoredVideoRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result as StoredVideoRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return record?.blob || null;
  } catch {
    return null;
  }
}

export async function deleteClientVideoBlob(urlOrId: string): Promise<void> {
  try {
    const id = isIndexedDbVideoUrl(urlOrId) ? getIndexedDbVideoId(urlOrId) : urlOrId;
    const db = await openVideoDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // ignore
  }
}

async function pruneExpiredClientVideos(): Promise<void> {
  const db = await openVideoDb();
  const cutoff = Date.now() - THIRTY_DAYS_MS;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return;
      const val = cursor.value as StoredVideoRecord;
      if (val && typeof val.createdAt === 'number' && val.createdAt < cutoff) {
        cursor.delete();
      }
      cursor.continue();
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
  db.close();
}
