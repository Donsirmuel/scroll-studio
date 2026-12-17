import type {
  OutputConfig,
  StudioBackdropId,
  StudioDeviceFrame,
  StudioFramingConfig,
  ViewportConfig,
} from '../types/scrollstudio';

export const DEFAULT_STUDIO_FRAMING: StudioFramingConfig = {
  deviceFrame: 'none',
  backdrop: 'cobalt-slate',
  paddingPct: 10,
  borderRadiusPx: 16,
  shadowIntensity: 'elevated',
  showAddressBarUrl: true,
};

export function isWorkstationFrame(deviceFrame: StudioDeviceFrame): boolean {
  return (
    deviceFrame === 'workstation-laptop' ||
    deviceFrame === 'workstation-monitor' ||
    deviceFrame === 'workstation-minimal' ||
    deviceFrame === 'workstation-phone'
  );
}

export function normalizeStudioFraming(
  raw?: Partial<StudioFramingConfig>
): StudioFramingConfig {
  return {
    deviceFrame: raw?.deviceFrame ?? DEFAULT_STUDIO_FRAMING.deviceFrame,
    backdrop: raw?.backdrop ?? DEFAULT_STUDIO_FRAMING.backdrop,
    paddingPct:
      typeof raw?.paddingPct === 'number'
        ? Math.max(3, Math.min(22, Math.round(raw.paddingPct)))
        : DEFAULT_STUDIO_FRAMING.paddingPct,
    borderRadiusPx:
      typeof raw?.borderRadiusPx === 'number'
        ? Math.max(0, Math.min(40, Math.round(raw.borderRadiusPx)))
        : DEFAULT_STUDIO_FRAMING.borderRadiusPx,
    shadowIntensity: raw?.shadowIntensity ?? DEFAULT_STUDIO_FRAMING.shadowIntensity,
    showAddressBarUrl:
      typeof raw?.showAddressBarUrl === 'boolean'
        ? raw.showAddressBarUrl
        : DEFAULT_STUDIO_FRAMING.showAddressBarUrl,
  };
}

export interface BackdropPresetMeta {
  id: StudioBackdropId;
  label: string;
  cssGradient: string;
  swatchHexA: string;
  swatchHexB: string;
  angleDeg: number;
  darkTextHint?: boolean;
  isDeskScene?: boolean;
}

export const STUDIO_BACKDROPS: BackdropPresetMeta[] = [
  {
    id: 'desk-dark-studio',
    label: 'Dark Studio Desk',
    cssGradient: 'linear-gradient(180deg, #161513 0%, #26231E 62%, #3D281A 64%, #1A1614 100%)',
    swatchHexA: '#26231E',
    swatchHexB: '#3D281A',
    angleDeg: 180,
    isDeskScene: true,
  },
  {
    id: 'desk-warm-oak',
    label: 'Warm Oak Desk',
    cssGradient: 'linear-gradient(180deg, #C7B29B 0%, #D9C8B4 68%, #9A6B3E 70%, #7C5129 100%)',
    swatchHexA: '#D9C8B4',
    swatchHexB: '#9A6B3E',
    angleDeg: 180,
    darkTextHint: true,
    isDeskScene: true,
  },
  {
    id: 'desk-slate-daylight',
    label: 'Daylight Slate Desk',
    cssGradient: 'linear-gradient(180deg, #EBE7DF 0%, #DFD9CE 70%, #D4CCC0 72%, #505357 100%)',
    swatchHexA: '#EBE7DF',
    swatchHexB: '#505357',
    angleDeg: 180,
    darkTextHint: true,
    isDeskScene: true,
  },
  {
    id: 'cobalt-slate',
    label: 'Cobalt Slate',
    cssGradient: 'linear-gradient(135deg, #1E293B 0%, #0F172A 55%, #1D4ED8 100%)',
    swatchHexA: '#1E293B',
    swatchHexB: '#1D4ED8',
    angleDeg: 135,
  },
  {
    id: 'midnight-obsidian',
    label: 'Obsidian',
    cssGradient: 'linear-gradient(145deg, #0B0D10 0%, #181B22 60%, #272B36 100%)',
    swatchHexA: '#0B0D10',
    swatchHexB: '#272B36',
    angleDeg: 145,
  },
  {
    id: 'warm-paper',
    label: 'Warm Editorial',
    cssGradient: 'linear-gradient(135deg, #F5F2EB 0%, #E7E0D3 100%)',
    swatchHexA: '#F5F2EB',
    swatchHexB: '#E7E0D3',
    angleDeg: 135,
    darkTextHint: true,
  },
  {
    id: 'sky-mist',
    label: 'Sky Mist',
    cssGradient: 'linear-gradient(135deg, #DBEAFE 0%, #EFF6FF 50%, #C7D2FE 100%)',
    swatchHexA: '#DBEAFE',
    swatchHexB: '#C7D2FE',
    angleDeg: 135,
    darkTextHint: true,
  },
  {
    id: 'sunset-amber',
    label: 'Coral Dusk',
    cssGradient: 'linear-gradient(135deg, #FB7185 0%, #F59E0B 100%)',
    swatchHexA: '#FB7185',
    swatchHexB: '#F59E0B',
    angleDeg: 135,
  },
  {
    id: 'emerald-sage',
    label: 'Studio Sage',
    cssGradient: 'linear-gradient(135deg, #064E3B 0%, #0F766E 55%, #115E59 100%)',
    swatchHexA: '#064E3B',
    swatchHexB: '#0F766E',
    angleDeg: 135,
  },
  {
    id: 'pure-white',
    label: 'Crisp White',
    cssGradient: 'linear-gradient(180deg, #FFFFFF 0%, #F4F5F7 100%)',
    swatchHexA: '#FFFFFF',
    swatchHexB: '#F4F5F7',
    angleDeg: 180,
    darkTextHint: true,
  },
  {
    id: 'pure-black',
    label: 'Studio Black',
    cssGradient: 'linear-gradient(180deg, #090A0B 0%, #111317 100%)',
    swatchHexA: '#090A0B',
    swatchHexB: '#111317',
    angleDeg: 180,
  },
];

export const STUDIO_FRAMING_QUICK_PRESETS: Array<{
  id: string;
  label: string;
  description: string;
  recommendedResolution?: OutputConfig['resolution'];
  framing: StudioFramingConfig;
}> = [
  {
    id: 'workstation-dark-laptop',
    label: 'Laptop · Dark Desk',
    description: 'Straight-on Space Black laptop on a 9:16 matte dark studio desk',
    recommendedResolution: '1080x1920',
    framing: {
      deviceFrame: 'workstation-laptop',
      backdrop: 'desk-dark-studio',
      paddingPct: 7,
      borderRadiusPx: 14,
      shadowIntensity: 'elevated',
      showAddressBarUrl: false,
    },
  },
  {
    id: 'workstation-oak-display',
    label: 'Display · Oak Desk',
    description: 'Straight-on Studio Display resting on a 9:16 warm oak desk',
    recommendedResolution: '1080x1920',
    framing: {
      deviceFrame: 'workstation-monitor',
      backdrop: 'desk-warm-oak',
      paddingPct: 7,
      borderRadiusPx: 10,
      shadowIntensity: 'elevated',
      showAddressBarUrl: false,
    },
  },
  {
    id: 'workstation-daylight-silver',
    label: 'Silver · Slate Desk',
    description: 'Straight-on silver laptop on a bright daylight 9:16 desk',
    recommendedResolution: '1080x1920',
    framing: {
      deviceFrame: 'workstation-minimal',
      backdrop: 'desk-slate-daylight',
      paddingPct: 7,
      borderRadiusPx: 14,
      shadowIntensity: 'elevated',
      showAddressBarUrl: false,
    },
  },
  {
    id: 'workstation-desk-phone',
    label: 'Phone · Desk Dock',
    description: 'Smartphone docked upright on a 9:16 studio desk',
    recommendedResolution: '1080x1920',
    framing: {
      deviceFrame: 'workstation-phone',
      backdrop: 'desk-slate-daylight',
      paddingPct: 8,
      borderRadiusPx: 30,
      shadowIntensity: 'elevated',
      showAddressBarUrl: false,
    },
  },
  {
    id: 'raw',
    label: 'Full Screen',
    description: 'Clean edge-to-edge recording with no border',
    framing: {
      deviceFrame: 'none',
      backdrop: 'cobalt-slate',
      paddingPct: 10,
      borderRadiusPx: 0,
      shadowIntensity: 'none',
      showAddressBarUrl: false,
    },
  },
  {
    id: 'saas-launch',
    label: 'Light Browser',
    description: 'Clean white browser window on dark backdrop',
    framing: {
      deviceFrame: 'browser-light',
      backdrop: 'midnight-obsidian',
      paddingPct: 10,
      borderRadiusPx: 14,
      shadowIntensity: 'elevated',
      showAddressBarUrl: true,
    },
  },
  {
    id: 'dark-showcase',
    label: 'Dark Browser',
    description: 'Sleek dark window frame on warm sandstone paper',
    framing: {
      deviceFrame: 'browser-dark',
      backdrop: 'warm-paper',
      paddingPct: 10,
      borderRadiusPx: 14,
      shadowIntensity: 'elevated',
      showAddressBarUrl: true,
    },
  },
  {
    id: 'mobile-reel',
    label: 'Phone Frame',
    description: 'Modern smartphone frame on color gradient',
    framing: {
      deviceFrame: 'phone-dark',
      backdrop: 'sunset-amber',
      paddingPct: 8,
      borderRadiusPx: 32,
      shadowIntensity: 'elevated',
      showAddressBarUrl: false,
    },
  },
];

export function resolveOutputCanvasSize(
  viewport: ViewportConfig,
  preset: OutputConfig['resolution']
): { width: number; height: number } {
  const ensureEven = (n: number) => (n % 2 === 0 ? n : n - 1);
  switch (preset) {
    case '1920x1080':
      return { width: 1920, height: 1080 };
    case '1440x900':
      return { width: 1440, height: 900 };
    case '1280x720':
      return { width: 1280, height: 720 };
    case '1080x1920':
      return { width: 1080, height: 1920 };
    case '1080x1080':
      return { width: 1080, height: 1080 };
    case '1080x1350':
      return { width: 1080, height: 1350 };
    case 'match-viewport':
    default:
      return {
        width: ensureEven(Math.max(320, Math.round(viewport.width))),
        height: ensureEven(Math.max(320, Math.round(viewport.height))),
      };
  }
}

export interface ComputedFramingLayout {
  enabled: boolean;
  canvasWidth: number;
  canvasHeight: number;
  cardX: number;
  cardY: number;
  cardWidth: number;
  cardHeight: number;
  bezelPad: number;
  headerHeight: number;
  hardwareExtensionHeight: number;
  screenX: number;
  screenY: number;
  screenWidth: number;
  screenHeight: number;
  outerRadius: number;
  innerRadius: number;
}

export function computeFramingLayout(
  canvasWidth: number,
  canvasHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  rawFraming?: Partial<StudioFramingConfig>
): ComputedFramingLayout {
  const framing = normalizeStudioFraming(rawFraming);
  if (framing.deviceFrame === 'none') {
    return {
      enabled: false,
      canvasWidth,
      canvasHeight,
      cardX: 0,
      cardY: 0,
      cardWidth: canvasWidth,
      cardHeight: canvasHeight,
      bezelPad: 0,
      headerHeight: 0,
      hardwareExtensionHeight: 0,
      screenX: 0,
      screenY: 0,
      screenWidth: canvasWidth,
      screenHeight: canvasHeight,
      outerRadius: 0,
      innerRadius: 0,
    };
  }

  const minDim = Math.min(canvasWidth, canvasHeight);
  const padX = Math.round(canvasWidth * (framing.paddingPct / 100));
  const padY = Math.round(canvasHeight * (framing.paddingPct / 100));

  if (isWorkstationFrame(framing.deviceFrame)) {
    const isLaptop =
      framing.deviceFrame === 'workstation-laptop' ||
      framing.deviceFrame === 'workstation-minimal';
    const isMonitor = framing.deviceFrame === 'workstation-monitor';
    const isPhoneDock = framing.deviceFrame === 'workstation-phone';

    const bezelPad = isMonitor
      ? Math.max(12, Math.round(minDim * 0.017))
      : isLaptop
        ? Math.max(10, Math.round(minDim * 0.015))
        : Math.max(11, Math.round(minDim * 0.016));

    // Extra top camera bezel on laptops/monitors
    const headerHeight = isPhoneDock
      ? 0
      : Math.max(8, Math.round(minDim * 0.012));

    const hardwareExtensionHeight = isMonitor
      ? Math.max(60, Math.round(minDim * 0.145))
      : isLaptop
        ? Math.max(36, Math.round(minDim * 0.088))
        : Math.max(34, Math.round(minDim * 0.085));

    const isVerticalCanvas = canvasHeight > canvasWidth;
    const availW = Math.max(180, canvasWidth - padX * 2);
    const deskAnchorY = isVerticalCanvas
      ? Math.round(canvasHeight * 0.728)
      : canvasHeight - padY;
    const topSafeY = isVerticalCanvas
      ? Math.max(24, Math.round(canvasHeight * 0.065))
      : padY;
    const availH = Math.max(180, deskAnchorY - topSafeY - hardwareExtensionHeight);

    const maxScreenW = Math.max(120, availW - bezelPad * 2);
    const maxScreenH = Math.max(120, availH - headerHeight - bezelPad * 2);

    const fitScale = Math.min(
      maxScreenW / Math.max(1, viewportWidth),
      maxScreenH / Math.max(1, viewportHeight)
    );

    const screenWidth = Math.max(
      120,
      Math.min(maxScreenW, Math.floor((viewportWidth * fitScale) / 2) * 2)
    );
    const screenHeight = Math.max(
      120,
      Math.min(maxScreenH, Math.floor((viewportHeight * fitScale) / 2) * 2)
    );

    const cardWidth = screenWidth + bezelPad * 2;
    const cardHeight = screenHeight + headerHeight + bezelPad * 2;
    const cardX = Math.round((canvasWidth - cardWidth) / 2);

    // Anchor bottom of hardware stand/chassis onto the desk horizon zone on vertical scenes
    const totalAssemblyH = cardHeight + hardwareExtensionHeight;
    const cardY = isVerticalCanvas
      ? Math.max(topSafeY, Math.round(deskAnchorY - totalAssemblyH))
      : Math.round((canvasHeight - totalAssemblyH) / 2);

    const screenX = cardX + bezelPad;
    const screenY = cardY + bezelPad + headerHeight;

    const baseScaleRatio = minDim / 900;
    const scaledRadius = Math.round(framing.borderRadiusPx * Math.max(0.65, baseScaleRatio));
    const innerRadius = isPhoneDock
      ? Math.max(14, scaledRadius)
      : Math.max(4, Math.min(16, scaledRadius));
    const outerRadius = innerRadius + bezelPad;

    return {
      enabled: true,
      canvasWidth,
      canvasHeight,
      cardX,
      cardY,
      cardWidth,
      cardHeight,
      bezelPad,
      headerHeight,
      hardwareExtensionHeight,
      screenX,
      screenY,
      screenWidth,
      screenHeight,
      outerRadius,
      innerRadius,
    };
  }

  const availW = Math.max(180, canvasWidth - padX * 2);
  const availH = Math.max(180, canvasHeight - padY * 2);

  const isBrowser =
    framing.deviceFrame === 'browser-light' || framing.deviceFrame === 'browser-dark';
  const isPhone =
    framing.deviceFrame === 'phone-dark' || framing.deviceFrame === 'phone-light';

  const headerHeight = isBrowser
    ? Math.max(26, Math.round(minDim * 0.036))
    : 0;
  const bezelPad = isPhone
    ? Math.max(10, Math.round(minDim * 0.015))
    : 0;

  const maxScreenW = Math.max(120, availW - bezelPad * 2);
  const maxScreenH = Math.max(120, availH - headerHeight - bezelPad * 2);

  const fitScale = Math.min(
    maxScreenW / Math.max(1, viewportWidth),
    maxScreenH / Math.max(1, viewportHeight)
  );

  // Even integer pixel dims keep FFmpeg H.264 chroma & overlay alignment exact
  const screenWidth = Math.max(
    120,
    Math.min(maxScreenW, Math.floor((viewportWidth * fitScale) / 2) * 2)
  );
  const screenHeight = Math.max(
    120,
    Math.min(maxScreenH, Math.floor((viewportHeight * fitScale) / 2) * 2)
  );

  const cardWidth = screenWidth + bezelPad * 2;
  const cardHeight = screenHeight + headerHeight + bezelPad * 2;
  const cardX = Math.round((canvasWidth - cardWidth) / 2);
  const cardY = Math.round((canvasHeight - cardHeight) / 2);
  const screenX = cardX + bezelPad;
  const screenY = cardY + bezelPad + headerHeight;

  const baseScaleRatio = minDim / 900;
  const scaledRadius = Math.round(framing.borderRadiusPx * Math.max(0.65, baseScaleRatio));
  const innerRadius = isPhone
    ? Math.max(14, scaledRadius)
    : scaledRadius;
  const outerRadius = isPhone
    ? innerRadius + bezelPad
    : scaledRadius;

  return {
    enabled: true,
    canvasWidth,
    canvasHeight,
    cardX,
    cardY,
    cardWidth,
    cardHeight,
    bezelPad,
    headerHeight,
    hardwareExtensionHeight: 0,
    screenX,
    screenY,
    screenWidth,
    screenHeight,
    outerRadius,
    innerRadius,
  };
}
