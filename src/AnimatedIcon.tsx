import { useEffect, useRef, useState } from 'react';

const iconPaths = {
  search: (
    <g className="icon-part icon-search-lens">
      <circle cx="10.5" cy="10.5" r="6" />
      <path className="icon-part icon-search-handle" d="m15 15 5 5" />
    </g>
  ),
  close: (
    <g className="icon-part icon-pivot">
      <path d="m6 6 12 12" /><path d="M18 6 6 18" />
    </g>
  ),
  arrow: <><path className="icon-part icon-shaft" d="M5 12h14" /><path className="icon-part icon-head" d="m13 6 6 6-6 6" /></>,
  fold: <><path className="icon-part icon-fold-stem" d="M5 18h6a5 5 0 0 0 5-5V6" /><path className="icon-part icon-fold-tip" d="m12 10 4-4 4 4" /></>,
  globe: (
    <g className="icon-part icon-globe-frame">
      <circle cx="12" cy="12" r="9" />
      <ellipse className="icon-part icon-globe-meridian" cx="12" cy="12" rx="4" ry="9" />
      <path d="M3 12h18" />
    </g>
  ),
  clusters: (
    <>
      <path className="icon-part icon-cluster-link" d="m9 9 6-1" />
      <path className="icon-part icon-cluster-link" d="m8 10 2 5" />
      <path className="icon-part icon-cluster-link" d="m15 11-3 4" />
      <circle className="icon-part icon-cluster-node" cx="7" cy="7" r="3" />
      <circle className="icon-part icon-cluster-node" cx="17" cy="9" r="2.5" />
      <circle className="icon-part icon-cluster-node" cx="11" cy="18" r="3" />
    </>
  ),
  back: <><path className="icon-part icon-shaft" d="M19 12H5" /><path className="icon-part icon-head" d="m11 6-6 6 6 6" /></>,
  layers: (
    <>
      <path className="icon-part icon-layer-top" d="m12 3 9 5-9 5-9-5 9-5Z" />
      <path d="m3 12 9 5 9-5" />
      <path className="icon-part icon-layer-bottom" d="m3 16 9 5 9-5" />
    </>
  ),
  pulse: (
    <path className="icon-part icon-pulse-wave" d="M2.5 12h4.3L9.5 6l3.6 12 2.9-6h5.5" />
  ),
  quality: (
    <>
      <path className="icon-part icon-quality-corners" d="M9 4H4v5m11-5h5v5m0 6v5h-5m-6 0H4v-5" />
      <path className="icon-part icon-quality-star" d="M12 7.5 13.3 10.7 16.5 12 13.3 13.3 12 16.5 10.7 13.3 7.5 12l3.2-1.3Z" />
    </>
  ),
  motion: (
    <>
      <path className="icon-part" d="M3 8h11a3 3 0 1 0-3-3" />
      <path className="icon-part" d="M3 12h15a3 3 0 1 1-3 3" />
      <path className="icon-part" d="M3 16h5" />
    </>
  ),
  spin: (
    <>
      <ellipse className="icon-part icon-spin-meridian" cx="12" cy="12" rx="3.1" ry="7.5" />
      <circle cx="12" cy="12" r="7.5" />
      <path className="icon-part icon-spin-orbit" d="M4.5 12h12.8m-2.2-2.2 2.2 2.2-2.2 2.2" />
    </>
  ),
  info: (
    <>
      <circle className="icon-part icon-info-ring" cx="12" cy="12" r="9" />
      <path d="M12 11v6" /><path className="icon-part icon-info-dot" d="M12 7v1" />
    </>
  ),
  import: (
    <>
      <path className="icon-part icon-import-stem" d="M12 3v12" />
      <path className="icon-part icon-import-tip" d="m8 11 4 4 4-4" />
      <path className="icon-part icon-import-tray" d="M4 15v5h16v-5" />
    </>
  ),
  reset: (
    <g className="icon-part icon-pivot">
      <path d="M3 12a9 9 0 1 0 3-6.7L4.5 8.5" /><path d="M4.5 4.5v4h4" />
    </g>
  ),
  check: <path className="icon-part" pathLength="1" d="m5 12 5 5 9-10" />,
  chevron: <path className="icon-part" d="m7 9 5 5 5-5" />,
  plus: <g className="icon-part icon-pivot"><path d="M12 5v14" /><path d="M5 12h14" /></g>,
  star: <path className="icon-part" d="m12 3 2.8 5.7 6.3.9-4.6 4.5 1.1 6.3-5.6-3-5.6 3 1.1-6.3-4.6-4.5 6.3-.9Z" />,
  unread: <><rect x="3" y="5" width="18" height="14" rx="2" /><path className="icon-part" d="m4 7 8 6 8-6" /></>,
  link: (
    <>
      <path className="icon-part icon-link-lower" d="m8 16-1 1a3.5 3.5 0 0 1-5-5l4-4a3.5 3.5 0 0 1 5 0" />
      <path d="m10 13 4-4" />
      <path className="icon-part icon-link-upper" d="M13 16a3.5 3.5 0 0 0 5 0l4-4a3.5 3.5 0 0 0-5-5l-1 1" />
    </>
  ),
  satellite: (
    <g transform="rotate(-35 12 12)">
      <g className="icon-part icon-sat-body">
        <rect x="9" y="8" width="6" height="8" rx=".6" />
        <path d="M7 12h2m6 0h2" />
        <path className="icon-part icon-sat-wing-l" d="M2 9h5v6H2zM4.5 9v6" />
        <path className="icon-part icon-sat-wing-r" d="M17 9h5v6h-5zM19.5 9v6" />
        <path className="icon-part icon-sat-dish" d="M12 8V5m-2 0h4m-2 11v3" />
      </g>
    </g>
  ),
  translateZh: (
    <>
      <g className="icon-part icon-tr-left">
        <path d="m5.5 5 1.8 1.7" />
        <path d="M4 10.2h3.5v7.6l2.4-2.1" />
      </g>
      <g className="icon-part icon-tr-right">
        <path d="M11.6 5.6h6.6c-.7 2.8-2.8 5.2-6.6 6.7" />
        <path d="M12.3 7.1c1.3 2.2 3.4 4.1 6.9 5.2" />
        <path d="M11.1 15.2h8.4" />
        <path d="M15.3 12.2v7.2" />
      </g>
    </>
  ),
  translate: (
    <>
      <g className="icon-part icon-tr-left">
        <path d="M4 7h6M7 5v2c0 3.2-1.4 5.8-3.6 7.4" />
        <path d="M5.4 9.5c.8 1.6 2 3 3.6 4" />
      </g>
      <g className="icon-part icon-tr-right">
        <path d="m12.8 19 3.6-8.5L20 19m-6.1-2.5h5" />
      </g>
    </>
  ),
  pin: (
    <g className="icon-part icon-pin-body">
      <path d="M12 21s6.5-5.4 6.5-11.5a6.5 6.5 0 0 0-13 0C5.5 15.6 12 21 12 21Z" />
      <circle className="icon-part icon-pin-dot" cx="12" cy="9.5" r="2.4" />
    </g>
  ),
  github: <path className="icon-part" fill="currentColor" stroke="none" d="M12 2.25a9.75 9.75 0 0 0-3.08 19c.49.09.67-.21.67-.47v-1.72c-2.73.59-3.31-1.16-3.31-1.16-.45-1.13-1.1-1.43-1.1-1.43-.89-.61.07-.6.07-.6.98.07 1.5 1 1.5 1 .88 1.5 2.31 1.07 2.87.82.09-.64.34-1.07.62-1.32-2.18-.25-4.47-1.09-4.47-4.85 0-1.07.38-1.94 1-2.62-.1-.25-.43-1.25.1-2.59 0 0 .82-.26 2.68 1a9.3 9.3 0 0 1 4.88 0c1.86-1.26 2.68-1 2.68-1 .53 1.34.2 2.34.1 2.59.62.68 1 1.55 1 2.62 0 3.77-2.3 4.6-4.49 4.85.35.3.66.89.66 1.8v2.67c0 .26.18.57.68.47A9.75 9.75 0 0 0 12 2.25Z" />,
};

export type IconName = keyof typeof iconPaths;
type IconBurst = { sequence: number; playing: boolean };

export function AnimatedIcon({ name, size = 18, burst }: { name: IconName; size?: number; burst?: IconBurst }) {
  return (
    <svg key={burst?.sequence} className={`atlas-icon atlas-icon--${name}`} data-burst={burst?.playing ? '' : undefined}
      width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {iconPaths[name]}
    </svg>
  );
}

// A new SVG key restarts the CSS animation even if the button remains hovered.
export function useIconBurst() {
  const [burst, setBurst] = useState<IconBurst>({ sequence: 0, playing: false });
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function replay() {
    window.clearTimeout(timer.current);
    setBurst(({ sequence }) => ({ sequence: sequence + 1, playing: true }));
    timer.current = window.setTimeout(() => {
      setBurst(current => ({ ...current, playing: false }));
    }, 740);
  }

  return { burst, replay };
}
