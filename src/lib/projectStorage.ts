import { migrateProject } from './projectMigration';
import {
  DEFAULT_GLOBAL_SCROLL,
  DEFAULT_OUTPUT,
  DEFAULT_READINESS,
  DEFAULT_SCREENSHOT,
  DEFAULT_STUDIO_SETTINGS,
  DEFAULT_VIEWPORT,
} from './sequenceMath';
import {
  CURRENT_PROJECT_SCHEMA_VERSION,
  type ScrollProject,
  type StudioDefaults,
} from '../types/scrollstudio';

const DB_NAME = 'scrollstudio_db';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const STORE_MEDIA = 'media_assets';
const DEFAULTS_KEY = 'scrollstudio_defaults_v1';
const LAST_PROJECT_KEY = 'scrollstudio_last_project_id';

export interface StoredMediaAsset {
  id: string;
  projectId: string;
  kind: 'video' | 'screenshot';
  filename: string;
  mimeType: string;
  blob: Blob;
  width: number;
  height: number;
  durationSec?: number;
  createdAt: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_MEDIA)) {
        const mediaStore = db.createObjectStore(STORE_MEDIA, { keyPath: 'id' });
        mediaStore.createIndex('projectId', 'projectId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function loadStudioDefaults(): StudioDefaults {
  try {
    const raw = localStorage.getItem(DEFAULTS_KEY);
    if (!raw) return structuredClone(DEFAULT_STUDIO_SETTINGS);
    const parsed = JSON.parse(raw) as Partial<StudioDefaults>;
    return {
      viewport: { ...DEFAULT_VIEWPORT, ...(parsed.viewport || {}) },
      readiness: { ...DEFAULT_READINESS, ...(parsed.readiness || {}) },
      globalScroll: { ...DEFAULT_GLOBAL_SCROLL, ...(parsed.globalScroll || {}) },
      output: { ...DEFAULT_OUTPUT, ...(parsed.output || {}) },
      screenshot: { ...DEFAULT_SCREENSHOT, ...(parsed.screenshot || {}) },
    };
  } catch {
    return structuredClone(DEFAULT_STUDIO_SETTINGS);
  }
}

export function saveStudioDefaults(defaults: StudioDefaults): void {
  try {
    localStorage.setItem(DEFAULTS_KEY, JSON.stringify(defaults));
  } catch {
    // ignore quota issues for tiny defaults
  }
}

export function getLastOpenedProjectId(): string | null {
  try {
    return localStorage.getItem(LAST_PROJECT_KEY);
  } catch {
    return null;
  }
}

export function setLastOpenedProjectId(id: string): void {
  try {
    localStorage.setItem(LAST_PROJECT_KEY, id);
  } catch {
    // ignore
  }
}

export function createNewProject(
  name = 'Untitled Capture',
  url = '',
  defaults?: StudioDefaults
): ScrollProject {
  const base = defaults || loadStudioDefaults();
  const now = new Date().toISOString();
  return {
    schemaVersion: CURRENT_PROJECT_SCHEMA_VERSION,
    id: `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    url,
    createdAt: now,
    updatedAt: now,
    viewport: structuredClone(base.viewport),
    readiness: structuredClone(base.readiness),
    globalScroll: structuredClone(base.globalScroll),
    sections: [],
    sequence: [],
    output: structuredClone(base.output),
    screenshot: structuredClone(base.screenshot),
    lastVideoMeta: null,
  };
}

export async function listProjects(): Promise<ScrollProject[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const store = tx.objectStore(STORE_PROJECTS);
    const req = store.getAll();
    req.onsuccess = () => {
      const items = ((req.result || []) as Partial<ScrollProject>[]).map(migrateProject);
      items.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getProject(id: string): Promise<ScrollProject | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const req = tx.objectStore(STORE_PROJECTS).get(id);
    req.onsuccess = () => {
      const raw = req.result as Partial<ScrollProject> | undefined;
      resolve(raw ? migrateProject(raw) : null);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveProject(project: ScrollProject): Promise<ScrollProject> {
  const updated: ScrollProject = {
    ...migrateProject(project),
    schemaVersion: CURRENT_PROJECT_SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
  };
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).put(updated);
    tx.oncomplete = () => resolve(updated);
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteProject(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_PROJECTS, STORE_MEDIA], 'readwrite');
    tx.objectStore(STORE_PROJECTS).delete(id);
    const mediaIndex = tx.objectStore(STORE_MEDIA).index('projectId');
    const cursorReq = mediaIndex.openCursor(IDBKeyRange.only(id));
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (cursor) {
        cursor.delete();
        cursor.continue();
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function duplicateProject(source: ScrollProject): Promise<ScrollProject> {
  const copy: ScrollProject = {
    ...structuredClone(source),
    id: `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: `${source.name} (Copy)`,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    lastVideoMeta: null,
  };
  return saveProject(copy);
}

export async function saveMediaAsset(asset: StoredMediaAsset): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MEDIA, 'readwrite');
    tx.objectStore(STORE_MEDIA).put(asset);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getMediaAssetsForProject(projectId: string): Promise<StoredMediaAsset[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MEDIA, 'readonly');
    const idx = tx.objectStore(STORE_MEDIA).index('projectId');
    const req = idx.getAll(IDBKeyRange.only(projectId));
    req.onsuccess = () => {
      const list = (req.result || []) as StoredMediaAsset[];
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      resolve(list);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getAllStoredMediaStats(): Promise<{ count: number; totalBytes: number }> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MEDIA, 'readonly');
    const req = tx.objectStore(STORE_MEDIA).getAll();
    req.onsuccess = () => {
      const items = (req.result || []) as StoredMediaAsset[];
      const totalBytes = items.reduce((acc, item) => acc + (item.blob?.size || 0), 0);
      resolve({ count: items.length, totalBytes });
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteMediaAsset(assetId: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MEDIA, 'readwrite');
    tx.objectStore(STORE_MEDIA).delete(assetId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearAllStoredMedia(): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MEDIA, 'readwrite');
    tx.objectStore(STORE_MEDIA).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
