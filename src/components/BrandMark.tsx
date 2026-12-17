import { useId } from 'react';

interface BrandMarkProps {
  className?: string;
  elevated?: boolean;
}

/**
 * Custom ScrollStudio geometric app mark:
 * stacked page sections framed beside an active vermilion viewport & scroll thumb.
 */
export function BrandMark({ className = 'w-7 h-7', elevated = false }: BrandMarkProps) {
  const uid = useId();
  const bgId = `${uid}-bg`;
  const cardId = `${uid}-card`;

  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`${className} shrink-0 ${
        elevated
          ? 'drop-shadow-[0_14px_26px_rgba(22,20,18,0.28)]'
          : ''
      }`}
    >
      <defs>
        <linearGradient id={bgId} x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#24201C" />
          <stop offset="100%" stopColor="#12100E" />
        </linearGradient>
        <linearGradient id={cardId} x1="6.5" y1="11" x2="21.5" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E45735" />
          <stop offset="100%" stopColor="#C83E22" />
        </linearGradient>
      </defs>

      {/* Espresso squircle frame */}
      <rect width="32" height="32" rx="8.5" fill={`url(#${bgId})`} />
      <rect
        x="0.5"
        y="0.5"
        width="31"
        height="31"
        rx="8"
        stroke="white"
        strokeOpacity="0.14"
      />

      {/* Receding upper & emerging lower page sections */}
      <rect x="6.5" y="6" width="15" height="3" rx="1.4" fill="white" fillOpacity="0.34" />
      <rect x="6.5" y="23" width="15" height="3" rx="1.4" fill="white" fillOpacity="0.34" />

      {/* Active focal terracotta vermilion viewport card */}
      <rect x="6.5" y="11" width="15" height="10" rx="2.3" fill={`url(#${cardId})`} />
      <rect
        x="6.75"
        y="11.25"
        width="14.5"
        height="9.5"
        rx="2.05"
        stroke="white"
        strokeOpacity="0.24"
        strokeWidth="0.5"
      />

      {/* Crisp playback caret */}
      <path d="M12.4 13.75L16.9 16L12.4 18.25V13.75Z" fill="white" />

      {/* Precision vertical scrollbar rail & aligned thumb */}
      <rect x="23.5" y="6" width="2.2" height="20" rx="1.1" fill="white" fillOpacity="0.18" />
      <rect x="23.5" y="11" width="2.2" height="10" rx="1.1" fill="white" />
    </svg>
  );
}
