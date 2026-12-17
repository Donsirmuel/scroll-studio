import type {
  CaptureSequenceItem,
  DetectedSection,
  GeneratedScreenshotOutput,
  GlobalScrollConfig,
  LoadedPageMetadata,
  OutputConfig,
  ReadinessConfig,
  RecordingJobProgress,
  ScreenshotConfig,
  ViewportConfig,
} from '../types/scrollstudio';

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function apiLoadWebsite(
  params: {
    url: string;
    viewport: ViewportConfig;
    readiness: ReadinessConfig;
    previousSessionId?: string;
  },
  signal?: AbortSignal
): Promise<{ metadata: LoadedPageMetadata; sections: DetectedSection[] }> {
  const res = await fetch('/api/sessions/load', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
    signal,
  });
  return parseJsonOrThrow(res);
}

export async function apiReloadWebsite(
  sessionId: string,
  readiness?: ReadinessConfig
): Promise<{ metadata: LoadedPageMetadata; sections: DetectedSection[] }> {
  const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/reload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ readiness }),
  });
  return parseJsonOrThrow(res);
}

export async function apiRewindSession(
  sessionId: string,
  fresh = false
): Promise<{ reloaded: boolean; scrollY: number }> {
  const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/rewind`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fresh }),
  });
  return parseJsonOrThrow(res);
}

export async function apiUpdateViewport(
  sessionId: string,
  viewport: ViewportConfig
): Promise<{ metadata: LoadedPageMetadata; sections: DetectedSection[] }> {
  const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/viewport`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ viewport }),
  });
  return parseJsonOrThrow(res);
}

export async function apiRefreshSections(
  sessionId: string
): Promise<{ sections: DetectedSection[] }> {
  const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/sections/refresh`, {
    method: 'POST',
  });
  return parseJsonOrThrow(res);
}

export async function apiPickElement(
  sessionId: string,
  x: number,
  y: number,
  scrollY: number
): Promise<{ section: DetectedSection }> {
  const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/pick-element`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ x, y, scrollY }),
  });
  return parseJsonOrThrow(res);
}

export interface HoveredElementRect {
  x: number;
  y: number;
  width: number;
  height: number;
  tagName: string;
  label: string;
}

export async function apiHoverElement(
  sessionId: string,
  x: number,
  y: number,
  scrollY: number
): Promise<HoveredElementRect | null> {
  const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/hover-element`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ x, y, scrollY }),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { rect?: HoveredElementRect | null };
  return data.rect || null;
}

export async function apiCaptureScreenshot(params: {
  sessionId: string;
  mode: 'viewport' | 'full-page' | 'section' | 'custom';
  config: ScreenshotConfig;
  scrollY?: number;
  section?: { startY: number; endY: number; name: string };
  customRegion?: { x: number; y: number; width: number; height: number };
}): Promise<GeneratedScreenshotOutput> {
  const res = await fetch(`/api/sessions/${encodeURIComponent(params.sessionId)}/screenshot`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return parseJsonOrThrow(res);
}

export async function apiStartRecordingJob(params: {
  url: string;
  viewport: ViewportConfig;
  readiness: ReadinessConfig;
  globalScroll: GlobalScrollConfig;
  sequence: CaptureSequenceItem[];
  output: OutputConfig;
}): Promise<RecordingJobProgress> {
  const res = await fetch('/api/jobs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return parseJsonOrThrow(res);
}

export async function apiControlJob(
  jobId: string,
  action: 'pause' | 'resume' | 'stop' | 'cancel'
): Promise<RecordingJobProgress> {
  const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/control`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action }),
  });
  return parseJsonOrThrow(res);
}

export function subscribeToJobProgress(
  jobId: string,
  onUpdate: (state: RecordingJobProgress) => void,
  onError?: (err: string) => void
): () => void {
  const es = new EventSource(`/api/jobs/${encodeURIComponent(jobId)}/events`);
  es.onmessage = (event) => {
    try {
      const parsed = JSON.parse(event.data) as RecordingJobProgress;
      onUpdate(parsed);
      if (
        parsed.status === 'completed' ||
        parsed.status === 'failed' ||
        parsed.status === 'cancelled'
      ) {
        es.close();
      }
    } catch {
      // ignore parse hiccup
    }
  };
  es.onerror = () => {
    if (onError) onError('Lost live progress connection.');
  };
  return () => {
    es.close();
  };
}

export async function apiCleanupServerOutputs(): Promise<{ removed: number }> {
  const res = await fetch('/api/outputs/cleanup', { method: 'POST' });
  return parseJsonOrThrow(res);
}
