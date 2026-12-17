import type { Page } from 'playwright-core';
import type { DetectedSection } from '../src/types/scrollstudio';

interface RawDomSection {
  selector: string;
  tagName: string;
  role: string | null;
  idAttr: string | null;
  classAttr: string;
  startY: number;
  endY: number;
  height: number;
  width: number;
  heading: string | null;
  textSample: string;
  bgColor: string | null;
  inViewport: boolean;
  signalScore: number;
}

function inferSectionName(raw: RawDomSection, index: number, total: number): string {
  const tag = raw.tagName.toLowerCase();
  const role = (raw.role || '').toLowerCase();
  const idAndClass = `${raw.idAttr || ''} ${raw.classAttr || ''}`.toLowerCase();
  const heading = (raw.heading || '').trim();
  const sample = (raw.textSample || '').toLowerCase();

  if (tag === 'header' || role === 'banner' || (index === 0 && raw.startY < 100 && raw.height < 180)) {
    return 'Navigation / Header';
  }
  if (tag === 'footer' || role === 'contentinfo' || (index === total - 1 && /copyright|all rights reserved|privacy|terms/.test(sample))) {
    return 'Footer';
  }
  if (/hero|banner|intro|above-the-fold|jumbotron/.test(idAndClass) || (raw.startY < 260 && raw.height >= 340)) {
    return heading ? `Hero — ${truncateTitle(heading, 28)}` : 'Hero';
  }
  if (/pricing|plans|tiers|billing/.test(idAndClass) || (heading && /\b(pricing|plans)\b/i.test(heading))) {
    return 'Pricing';
  }
  if (/testimonial|reviews|customers|quotes|social-proof/.test(idAndClass) || (heading && /\b(testimonial|customers|loved by|reviews)\b/i.test(heading))) {
    return 'Testimonials';
  }
  if (/faq|questions|accordion/.test(idAndClass) || (heading && /\b(faq|frequently asked|questions)\b/i.test(heading))) {
    return 'FAQ';
  }
  if (/contact|get-in-touch|cta|newsletter|waitlist/.test(idAndClass) || (heading && /\b(contact|get in touch|book a demo)\b/i.test(heading))) {
    return 'Contact / CTA';
  }
  if (/portfolio|projects|work|gallery|case-stud|showcase/.test(idAndClass) || (heading && /\b(portfolio|projects|case studies|selected work)\b/i.test(heading))) {
    return 'Portfolio / Projects';
  }
  if (/service|capabilities|solutions/.test(idAndClass) || (heading && /\b(services|capabilities|solutions)\b/i.test(heading))) {
    return 'Services';
  }
  if (/feature|product|workflow|how-it-works|benefits/.test(idAndClass) || (heading && /\b(features|how it works|benefits)\b/i.test(heading))) {
    return 'Features';
  }
  if (/about|story|team|mission/.test(idAndClass) || (heading && /\b(about|our story|team|mission)\b/i.test(heading))) {
    return 'About';
  }

  if (heading) {
    return truncateTitle(heading, 34);
  }
  if (raw.idAttr) {
    return raw.idAttr
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase())
      .slice(0, 32);
  }
  return `Section ${index + 1}`;
}

function truncateTitle(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trim()}…`;
}

export async function detectPageSections(page: Page): Promise<DetectedSection[]> {
  const { rawSections, pageHeight, viewportHeight } = await page.evaluate(() => {
    const vpWidth = window.innerWidth;
    const vpHeight = window.innerHeight;
    let docHeight = Math.max(
      document.documentElement.scrollHeight,
      document.body ? document.body.scrollHeight : 0
    );
    let customScrollTop = window.scrollY;
    if (docHeight <= vpHeight + 16) {
      const overflowCandidates = Array.from(
        document.querySelectorAll('main, #__next, #root, #app, body > div')
      );
      for (const el of overflowCandidates) {
        const st = window.getComputedStyle(el);
        if ((st.overflowY === 'auto' || st.overflowY === 'scroll') && el.scrollHeight > docHeight) {
          docHeight = Math.max(docHeight, el.scrollHeight);
          customScrollTop = Math.max(customScrollTop, el.scrollTop);
        }
      }
    }

    function getUniqueSelector(el: Element): string {
      if (el.id && /^[a-zA-Z][\w-]*$/.test(el.id)) {
        return `#${el.id}`;
      }
      const parts: string[] = [];
      let cur: Element | null = el;
      while (cur && cur.nodeType === 1 && cur.tagName.toLowerCase() !== 'html') {
        const tag = cur.tagName.toLowerCase();
        if (cur.id && /^[a-zA-Z][\w-]*$/.test(cur.id)) {
          parts.unshift(`#${cur.id}`);
          break;
        }
        const parent: Element | null = cur.parentElement;
        if (!parent) {
          parts.unshift(tag);
          break;
        }
        const siblings = Array.from(parent.children).filter(
          (c) => c.tagName === cur!.tagName
        );
        if (siblings.length > 1) {
          const idx = siblings.indexOf(cur) + 1;
          parts.unshift(`${tag}:nth-of-type(${idx})`);
        } else {
          parts.unshift(tag);
        }
        cur = parent;
        if (parts.length >= 5) break;
      }
      return parts.join(' > ');
    }

    function isVisible(el: Element): boolean {
      const style = window.getComputedStyle(el);
      if (
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        parseFloat(style.opacity || '1') === 0
      ) {
        return false;
      }
      const rect = el.getBoundingClientRect();
      return rect.width >= vpWidth * 0.35 && rect.height >= 44;
    }

    function parseBg(bg: string): string | null {
      if (!bg || bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent') return null;
      return bg;
    }

    const candidates = new Map<Element, number>();

    function addCandidate(el: Element, weight: number) {
      if (!isVisible(el)) return;
      const rect = el.getBoundingClientRect();
      if (rect.height > docHeight * 0.92 && el.children.length > 2) return;
      const prev = candidates.get(el) || 0;
      candidates.set(el, Math.max(prev, weight));
    }

    // Signal 1: Semantic landmarks & section tags
    document
      .querySelectorAll(
        'header, nav, main > section, main > article, section, article, footer, [role="banner"], [role="contentinfo"], [role="region"]'
      )
      .forEach((el) => {
        const tag = el.tagName.toLowerCase();
        if (tag === 'nav' && el.closest('header')) return;
        const rect = el.getBoundingClientRect();
        if (rect.height < 48) return;
        const score =
          tag === 'header' || tag === 'footer' || tag === 'section' ? 0.9 : 0.78;
        addCandidate(el, score);
      });

    // Signal 2: Direct structural children of main or root app wrappers
    const rootContainers = [
      document.querySelector('main'),
      document.querySelector('#__next'),
      document.querySelector('#root'),
      document.querySelector('#app'),
      document.body,
    ].filter(Boolean) as Element[];

    for (const root of rootContainers) {
      let container = root;
      // Unwrap single-child full-page wrappers
      let depth = 0;
      while (container && container.children.length === 1 && depth < 4) {
        const onlyChild = container.children[0];
        if (onlyChild.getBoundingClientRect().height > docHeight * 0.65) {
          container = onlyChild;
          depth++;
        } else {
          break;
        }
      }

      Array.from(container.children).forEach((child) => {
        const tag = child.tagName.toLowerCase();
        if (['script', 'style', 'noscript', 'link', 'meta', 'svg', 'dialog'].includes(tag)) return;
        const rect = child.getBoundingClientRect();
        if (rect.height >= 80 && rect.width >= vpWidth * 0.45) {
          const style = window.getComputedStyle(child);
          const hasBg = Boolean(parseBg(style.backgroundColor));
          const hasHeading = Boolean(child.querySelector('h1, h2, h3'));
          const score = 0.65 + (hasBg ? 0.12 : 0) + (hasHeading ? 0.14 : 0);
          addCandidate(child, Math.min(0.95, score));
        }
      });
    }

    // Signal 3: Major heading anchors (h1, h2) whose parent container forms a distinct block
    document.querySelectorAll('h1, h2').forEach((h) => {
      let block: Element | null = h.parentElement;
      for (let i = 0; i < 4 && block; i++) {
        const rect = block.getBoundingClientRect();
        if (
          rect.height >= 160 &&
          rect.height <= docHeight * 0.65 &&
          rect.width >= vpWidth * 0.45
        ) {
          addCandidate(block, 0.72);
          break;
        }
        block = block.parentElement;
      }
    });

    // Collect normalized bounding metrics
    const scrollOffset = customScrollTop;
    const list: RawDomSection[] = [];
    candidates.forEach((signalScore, el) => {
      const rect = el.getBoundingClientRect();
      const startY = Math.max(0, Math.round(rect.top + scrollOffset));
      const height = Math.round(rect.height);
      const endY = Math.min(docHeight, startY + height);
      if (endY - startY < 48) return;

      const headingEl = el.querySelector('h1, h2, h3');
      const heading = headingEl ? headingEl.textContent?.trim() || null : null;
      const textSample = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 180);
      const style = window.getComputedStyle(el);

      list.push({
        selector: getUniqueSelector(el),
        tagName: el.tagName.toLowerCase(),
        role: el.getAttribute('role'),
        idAttr: el.id || null,
        classAttr: typeof el.className === 'string' ? el.className : '',
        startY,
        endY,
        height: endY - startY,
        width: Math.round(rect.width),
        heading,
        textSample,
        bgColor: parseBg(style.backgroundColor),
        inViewport: rect.bottom > 0 && rect.top < vpHeight,
        signalScore,
      });
    });

    // Sort top-to-bottom, then prune heavy overlaps (> 70% containment)
    list.sort((a, b) => a.startY - b.startY || b.signalScore - a.signalScore);

    const pruned: RawDomSection[] = [];
    for (const item of list) {
      const duplicateIdx = pruned.findIndex((existing) => {
        const overlapStart = Math.max(existing.startY, item.startY);
        const overlapEnd = Math.min(existing.endY, item.endY);
        const overlap = Math.max(0, overlapEnd - overlapStart);
        const minHeight = Math.min(existing.height, item.height);
        return minHeight > 0 && overlap / minHeight > 0.7;
      });

      if (duplicateIdx === -1) {
        pruned.push(item);
      } else {
        const existing = pruned[duplicateIdx];
        // Prefer semantic tags or higher signal score with reasonable granularity
        const itemPreferred =
          item.signalScore > existing.signalScore + 0.05 ||
          (['header', 'section', 'footer'].includes(item.tagName) &&
            !['header', 'section', 'footer'].includes(existing.tagName));
        if (itemPreferred) {
          pruned[duplicateIdx] = item;
        }
      }
    }

    // Fallback if page has unusual flat structure
    if (pruned.length === 0 && docHeight > 0) {
      const sliceHeight = Math.max(500, Math.round(vpHeight * 0.9));
      for (let y = 0; y < docHeight; y += sliceHeight) {
        const end = Math.min(docHeight, y + sliceHeight);
        pruned.push({
          selector: 'body',
          tagName: 'div',
          role: null,
          idAttr: null,
          classAttr: '',
          startY: y,
          endY: end,
          height: end - y,
          width: vpWidth,
          heading: null,
          textSample: '',
          bgColor: null,
          inViewport: y < vpHeight,
          signalScore: 0.5,
        });
      }
    }

    return {
      rawSections: pruned,
      pageHeight: docHeight,
      viewportHeight: vpHeight,
    };
  });

  const total = rawSections.length;
  return rawSections.map((raw, idx) => ({
    id: `sec_${idx + 1}_${raw.startY}`,
    name: inferSectionName(raw, idx, total),
    selector: raw.selector,
    startY: raw.startY,
    endY: raw.endY,
    height: raw.height,
    heading: raw.heading,
    confidence: Number(raw.signalScore.toFixed(2)),
    inViewport: raw.startY < viewportHeight && raw.endY > 0,
    tagName: raw.tagName,
    bgColor: raw.bgColor,
    source: 'auto',
    included: true,
    thumbnailDataUrl: null,
    overrides: {},
    hasCustomOverrides: false,
  }));
}

export async function inspectDomElementAtPoint(
  page: Page,
  viewportX: number,
  viewportY: number
): Promise<DetectedSection | null> {
  const result = await page.evaluate(
    ({ x, y }) => {
      const el = document.elementFromPoint(x, y);
      if (!el) return null;

      // Walk up slightly if user clicked an inline span/svg/icon inside a meaningful block
      let target: Element = el;
      let steps = 0;
      while (
        target.parentElement &&
        steps < 4 &&
        target.tagName.toLowerCase() !== 'section' &&
        target.tagName.toLowerCase() !== 'header' &&
        target.tagName.toLowerCase() !== 'footer' &&
        target.getBoundingClientRect().height < 48
      ) {
        target = target.parentElement;
        steps++;
      }

      const rect = target.getBoundingClientRect();
      const scrollY = window.scrollY;
      const startY = Math.max(0, Math.round(rect.top + scrollY));
      const height = Math.max(24, Math.round(rect.height));
      const endY = startY + height;
      const headingEl = target.querySelector('h1, h2, h3, h4');
      const heading = headingEl?.textContent?.trim() || null;

      const parts: string[] = [];
      let cur: Element | null = target;
      while (cur && cur.nodeType === 1 && cur.tagName.toLowerCase() !== 'html') {
        const tag = cur.tagName.toLowerCase();
        if (cur.id && /^[a-zA-Z][\w-]*$/.test(cur.id)) {
          parts.unshift(`#${cur.id}`);
          break;
        }
        const parent: Element | null = cur.parentElement;
        if (!parent) {
          parts.unshift(tag);
          break;
        }
        const siblings = Array.from(parent.children).filter((c) => c.tagName === cur!.tagName);
        parts.unshift(
          siblings.length > 1 ? `${tag}:nth-of-type(${siblings.indexOf(cur) + 1})` : tag
        );
        cur = parent;
        if (parts.length >= 5) break;
      }

      const style = window.getComputedStyle(target);
      const bgColor =
        style.backgroundColor &&
        style.backgroundColor !== 'rgba(0, 0, 0, 0)' &&
        style.backgroundColor !== 'transparent'
          ? style.backgroundColor
          : null;

      return {
        selector: parts.join(' > '),
        tagName: target.tagName.toLowerCase(),
        startY,
        endY,
        height,
        heading,
        bgColor,
        inViewport: rect.bottom > 0 && rect.top < window.innerHeight,
      };
    },
    { x: viewportX, y: viewportY }
  );

  if (!result) return null;

  const fallbackLabel = result.heading
    ? truncateTitle(result.heading, 30)
    : `Custom ${result.tagName.toUpperCase()} (${result.startY}px)`;

  return {
    id: `manual_${Date.now().toString(36)}`,
    name: fallbackLabel,
    selector: result.selector,
    startY: result.startY,
    endY: result.endY,
    height: result.height,
    heading: result.heading,
    confidence: 1,
    inViewport: result.inViewport,
    tagName: result.tagName,
    bgColor: result.bgColor,
    source: 'manual-element',
    included: true,
    thumbnailDataUrl: null,
    overrides: {},
    hasCustomOverrides: false,
  };
}

export async function hoverDomElementAtPoint(
  page: Page,
  viewportX: number,
  viewportY: number,
  scrollY: number
): Promise<{
  x: number;
  y: number;
  width: number;
  height: number;
  tagName: string;
  label: string;
} | null> {
  await page.evaluate(
    (pos) => window.scrollTo({ top: pos, behavior: 'instant' as ScrollBehavior }),
    scrollY
  );
  return page.evaluate(
    ({ x, y }) => {
      const el = document.elementFromPoint(x, y);
      if (!el) return null;
      let target: Element = el;
      let steps = 0;
      while (
        target.parentElement &&
        steps < 4 &&
        target.tagName.toLowerCase() !== 'section' &&
        target.tagName.toLowerCase() !== 'header' &&
        target.tagName.toLowerCase() !== 'footer' &&
        target.getBoundingClientRect().height < 48
      ) {
        target = target.parentElement;
        steps++;
      }
      const rect = target.getBoundingClientRect();
      if (rect.width < 12 || rect.height < 12) return null;
      const headingEl = target.querySelector('h1, h2, h3, h4');
      const headingText = headingEl?.textContent?.trim();
      const tagName = target.tagName.toLowerCase();
      const idPart = target.id ? `#${target.id}` : '';
      return {
        x: Math.round(rect.left),
        y: Math.round(rect.top + window.scrollY),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        tagName,
        label: headingText
          ? `${tagName}${idPart} — ${headingText.slice(0, 28)}`
          : `${tagName}${idPart} (${Math.round(rect.width)}×${Math.round(rect.height)})`,
      };
    },
    { x: viewportX, y: viewportY }
  );
}

