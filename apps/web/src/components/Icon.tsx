import type { ReactNode } from 'react';

export type IconName =
  | 'aperture'
  | 'film'
  | 'sparkle'
  | 'grid'
  | 'key'
  | 'plus'
  | 'close'
  | 'check'
  | 'chevron'
  | 'upload'
  | 'play'
  | 'stop'
  | 'alert'
  | 'dice'
  | 'lock'
  | 'unlock'
  | 'external'
  | 'image'
  | 'video'
  | 'layers'
  | 'scissors'
  | 'refresh';

const PATHS: Record<IconName, ReactNode> = {
  aperture: (
    <>
      <circle cx="8" cy="8" r="6.25" />
      <path d="M8 1.75v3.5M8 10.75v3.5M1.75 8h3.5M10.75 8h3.5" />
      <path d="M3.5 3.5l2.2 2.2M10.3 10.3l2.2 2.2M12.5 3.5l-2.2 2.2M5.7 10.3l-2.2 2.2" />
    </>
  ),
  film: (
    <>
      <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="1" />
      <path d="M4.75 2.75v10.5M11.25 2.75v10.5M1.75 6.5h3M1.75 9.5h3M11.25 6.5h3M11.25 9.5h3" />
    </>
  ),
  sparkle: (
    <>
      <path d="M8 1.5l1.35 3.4a3 3 0 0 0 1.75 1.75L14.5 8l-3.4 1.35a3 3 0 0 0-1.75 1.75L8 14.5l-1.35-3.4a3 3 0 0 0-1.75-1.75L1.5 8l3.4-1.35a3 3 0 0 0 1.75-1.75z" />
      <path d="M12.75 1.25v1.5M13.5 2h-1.5" />
    </>
  ),
  grid: (
    <>
      <rect x="2" y="2" width="5" height="5" rx="0.75" />
      <rect x="9" y="2" width="5" height="5" rx="0.75" />
      <rect x="2" y="9" width="5" height="5" rx="0.75" />
      <rect x="9" y="9" width="5" height="5" rx="0.75" />
    </>
  ),
  key: (
    <>
      <circle cx="5.25" cy="10.75" r="2.75" />
      <path d="M7.25 8.75L13 3M10.75 5.25l1.5 1.5M12.5 3.5l1.75 1.75" />
    </>
  ),
  plus: <path d="M8 3v10M3 8h10" />,
  close: <path d="M4 4l8 8M12 4l-8 8" />,
  check: <path d="M3 8.5l3.25 3.25L13 5" />,
  chevron: <path d="M4.5 6.25L8 9.75l3.5-3.5" />,
  upload: (
    <>
      <path d="M8 10.5V2.5M4.75 5.75L8 2.5l3.25 3.25" />
      <path d="M2.5 10v2.75a.75.75 0 0 0 .75.75h9.5a.75.75 0 0 0 .75-.75V10" />
    </>
  ),
  play: <path d="M4.5 2.75l8 5.25-8 5.25z" />,
  stop: <rect x="3.75" y="3.75" width="8.5" height="8.5" rx="0.75" />,
  alert: (
    <>
      <path d="M8 2.25L14.5 13.5h-13z" />
      <path d="M8 6.5v3.25M8 11.5v.5" />
    </>
  ),
  dice: (
    <>
      <rect x="2.25" y="2.25" width="11.5" height="11.5" rx="1.5" />
      <path d="M5.5 5.5h.01M10.5 5.5h.01M8 8h.01M5.5 10.5h.01M10.5 10.5h.01" />
    </>
  ),
  lock: (
    <>
      <rect x="3" y="7" width="10" height="6.75" rx="1" />
      <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
    </>
  ),
  unlock: (
    <>
      <rect x="3" y="7" width="10" height="6.75" rx="1" />
      <path d="M5.5 7V5a2.5 2.5 0 0 1 4.9-.6" />
    </>
  ),
  external: (
    <>
      <path d="M9 3h4v4M13 3L7.5 8.5" />
      <path d="M12 9.5V12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h2.5" />
    </>
  ),
  image: (
    <>
      <rect x="2" y="3" width="12" height="10" rx="1" />
      <path d="M2 10.5l3.5-3 2.75 2.5L11 7l3 3" />
      <circle cx="6" cy="6" r="0.9" />
    </>
  ),
  video: (
    <>
      <rect x="1.75" y="4" width="8.5" height="8" rx="1" />
      <path d="M10.25 7.5l4 2.25v-4l-4 2.25" />
    </>
  ),
  layers: (
    <>
      <path d="M8 1.75L14.5 5 8 8.25 1.5 5z" />
      <path d="M1.5 8.25L8 11.5l6.5-3.25M1.5 11.25L8 14.5l6.5-3.25" />
    </>
  ),
  scissors: (
    <>
      <circle cx="4" cy="4" r="2" />
      <circle cx="4" cy="12" r="2" />
      <path d="M5.6 5.4L13.5 12M5.6 10.6L13.5 4" />
    </>
  ),
  refresh: (
    <>
      <path d="M13.25 8a5.25 5.25 0 1 1-1.6-3.8" />
      <path d="M13.5 2.25V5h-2.75" />
    </>
  ),
};

export function Icon({
  name,
  className,
  strokeWidth = 1.4,
}: {
  name: IconName;
  className?: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className ?? 'h-4 w-4'}
    >
      {PATHS[name]}
    </svg>
  );
}
