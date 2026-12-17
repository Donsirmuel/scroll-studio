import { normalizeStudioFraming } from './studioFraming';
import {
  DEFAULT_GLOBAL_SCROLL,
  DEFAULT_OUTPUT,
  DEFAULT_READINESS,
  DEFAULT_SCREENSHOT,
  DEFAULT_VIEWPORT,
  buildSequenceFromSections,
} from './sequenceMath';
import {
  CURRENT_PROJECT_SCHEMA_VERSION,
  type CaptureSequenceItem,
  type DetectedSection,
  type PortableCaptureConfig,
  type ScrollProject,
} from '../types/scrollstudio';

/**
 * Normalizes and upgrades legacy or partial ScrollProject records from IndexedDB.
 */
export function migrateProject(raw: Partial<ScrollProject>): ScrollProject {
  const now = new Date().toISOString();
  const sections: DetectedSection[] = Array.isArray(raw.sections)
    ? raw.sections.map((s, idx) => ({
        id: s.id || `sec_${idx + 1}`,
        name: s.name || `Section ${idx + 1}`,
        selector: s.selector || 'div',
        startY: Number.isFinite(s.startY) ? Math.max(0, Math.round(s.startY)) : 0,
        endY: Number.isFinite(s.endY) ? Math.max(0, Math.round(s.endY)) : 0,
        height: Number.isFinite(s.height)
          ? Math.max(0, Math.round(s.height))
          : Math.max(0, Math.round((s.endY || 0) - (s.startY || 0))),
        heading: s.heading ?? null,
        confidence: typeof s.confidence === 'number' ? s.confidence : 0.8,
        inViewport: Boolean(s.inViewport),
        tagName: s.tagName || 'section',
        bgColor: s.bgColor ?? null,
        source: s.source || 'auto',
        included: typeof s.included === 'boolean' ? s.included : true,
        thumbnailDataUrl: s.thumbnailDataUrl ?? null,
        overrides: s.overrides && typeof s.overrides === 'object' ? { ...s.overrides } : {},
        hasCustomOverrides: Boolean(s.hasCustomOverrides),
      }))
    : [];

  const sequence: CaptureSequenceItem[] =
    Array.isArray(raw.sequence) && raw.sequence.length > 0
      ? raw.sequence.map((item, idx) => ({
          id: item.id || `seq_${item.sectionId || idx}`,
          sectionId: item.sectionId || sections[idx]?.id || `sec_${idx + 1}`,
          name: item.name || `Step ${idx + 1}`,
          startY: Number.isFinite(item.startY) ? Math.max(0, Math.round(item.startY)) : 0,
          endY: Number.isFinite(item.endY) ? Math.max(0, Math.round(item.endY)) : 0,
          included: typeof item.included === 'boolean' ? item.included : true,
          overrides:
            item.overrides && typeof item.overrides === 'object' ? { ...item.overrides } : {},
          hasCustomOverrides: Boolean(item.hasCustomOverrides),
        }))
      : buildSequenceFromSections(sections);

  return {
    schemaVersion: CURRENT_PROJECT_SCHEMA_VERSION,
    id: raw.id || `proj_${Date.now().toString(36)}`,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : 'Untitled Capture',
    url: typeof raw.url === 'string' ? raw.url : '',
    createdAt: raw.createdAt || now,
    updatedAt: raw.updatedAt || now,
    viewport: { ...DEFAULT_VIEWPORT, ...(raw.viewport || {}) },
    readiness: { ...DEFAULT_READINESS, ...(raw.readiness || {}) },
    globalScroll: {
      ...DEFAULT_GLOBAL_SCROLL,
      ...(raw.globalScroll || {}),
      heroHoldMs:
        typeof raw.globalScroll?.heroHoldMs === 'number'
          ? Math.max(1000, Math.min(20000, Math.round(raw.globalScroll.heroHoldMs)))
          : DEFAULT_GLOBAL_SCROLL.heroHoldMs,
    },
    sections,
    sequence,
    output: {
      ...DEFAULT_OUTPUT,
      ...(raw.output || {}),
      framing: normalizeStudioFraming(raw.output?.framing),
    },
    screenshot: { ...DEFAULT_SCREENSHOT, ...(raw.screenshot || {}) },
    activePresetId: raw.activePresetId,
    lastVideoMeta: raw.lastVideoMeta ?? null,
  };
}

/**
 * Converts a ScrollProject into a lightweight, deterministic, thumbnail-free
 * configuration payload suitable for Android bridge transfer or JSON export.
 */
export function toPortableCaptureConfig(project: ScrollProject): PortableCaptureConfig {
  const migrated = migrateProject(project);
  return {
    schemaVersion: CURRENT_PROJECT_SCHEMA_VERSION,
    projectId: migrated.id,
    projectName: migrated.name,
    url: migrated.url,
    viewport: structuredClone(migrated.viewport),
    readiness: structuredClone(migrated.readiness),
    sections: migrated.sections.map((s, order) => ({
      id: s.id,
      name: s.name,
      selector: s.selector,
      startY: s.startY,
      endY: s.endY,
      included: s.included,
      source: s.source,
      order,
      overrides: structuredClone(s.overrides || {}),
    })),
    sequence: migrated.sequence.map((item) => ({
      ...item,
      overrides: structuredClone(item.overrides || {}),
    })),
    globalScroll: structuredClone(migrated.globalScroll),
    output: structuredClone(migrated.output),
    screenshot: structuredClone(migrated.screenshot),
    exportedAt: new Date().toISOString(),
  };
}

/**
 * Reconstructs a full ScrollProject from a PortableCaptureConfig payload.
 */
export function fromPortableCaptureConfig(config: PortableCaptureConfig): ScrollProject {
  const now = new Date().toISOString();
  const sections: DetectedSection[] = (config.sections || [])
    .slice()
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((s) => ({
      id: s.id,
      name: s.name,
      selector: s.selector,
      startY: s.startY,
      endY: s.endY,
      height: Math.max(0, s.endY - s.startY),
      heading: null,
      confidence: s.source === 'auto' ? 0.9 : 1,
      inViewport: s.startY === 0,
      tagName: 'section',
      bgColor: null,
      source: s.source,
      included: s.included,
      thumbnailDataUrl: null,
      overrides: { ...(s.overrides || {}) },
      hasCustomOverrides: Boolean(s.overrides && Object.keys(s.overrides).length > 0),
    }));

  return migrateProject({
    schemaVersion: CURRENT_PROJECT_SCHEMA_VERSION,
    id: config.projectId,
    name: config.projectName,
    url: config.url,
    createdAt: now,
    updatedAt: now,
    viewport: config.viewport,
    readiness: config.readiness,
    sections,
    sequence: config.sequence,
    globalScroll: config.globalScroll,
    output: config.output,
    screenshot: config.screenshot,
  });
}
