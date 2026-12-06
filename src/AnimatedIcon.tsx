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
  motion: (
    <>
      <path className="icon-part" d="M3 8h11a3 3 0 1 0-3-3" />
      <path className="icon-part" d="M3 12h15a3 3 0 1 1-3 3" />
      <path className="icon-part" d="M3 16h5" />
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
