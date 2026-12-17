import deskDarkStudioImg from '../assets/images/dev_desk_dark_studio_1797420964292.jpg';
import deskSlateDaylightImg from '../assets/images/dev_desk_slate_daylight_1797420965261.jpg';
import deskWarmOakImg from '../assets/images/dev_desk_warm_oak_1797420963013.jpg';
import type { StudioBackdropId } from '../types/scrollstudio';

export const WORKSTATION_BACKDROP_IMAGES: Partial<Record<StudioBackdropId, string>> = {
  'desk-warm-oak': deskWarmOakImg,
  'desk-dark-studio': deskDarkStudioImg,
  'desk-slate-daylight': deskSlateDaylightImg,
};

export function getWorkstationBackdropSrc(backdropId: StudioBackdropId): string | null {
  return WORKSTATION_BACKDROP_IMAGES[backdropId] ?? null;
}
