import fs from 'node:fs';
import path from 'node:path';
import type { Browser } from 'playwright-core';
import {
  STUDIO_BACKDROPS,
  computeFramingLayout,
  isWorkstationFrame,
  normalizeStudioFraming,
  type ComputedFramingLayout,
} from '../src/lib/studioFraming';
import type { StudioBackdropId, StudioFramingConfig } from '../src/types/scrollstudio';

interface GradientStop {
  offset: string;
  color: string;
}

const DESK_BACKDROP_FILES: Partial<Record<StudioBackdropId, string>> = {
  'desk-warm-oak': 'dev_desk_warm_oak_1797420963013.jpg',
  'desk-dark-studio': 'dev_desk_dark_studio_1797420964292.jpg',
  'desk-slate-daylight': 'dev_desk_slate_daylight_1797420965261.jpg',
};

const deskImageDataUriCache = new Map<StudioBackdropId, string>();

function loadDeskBackdropDataUri(backdropId: StudioBackdropId): string | null {
  const filename = DESK_BACKDROP_FILES[backdropId];
  if (!filename) return null;

  const cached = deskImageDataUriCache.get(backdropId);
  if (cached) return cached;

  const candidatePath = path.resolve(process.cwd(), 'src/assets/images', filename);
  try {
    if (!fs.existsSync(candidatePath)) return null;
    const raw = fs.readFileSync(candidatePath);
    const dataUri = `data:image/jpeg;base64,${raw.toString('base64')}`;
    deskImageDataUriCache.set(backdropId, dataUri);
    return dataUri;
  } catch {
    return null;
  }
}

const BACKDROP_STOPS: Record<StudioBackdropId, GradientStop[]> = {
  'desk-dark-studio': [
    { offset: '0%', color: '#161513' },
    { offset: '62%', color: '#26231E' },
    { offset: '64%', color: '#3D281A' },
    { offset: '100%', color: '#1A1614' },
  ],
  'desk-warm-oak': [
    { offset: '0%', color: '#C7B29B' },
    { offset: '68%', color: '#D9C8B4' },
    { offset: '70%', color: '#9A6B3E' },
    { offset: '100%', color: '#7C5129' },
  ],
  'desk-slate-daylight': [
    { offset: '0%', color: '#EBE7DF' },
    { offset: '70%', color: '#DFD9CE' },
    { offset: '72%', color: '#D4CCC0' },
    { offset: '100%', color: '#505357' },
  ],
  'cobalt-slate': [
    { offset: '0%', color: '#1E293B' },
    { offset: '55%', color: '#0F172A' },
    { offset: '100%', color: '#1D4ED8' },
  ],
  'midnight-obsidian': [
    { offset: '0%', color: '#0B0D10' },
    { offset: '60%', color: '#181B22' },
    { offset: '100%', color: '#272B36' },
  ],
  'warm-paper': [
    { offset: '0%', color: '#F5F2EB' },
    { offset: '100%', color: '#E7E0D3' },
  ],
  'sky-mist': [
    { offset: '0%', color: '#DBEAFE' },
    { offset: '50%', color: '#EFF6FF' },
    { offset: '100%', color: '#C7D2FE' },
  ],
  'sunset-amber': [
    { offset: '0%', color: '#FB7185' },
    { offset: '100%', color: '#F59E0B' },
  ],
  'emerald-sage': [
    { offset: '0%', color: '#064E3B' },
    { offset: '55%', color: '#0F766E' },
    { offset: '100%', color: '#115E59' },
  ],
  'pure-white': [
    { offset: '0%', color: '#FFFFFF' },
    { offset: '100%', color: '#F4F5F7' },
  ],
  'pure-black': [
    { offset: '0%', color: '#090A0B' },
    { offset: '100%', color: '#111317' },
  ],
};

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function bottomRoundedRectPath(
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): string {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  if (radius <= 0) {
    return `M ${x} ${y} H ${x + w} V ${y + h} H ${x} Z`;
  }
  return [
    `M ${x} ${y}`,
    `H ${x + w}`,
    `V ${y + h - radius}`,
    `A ${radius} ${radius} 0 0 1 ${x + w - radius} ${y + h}`,
    `H ${x + radius}`,
    `A ${radius} ${radius} 0 0 1 ${x} ${y + h - radius}`,
    'Z',
  ].join(' ');
}

function formatDisplayHost(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const cleanHost = parsed.hostname.replace(/^www\./, '');
    const cleanPath = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '';
    const combined = `${cleanHost}${cleanPath}`;
    return combined.length > 42 ? `${combined.slice(0, 41)}…` : combined;
  } catch {
    return rawUrl.slice(0, 42);
  }
}

export async function generateStudioFramePlatePng(params: {
  browser: Browser;
  outPath: string;
  canvasWidth: number;
  canvasHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  framing?: Partial<StudioFramingConfig>;
  displayUrl: string;
}): Promise<ComputedFramingLayout> {
  const framing = normalizeStudioFraming(params.framing);
  const layout = computeFramingLayout(
    params.canvasWidth,
    params.canvasHeight,
    params.viewportWidth,
    params.viewportHeight,
    framing
  );

  if (!layout.enabled) {
    return layout;
  }

  const backdropMeta =
    STUDIO_BACKDROPS.find((b) => b.id === framing.backdrop) ?? STUDIO_BACKDROPS[0];
  const stops = BACKDROP_STOPS[backdropMeta.id] ?? BACKDROP_STOPS['cobalt-slate'];
  const deskDataUri = loadDeskBackdropDataUri(backdropMeta.id);

  const rad = (backdropMeta.angleDeg * Math.PI) / 180;
  const x1 = (50 - Math.sin(rad) * 50).toFixed(2);
  const y1 = (50 + Math.cos(rad) * 50).toFixed(2);
  const x2 = (50 + Math.sin(rad) * 50).toFixed(2);
  const y2 = (50 - Math.cos(rad) * 50).toFixed(2);

  const isBrowser =
    framing.deviceFrame === 'browser-light' || framing.deviceFrame === 'browser-dark';
  const isBrowserDark = framing.deviceFrame === 'browser-dark';
  const isPhone =
    framing.deviceFrame === 'phone-dark' || framing.deviceFrame === 'phone-light';
  const isPhoneDark = framing.deviceFrame === 'phone-dark';
  const isWorkstation = isWorkstationFrame(framing.deviceFrame);

  const screenCutoutMarkup = isBrowser
    ? `<path d="${bottomRoundedRectPath(
        layout.screenX,
        layout.screenY,
        layout.screenWidth,
        layout.screenHeight,
        layout.innerRadius
      )}" fill="black" />`
    : `<rect x="${layout.screenX}" y="${layout.screenY}" width="${layout.screenWidth}" height="${layout.screenHeight}" rx="${layout.innerRadius}" ry="${layout.innerRadius}" fill="black" />`;

  const shadowFilterMarkup =
    framing.shadowIntensity === 'none'
      ? ''
      : framing.shadowIntensity === 'soft'
        ? `<filter id="card-shadow" x="-30%" y="-30%" width="160%" height="160%">
            <feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="#090B0E" flood-opacity="0.24" />
            <feDropShadow dx="0" dy="4" stdDeviation="6" flood-color="#090B0E" flood-opacity="0.14" />
          </filter>`
        : `<filter id="card-shadow" x="-35%" y="-35%" width="170%" height="170%">
            <feDropShadow dx="0" dy="26" stdDeviation="28" flood-color="#06080B" flood-opacity="0.42" />
            <feDropShadow dx="0" dy="8" stdDeviation="10" flood-color="#06080B" flood-opacity="0.24" />
          </filter>`;

  const shadowShapeMarkup =
    framing.shadowIntensity === 'none' || isWorkstation
      ? ''
      : `<rect x="${layout.cardX}" y="${layout.cardY}" width="${layout.cardWidth}" height="${layout.cardHeight}" rx="${layout.outerRadius}" ry="${layout.outerRadius}" fill="#000000" filter="url(#card-shadow)" />`;

  let extraDefsMarkup = '';
  let frameChromeMarkup = '';
  let topOverlayMarkup = '';

  if (isWorkstation) {
    const extH = layout.hardwareExtensionHeight;
    const baseBottomY = layout.cardY + layout.cardHeight + extH;
    const centerX = layout.cardX + layout.cardWidth / 2;
    const contactShadowOpacity =
      framing.shadowIntensity === 'none'
        ? 0
        : framing.shadowIntensity === 'soft'
          ? 0.28
          : 0.44;

    extraDefsMarkup = `
      <filter id="desk-contact-blur" x="-25%" y="-80%" width="150%" height="260%">
        <feGaussianBlur stdDeviation="10" />
      </filter>
      <linearGradient id="alu-silver" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#BDC3CC" />
        <stop offset="22%" stop-color="#ECEFF4" />
        <stop offset="50%" stop-color="#F7F8FA" />
        <stop offset="82%" stop-color="#CFD5DE" />
        <stop offset="100%" stop-color="#AEB5C0" />
      </linearGradient>
      <linearGradient id="alu-silver-vert" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#EDEFF3" />
        <stop offset="55%" stop-color="#D4D9E2" />
        <stop offset="100%" stop-color="#9CA3AF" />
      </linearGradient>
      <linearGradient id="alu-dark-vert" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#2E323C" />
        <stop offset="45%" stop-color="#1E2128" />
        <stop offset="100%" stop-color="#111318" />
      </linearGradient>
      <linearGradient id="alu-dark-horiz" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#1B1E24" />
        <stop offset="30%" stop-color="#313641" />
        <stop offset="50%" stop-color="#3C4250" />
        <stop offset="72%" stop-color="#292D36" />
        <stop offset="100%" stop-color="#17191E" />
      </linearGradient>
    `;

    if (framing.deviceFrame === 'workstation-laptop' || framing.deviceFrame === 'workstation-minimal') {
      const isSilver = framing.deviceFrame === 'workstation-minimal';
      const lidOuterFill = isSilver ? 'url(#alu-silver)' : '#1C1F26';
      const lidStroke = isSilver ? '#FFFFFF' : '#3E4452';
      const innerBezelFill = '#0F1115';
      const deckGrad = isSilver ? 'url(#alu-silver-vert)' : 'url(#alu-dark-vert)';
      const deckFrontEdge = isSilver ? '#8B929E' : '#0B0C10';
      const hingeFill = isSilver ? '#242730' : '#0D0E12';

      const flareX = Math.max(14, Math.round(layout.cardWidth * 0.044));
      const hingeW = Math.round(layout.cardWidth * 0.72);
      const hingeX = Math.round(centerX - hingeW / 2);
      const hingeH = Math.max(5, Math.round(extH * 0.14));
      const deckTopY = layout.cardY + layout.cardHeight - 2;
      const deckFrontLipH = Math.max(6, Math.round(extH * 0.18));
      const deckLipY = baseBottomY - deckFrontLipH;
      const scoopW = Math.round(layout.cardWidth * 0.14);
      const scoopH = Math.max(3, Math.round(deckFrontLipH * 0.45));
      const keyboardWellInset = Math.round(layout.cardWidth * 0.08);
      const camY = layout.cardY + Math.round((layout.bezelPad + layout.headerHeight) / 2);
      const camR = Math.max(2.5, Math.round(layout.bezelPad * 0.24));

      const shadowMarkup =
        contactShadowOpacity > 0
          ? `<ellipse cx="${centerX}" cy="${baseBottomY + 4}" rx="${Math.round((layout.cardWidth + flareX * 2) * 0.54)}" ry="${Math.max(10, Math.round(extH * 0.2))}" fill="#050608" fill-opacity="${contactShadowOpacity}" filter="url(#desk-contact-blur)" />`
          : '';

      const bezelInset = Math.max(3, Math.round(layout.bezelPad * 0.24));

      frameChromeMarkup = `
        ${shadowMarkup}
        <!-- Screen Lid Outer Shell -->
        <rect x="${layout.cardX}" y="${layout.cardY}" width="${layout.cardWidth}" height="${layout.cardHeight}" rx="${layout.outerRadius}" ry="${layout.outerRadius}" fill="${lidOuterFill}" stroke="${lidStroke}" stroke-width="1.5" ${
          framing.shadowIntensity !== 'none' ? 'filter="url(#card-shadow)"' : ''
        } />
        <!-- Inner Black Glass Display Gasket -->
        <rect x="${layout.cardX + bezelInset}" y="${layout.cardY + bezelInset}" width="${layout.cardWidth - bezelInset * 2}" height="${layout.cardHeight - bezelInset * 2}" rx="${Math.max(4, layout.outerRadius - bezelInset)}" ry="${Math.max(4, layout.outerRadius - bezelInset)}" fill="${innerBezelFill}" />
        <!-- Webcam Lens -->
        <circle cx="${centerX}" cy="${camY}" r="${camR}" fill="#1E232E" />
        <circle cx="${centerX}" cy="${camY}" r="${Math.max(1, camR * 0.42)}" fill="#4E6B94" fill-opacity="0.7" />
        <!-- Tapered Laptop Chassis Deck -->
        <polygon points="${layout.cardX},${deckTopY} ${layout.cardX + layout.cardWidth},${deckTopY} ${layout.cardX + layout.cardWidth + flareX},${deckLipY} ${layout.cardX - flareX},${deckLipY}" fill="${deckGrad}" />
        <!-- Subtle Keyboard Well Band -->
        <polygon points="${layout.cardX + keyboardWellInset},${deckTopY + Math.round(extH * 0.18)} ${layout.cardX + layout.cardWidth - keyboardWellInset},${deckTopY + Math.round(extH * 0.18)} ${layout.cardX + layout.cardWidth - keyboardWellInset + Math.round(flareX * 0.45)},${deckTopY + Math.round(extH * 0.54)} ${layout.cardX + keyboardWellInset - Math.round(flareX * 0.45)},${deckTopY + Math.round(extH * 0.54)}" fill="${
          isSilver ? 'rgba(18,22,28,0.12)' : 'rgba(5,6,8,0.45)'
        }" />
        <!-- Front Aluminum Edge + Thumb Scoop -->
        <rect x="${layout.cardX - flareX}" y="${deckLipY}" width="${layout.cardWidth + flareX * 2}" height="${deckFrontLipH}" rx="3" fill="${deckGrad}" stroke="${deckFrontEdge}" stroke-width="1" />
        <rect x="${Math.round(centerX - scoopW / 2)}" y="${deckLipY}" width="${scoopW}" height="${scoopH}" rx="${Math.round(scoopH / 2)}" fill="${isSilver ? '#7A818D' : '#090A0D'}" />
        <!-- Hinge Clutch -->
        <rect x="${hingeX}" y="${deckTopY - Math.round(hingeH * 0.4)}" width="${hingeW}" height="${hingeH}" rx="2" fill="${hingeFill}" />
      `;
    } else if (framing.deviceFrame === 'workstation-monitor') {
      const neckW = Math.max(54, Math.round(layout.cardWidth * 0.148));
      const neckX = Math.round(centerX - neckW / 2);
      const footW = Math.max(140, Math.round(layout.cardWidth * 0.34));
      const footX = Math.round(centerX - footW / 2);
      const footH = Math.max(9, Math.round(extH * 0.11));
      const footY = baseBottomY - footH;
      const neckTopY = layout.cardY + layout.cardHeight - 2;
      const neckH = footY - neckTopY + 2;
      const bezelInset = Math.max(4, Math.round(layout.bezelPad * 0.25));
      const camY = layout.cardY + Math.round((layout.bezelPad + layout.headerHeight) / 2);
      const camR = Math.max(2.5, Math.round(layout.bezelPad * 0.22));

      const shadowMarkup =
        contactShadowOpacity > 0
          ? `<ellipse cx="${centerX}" cy="${baseBottomY + 4}" rx="${Math.round(footW * 0.62)}" ry="${Math.max(8, Math.round(footH * 0.9))}" fill="#050608" fill-opacity="${contactShadowOpacity}" filter="url(#desk-contact-blur)" />`
          : '';

      frameChromeMarkup = `
        ${shadowMarkup}
        <!-- Studio Display Stand Neck -->
        <rect x="${neckX}" y="${neckTopY}" width="${neckW}" height="${neckH}" fill="url(#alu-silver)" />
        <!-- Under-Display Neck Shadow -->
        <rect x="${neckX}" y="${neckTopY}" width="${neckW}" height="${Math.max(10, Math.round(neckH * 0.18))}" fill="#1E2128" fill-opacity="0.28" />
        <!-- Machined Aluminum Base Foot -->
        <rect x="${footX}" y="${footY}" width="${footW}" height="${footH}" rx="3" fill="url(#alu-silver-vert)" stroke="#9CA3AF" stroke-width="1" />
        <!-- Monitor Outer Aluminum Chassis -->
        <rect x="${layout.cardX}" y="${layout.cardY}" width="${layout.cardWidth}" height="${layout.cardHeight}" rx="${layout.outerRadius}" ry="${layout.outerRadius}" fill="url(#alu-silver)" stroke="#FFFFFF" stroke-width="1.5" ${
          framing.shadowIntensity !== 'none' ? 'filter="url(#card-shadow)"' : ''
        } />
        <!-- Edge-to-Edge Black Display Glass -->
        <rect x="${layout.cardX + bezelInset}" y="${layout.cardY + bezelInset}" width="${layout.cardWidth - bezelInset * 2}" height="${layout.cardHeight - bezelInset * 2}" rx="${Math.max(3, layout.outerRadius - bezelInset)}" ry="${Math.max(3, layout.outerRadius - bezelInset)}" fill="#0D0F13" />
        <!-- Centered Studio Camera -->
        <circle cx="${centerX}" cy="${camY}" r="${camR}" fill="#1F242D" />
        <circle cx="${centerX}" cy="${camY}" r="${Math.max(1, camR * 0.42)}" fill="#4E6B94" fill-opacity="0.7" />
      `;
    } else {
      // workstation-phone: Titanium phone mounted on a machined desk charging dock
      const stemW = Math.max(38, Math.round(layout.cardWidth * 0.22));
      const stemX = Math.round(centerX - stemW / 2);
      const dockBaseW = Math.round(layout.cardWidth * 0.72);
      const dockBaseX = Math.round(centerX - dockBaseW / 2);
      const dockBaseH = Math.max(14, Math.round(extH * 0.24));
      const dockBaseY = baseBottomY - dockBaseH;
      const stemTopY = layout.cardY + layout.cardHeight - 4;
      const stemH = dockBaseY - stemTopY + 3;

      const shadowMarkup =
        contactShadowOpacity > 0
          ? `<ellipse cx="${centerX}" cy="${baseBottomY + 4}" rx="${Math.round(dockBaseW * 0.58)}" ry="${Math.max(8, Math.round(dockBaseH * 0.6))}" fill="#050608" fill-opacity="${contactShadowOpacity}" filter="url(#desk-contact-blur)" />`
          : '';

      frameChromeMarkup = `
        ${shadowMarkup}
        <!-- Machined Dock Neck -->
        <rect x="${stemX}" y="${stemTopY}" width="${stemW}" height="${stemH}" fill="url(#alu-dark-horiz)" />
        <!-- Weighted Desk Dock Base -->
        <rect x="${dockBaseX}" y="${dockBaseY}" width="${dockBaseW}" height="${dockBaseH}" rx="${Math.round(dockBaseH * 0.45)}" fill="url(#alu-dark-vert)" stroke="#4B5263" stroke-width="1.2" />
        <!-- Titanium Phone Body -->
        <rect x="${layout.cardX}" y="${layout.cardY}" width="${layout.cardWidth}" height="${layout.cardHeight}" rx="${layout.outerRadius}" ry="${layout.outerRadius}" fill="#16181D" stroke="#484E5C" stroke-width="2" ${
          framing.shadowIntensity !== 'none' ? 'filter="url(#card-shadow)"' : ''
        } />
        <rect x="${layout.screenX}" y="${layout.screenY}" width="${layout.screenWidth}" height="${layout.screenHeight}" rx="${layout.innerRadius}" ry="${layout.innerRadius}" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="1.5" />
      `;

      const islandWidth = Math.max(54, Math.round(layout.screenWidth * 0.27));
      const islandHeight = Math.max(14, Math.round(layout.screenWidth * 0.066));
      const islandX = Math.round(layout.screenX + (layout.screenWidth - islandWidth) / 2);
      const islandY = Math.round(layout.screenY + Math.max(8, layout.bezelPad * 0.72));
      const lensRadius = Math.max(2, Math.round(islandHeight * 0.2));

      topOverlayMarkup = `
        <rect x="${islandX}" y="${islandY}" width="${islandWidth}" height="${islandHeight}" rx="${Math.round(islandHeight / 2)}" fill="#090A0D" />
        <circle cx="${islandX + islandWidth - islandHeight * 0.55}" cy="${islandY + islandHeight / 2}" r="${lensRadius}" fill="#1E293B" />
      `;
    }
  } else if (isBrowser) {
    const chromeBg = isBrowserDark ? '#181B20' : '#F4F5F7';
    const chromeBorder = isBrowserDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.12)';
    const dividerStroke = isBrowserDark ? 'rgba(255,255,255,0.09)' : 'rgba(15,23,42,0.08)';
    const cy = layout.cardY + layout.headerHeight / 2;
    const dotRadius = Math.max(4, Math.min(6.5, layout.headerHeight * 0.165));
    const dotStart = layout.cardX + Math.max(14, layout.headerHeight * 0.52);
    const dotStep = Math.max(13, dotRadius * 2.9);

    const addressWidth = Math.min(
      Math.max(120, Math.round(layout.cardWidth * 0.38)),
      Math.max(120, layout.cardWidth - 150)
    );
    const addressHeight = Math.max(18, Math.round(layout.headerHeight * 0.62));
    const addressX = Math.round(layout.cardX + (layout.cardWidth - addressWidth) / 2);
    const addressY = Math.round(cy - addressHeight / 2);
    const addressBg = isBrowserDark ? '#252932' : '#E6E8ED';
    const addressText = isBrowserDark ? '#CBD5E1' : '#475569';
    const hostLabel = escapeXml(formatDisplayHost(params.displayUrl));
    const fontSize = Math.max(10, Math.round(addressHeight * 0.5));

    frameChromeMarkup = `
      <rect x="${layout.cardX}" y="${layout.cardY}" width="${layout.cardWidth}" height="${layout.cardHeight}" rx="${layout.outerRadius}" ry="${layout.outerRadius}" fill="${chromeBg}" stroke="${chromeBorder}" stroke-width="1.5" />
      <line x1="${layout.cardX + 1}" y1="${layout.screenY}" x2="${layout.cardX + layout.cardWidth - 1}" y2="${layout.screenY}" stroke="${dividerStroke}" stroke-width="1" />
      <circle cx="${dotStart}" cy="${cy}" r="${dotRadius}" fill="#FF5F56" />
      <circle cx="${dotStart + dotStep}" cy="${cy}" r="${dotRadius}" fill="#FFBD2E" />
      <circle cx="${dotStart + dotStep * 2}" cy="${cy}" r="${dotRadius}" fill="#27C93F" />
      ${
        framing.showAddressBarUrl && hostLabel
          ? `<rect x="${addressX}" y="${addressY}" width="${addressWidth}" height="${addressHeight}" rx="${Math.round(addressHeight / 2)}" fill="${addressBg}" />
             <text x="${layout.cardX + layout.cardWidth / 2}" y="${cy + fontSize * 0.34}" text-anchor="middle" font-family="'DM Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="${fontSize}" font-weight="500" fill="${addressText}">${hostLabel}</text>`
          : ''
      }
    `;
  } else if (isPhone) {
    const shellFill = isPhoneDark ? '#14171C' : '#E6E9EF';
    const shellStroke = isPhoneDark ? '#3B4250' : '#FFFFFF';
    const innerLip = isPhoneDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.1)';

    frameChromeMarkup = `
      <rect x="${layout.cardX}" y="${layout.cardY}" width="${layout.cardWidth}" height="${layout.cardHeight}" rx="${layout.outerRadius}" ry="${layout.outerRadius}" fill="${shellFill}" stroke="${shellStroke}" stroke-width="2" />
      <rect x="${layout.screenX}" y="${layout.screenY}" width="${layout.screenWidth}" height="${layout.screenHeight}" rx="${layout.innerRadius}" ry="${layout.innerRadius}" fill="none" stroke="${innerLip}" stroke-width="1.5" />
    `;

    // Sleek Dynamic Island capsule centered inside the top screen edge
    const islandWidth = Math.max(54, Math.round(layout.screenWidth * 0.27));
    const islandHeight = Math.max(14, Math.round(layout.screenWidth * 0.066));
    const islandX = Math.round(layout.screenX + (layout.screenWidth - islandWidth) / 2);
    const islandY = Math.round(layout.screenY + Math.max(8, layout.bezelPad * 0.72));
    const lensRadius = Math.max(2, Math.round(islandHeight * 0.2));

    topOverlayMarkup = `
      <rect x="${islandX}" y="${islandY}" width="${islandWidth}" height="${islandHeight}" rx="${Math.round(islandHeight / 2)}" fill="#090A0D" />
      <circle cx="${islandX + islandWidth - islandHeight * 0.55}" cy="${islandY + islandHeight / 2}" r="${lensRadius}" fill="#1E293B" />
    `;
  } else {
    // Minimal card border framing
    const borderStroke = backdropMeta.darkTextHint
      ? 'rgba(15,23,42,0.12)'
      : 'rgba(255,255,255,0.20)';
    frameChromeMarkup = `
      <rect x="${layout.cardX}" y="${layout.cardY}" width="${layout.cardWidth}" height="${layout.cardHeight}" rx="${layout.outerRadius}" ry="${layout.outerRadius}" fill="none" stroke="${borderStroke}" stroke-width="1.5" />
    `;
  }

  const backdropLayerMarkup = deskDataUri
    ? `<rect x="0" y="0" width="${params.canvasWidth}" height="${params.canvasHeight}" fill="url(#studio-bg)" />
       <image href="${deskDataUri}" x="0" y="0" width="${params.canvasWidth}" height="${params.canvasHeight}" preserveAspectRatio="xMidYMid slice" />`
    : `<rect x="0" y="0" width="${params.canvasWidth}" height="${params.canvasHeight}" fill="url(#studio-bg)" />`;

  const svgMarkup = `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      html, body {
        margin: 0;
        padding: 0;
        width: ${params.canvasWidth}px;
        height: ${params.canvasHeight}px;
        background: transparent;
        overflow: hidden;
      }
      svg {
        display: block;
      }
    </style>
  </head>
  <body>
    <svg xmlns="http://www.w3.org/2000/svg" width="${params.canvasWidth}" height="${params.canvasHeight}" viewBox="0 0 ${params.canvasWidth} ${params.canvasHeight}">
      <defs>
        <linearGradient id="studio-bg" x1="${x1}%" y1="${y1}%" x2="${x2}%" y2="${y2}%">
          ${stops
            .map((st) => `<stop offset="${st.offset}" stop-color="${st.color}" />`)
            .join('')}
        </linearGradient>
        ${shadowFilterMarkup}
        ${extraDefsMarkup}
        <mask id="outside-screen-mask">
          <rect x="0" y="0" width="${params.canvasWidth}" height="${params.canvasHeight}" fill="white" />
          ${screenCutoutMarkup}
        </mask>
      </defs>
      <g mask="url(#outside-screen-mask)">
        ${backdropLayerMarkup}
        ${shadowShapeMarkup}
        ${frameChromeMarkup}
      </g>
      ${topOverlayMarkup}
    </svg>
  </body>
</html>`;

  const plateContext = await params.browser.newContext({
    viewport: { width: params.canvasWidth, height: params.canvasHeight },
    deviceScaleFactor: 1,
  });

  try {
    const platePage = await plateContext.newPage();
    await platePage.bringToFront().catch(() => {});
    await platePage.setContent(svgMarkup, { waitUntil: 'load' });
    await platePage.screenshot({
      path: params.outPath,
      type: 'png',
      omitBackground: true,
      animations: 'disabled',
    });
  } finally {
    await plateContext.close().catch(() => {});
  }

  return layout;
}
