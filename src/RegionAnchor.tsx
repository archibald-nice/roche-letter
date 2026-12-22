import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { AnimatedIcon } from './AnimatedIcon';
import countryBoundaries from '../assets/country-boundaries.json';
import { decodeRegions } from './geoCodec';
import { messages } from './i18n';
import type { Locale } from './i18n';
import { regionName } from './regions';
import type { AnchorRegion } from './regions';

export const ANCHOR_REGIONS = decodeRegions(countryBoundaries);

const collators: Record<Locale, Intl.Collator> = {
  'zh-CN': new Intl.Collator('zh-CN', { sensitivity: 'base' }),
  en: new Intl.Collator('en', { sensitivity: 'base' }),
  ja: new Intl.Collator('ja', { sensitivity: 'base' }),
  es: new Intl.Collator('es', { sensitivity: 'base' }),
  de: new Intl.Collator('de', { sensitivity: 'base' }),
};

const sortedRegions: Record<Locale, readonly AnchorRegion[]> = {
  'zh-CN': [...ANCHOR_REGIONS].sort((a, b) => collators['zh-CN'].compare(a.zh, b.zh)),
  en: [...ANCHOR_REGIONS].sort((a, b) => collators.en.compare(a.en, b.en)),
  ja: [...ANCHOR_REGIONS].sort((a, b) => collators.ja.compare(regionName(a, 'ja'), regionName(b, 'ja'))),
  es: [...ANCHOR_REGIONS].sort((a, b) => collators.es.compare(regionName(a, 'es'), regionName(b, 'es'))),
  de: [...ANCHOR_REGIONS].sort((a, b) => collators.de.compare(regionName(a, 'de'), regionName(b, 'de'))),
};

// These are offline display aliases for ISO codes (e.g. 中国 / China / 日本 from CN/JP).
// They are not an IP lookup, browser geolocation, timezone inference, or network request.
const displayNames: Record<Locale, readonly Intl.DisplayNames[]> = {
  'zh-CN': [
    new Intl.DisplayNames(['zh-CN'], { type: 'region', fallback: 'none' }),
    new Intl.DisplayNames(['zh-CN'], { type: 'region', style: 'short', fallback: 'none' }),
  ],
  en: [
    new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' }),
    new Intl.DisplayNames(['en'], { type: 'region', style: 'short', fallback: 'none' }),
  ],
  ja: [
    new Intl.DisplayNames(['ja'], { type: 'region', fallback: 'none' }),
    new Intl.DisplayNames(['ja'], { type: 'region', style: 'short', fallback: 'none' }),
  ],
  es: [
    new Intl.DisplayNames(['es'], { type: 'region', fallback: 'none' }),
    new Intl.DisplayNames(['es'], { type: 'region', style: 'short', fallback: 'none' }),
  ],
  de: [
    new Intl.DisplayNames(['de'], { type: 'region', fallback: 'none' }),
    new Intl.DisplayNames(['de'], { type: 'region', style: 'short', fallback: 'none' }),
  ],
};

function normalizeSearch(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();
}

function searchText(region: AnchorRegion): string {
  const parts = [region.id, region.en, region.zh, region.iso ?? '', ...region.aliases];
  if (region.iso) {
    for (const locale of ['zh-CN', 'en', 'ja', 'es', 'de'] as const) {
      for (const names of displayNames[locale]) {
        try {
          const name = names.of(region.iso);
          if (name) parts.push(name);
        } catch {
          // An unknown ISO code simply has no localized display alias.
        }
      }
    }
  }
  return normalizeSearch(parts.join(' '));
}

const searchIndex = new Map(ANCHOR_REGIONS.map(region => [region.id, searchText(region)]));

export function RegionAnchor({ className, chromeHidden, edgeChrome, locale, selected, scope, onSelect, onBrowse, onExit }: {
  className?: string;
  chromeHidden?: boolean;
  edgeChrome?: 'left' | 'top';
  locale: Locale;
  selected: AnchorRegion | null;
  scope: AnchorRegion | null;
  onSelect: (region: AnchorRegion | null) => void;
  onBrowse: (region: AnchorRegion) => void;
  onExit: () => void;
}) {
  const t = messages[locale];
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const browseButton = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const titleId = useId();
  const currentName = selected ? regionName(selected, locale) : '';

  const matches = useMemo(() => {
    const needle = normalizeSearch(query.trim());
    return needle
      ? sortedRegions[locale].filter(region => searchIndex.get(region.id)?.includes(needle))
      : sortedRegions[locale];
  }, [locale, query]);

  const close = (restoreFocus: boolean) => {
    setOpen(false);
    setQuery('');
    if (restoreFocus) trigger.current?.focus();
  };

  useLayoutEffect(() => {
    const node = panel.current;
    if (!open || !node) return;
    const supportsPopover = typeof node.showPopover === 'function';
    const position = () => {
      const box = trigger.current?.getBoundingClientRect();
      if (!box) return;
      const width = Math.min(320, window.innerWidth - 28);
      const left = Math.min(window.innerWidth - width - 12, Math.max(12, box.left + (box.width - width) / 2));
      const maxTop = Math.max(12, window.innerHeight - 160);
      const top = Math.min(maxTop, box.bottom + 8);
      node.style.setProperty('--anchor-panel-left', `${Math.round(left)}px`);
      node.style.setProperty('--anchor-panel-top', `${Math.round(top)}px`);
    };
    position();
    if (supportsPopover) {
      try { node.showPopover(); } catch { /* Ignore if already open. */ }
    }
    window.addEventListener('resize', position, { passive: true });
    return () => {
      window.removeEventListener('resize', position);
      if (supportsPopover) {
        try { if (node.matches(':popover-open')) node.hidePopover(); } catch { /* Ignore detached node. */ }
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    search.current?.focus();
    const outside = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && (root.current?.contains(target) || panel.current?.contains(target))) return;
      setOpen(false);
      setQuery('');
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [open]);

  useLayoutEffect(() => {
    browseButton.current?.focus({ preventScroll: true });
  }, [selected]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!open || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    close(true);
  };

  const focusFirstOption = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'ArrowDown') return;
    const first = root.current?.querySelector<HTMLButtonElement>('.region-anchor-list button[data-region-id]');
    if (!first) return;
    event.preventDefault();
    first.focus();
  };

  const moveOption = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const options = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button[data-region-id]')];
    if (options.length === 0) return;
    const index = options.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? options.length - 1
        : event.key === 'ArrowDown'
          ? (index + 1) % options.length
          : (index - 1 + options.length) % options.length;
    event.preventDefault();
    options[next].focus();
  };

  return <div ref={root} className={`region-anchor${className ? ` ${className}` : ''}`} data-edge-chrome={edgeChrome} inert={chromeHidden} data-selected={selected ? 'true' : 'false'} onKeyDown={handleKeyDown}>
    <button
      ref={trigger}
      type="button"
      className="region-anchor-trigger"
      aria-label={selected ? t.regionAnchor.currentAria(currentName) : t.regionAnchor.triggerAria}
      aria-expanded={open}
      aria-controls={panelId}
      aria-haspopup="dialog"
      data-tooltip={selected ? t.regionAnchor.currentTip(currentName) : t.regionAnchor.triggerTip}
      onClick={() => {
        if (open) {
          close(true);
        } else {
          setQuery('');
          setOpen(true);
        }
      }}
    >
      <AnimatedIcon name="pin" size={15} />
      <span className="region-anchor-label">{selected ? currentName : t.regionAnchor.trigger}</span>
    </button>
    {open && <div ref={panel} className="region-anchor-panel" id={panelId} popover="manual" role="dialog" aria-modal="false" aria-labelledby={titleId}>
      <div className="region-anchor-heading">
        <h3 className="region-anchor-title" id={titleId}>{t.regionAnchor.title}</h3>
        <button
          type="button"
          className="region-anchor-clear"
          aria-label={t.regionAnchor.clearAria}
          aria-disabled={!selected}
          data-tooltip={t.regionAnchor.clearTip}
          onClick={() => {
            if (!selected) return;
            onSelect(null);
            close(true);
          }}
        >{t.regionAnchor.clear}</button>
      </div>
      {(selected || scope) && <div className="region-anchor-actions">
        {selected && <button ref={browseButton} type="button" className="region-anchor-browse" onClick={() => { onBrowse(selected); close(true); }}>{t.regionBrowse.view(currentName)}</button>}
        {scope && <button type="button" onClick={() => { onExit(); close(true); }}>{t.regionBrowse.exitNamed(regionName(scope, locale))}</button>}
      </div>}
      <input
        ref={search}
        type="search"
        value={query}
        aria-label={t.regionAnchor.searchAria}
        placeholder={t.regionAnchor.searchPlaceholder}
        autoComplete="off"
        spellCheck={false}
        onChange={event => setQuery(event.target.value)}
        onKeyDown={focusFirstOption}
      />
      <div className="region-anchor-list" role="group" aria-label={t.regionAnchor.listAria} onKeyDown={moveOption}>
        {matches.map(region => {
          const active = selected?.id === region.id;
          return <button
            type="button"
            key={region.id}
            data-region-id={region.id}
            data-active={active ? 'true' : 'false'}
            aria-pressed={active}
            onClick={() => {
              onSelect(region);
              if (active) browseButton.current?.focus({ preventScroll: true });
            }}
          >
            <span>{regionName(region, locale)}</span>
            {region.iso && <small>{region.iso}</small>}
          </button>;
        })}
        {matches.length === 0 && <p className="region-anchor-empty" role="status">{t.regionAnchor.empty}<br />{t.regionAnchor.emptyHint}</p>}
      </div>
      <p className="region-anchor-note">{t.regionAnchor.note(ANCHOR_REGIONS.length)}</p>
    </div>}
  </div>;
}