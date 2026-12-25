import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { AnimatedIcon } from './AnimatedIcon';
import { ANCHOR_REGIONS } from './RegionAnchor';
import { regionName } from './regions';
import type { Board, ContentLanguageMode, Layout, NewsEvent } from './domain';
import { eventTitle, messages, providerLabel } from './i18n';
import type { Locale } from './i18n';

export interface CommandPaletteProps {
  locale: Locale;
  contentLang: ContentLanguageMode;
  events: readonly NewsEvent[];
  layout: Layout;
  autoRotate: boolean;
  reducedMotion: boolean;
  quality: 'full' | 'light';
  failedSourceCount: number;
  newCount: number;
  onClose: () => void;
  onSelectEvent: (id: string) => void;
  onSelectRegion: (regionId: string) => void;
  onChangeBoard: (board: Board) => void;
  onSelectEmbodied: () => void;
  onChangeLayout: (layout: Layout) => void;
  onToggleSpin: () => void;
  onToggleMotion: () => void;
  onToggleQuality: () => void;
  onOpenObservatory: () => void;
  onFilterNew: () => void;
  onMarkBatchSeen: () => void;
  onFilterUnread: () => void;
  onFilterStarred: () => void;
  onOpenSources: (initial?: 'all' | 'failed') => void;
  onResetView: () => void;
}

interface PaletteItem {
  key: string;
  group: 'actions' | 'regions' | 'dispatches';
  label: string;
  meta: string;
  run: () => void;
}

export function CommandPalette({
  locale,
  contentLang,
  events,
  layout,
  autoRotate,
  reducedMotion,
  quality,
  failedSourceCount,
  newCount,
  onClose,
  onSelectEvent,
  onSelectRegion,
  onChangeBoard,
  onSelectEmbodied,
  onChangeLayout,
  onToggleSpin,
  onToggleMotion,
  onToggleQuality,
  onOpenObservatory,
  onFilterNew,
  onMarkBatchSeen,
  onFilterUnread,
  onFilterStarred,
  onOpenSources,
  onResetView,
}: CommandPaletteProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const unmountingRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const t = messages[locale];

  useEffect(() => {
    unmountingRef.current = false;
    const node = dialogRef.current;
    node?.showModal();
    inputRef.current?.focus({ preventScroll: true });
    return () => {
      unmountingRef.current = true;
      if (node?.open) node.close();
    };
  }, []);

  const items = useMemo<PaletteItem[]>(() => {
    const tokens = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const match = (...parts: Array<string | undefined>) => {
      if (!tokens.length) return true;
      const joined = parts.filter(Boolean).join(' ').toLocaleLowerCase();
      return tokens.every(token => joined.includes(token));
    };

    const actions: PaletteItem[] = ([
      {
        key: 'act-board-all',
        group: 'actions' as const,
        label: `${t.command.actions.board}: ${t.chrome.boards.all}`,
        meta: 'board all',
        run: () => onChangeBoard('all'),
      },
      {
        key: 'act-board-finance',
        group: 'actions' as const,
        label: `${t.command.actions.board}: ${t.chrome.boards.finance}`,
        meta: 'board finance',
        run: () => onChangeBoard('finance'),
      },
      {
        key: 'act-board-tech',
        group: 'actions' as const,
        label: `${t.command.actions.board}: ${t.chrome.boards.tech}`,
        meta: 'board tech',
        run: () => onChangeBoard('tech'),
      },
      {
        key: 'act-board-embodied',
        group: 'actions' as const,
        label: t.command.actions.embodied,
        meta: 'tech embodied robotics vla',
        run: () => onSelectEmbodied(),
      },
      {
        key: 'act-board-security',
        group: 'actions' as const,
        label: `${t.command.actions.board}: ${t.chrome.boards.security}`,
        meta: 'board security cve',
        run: () => onChangeBoard('security'),
      },
      {
        key: 'act-board-earth',
        group: 'actions' as const,
        label: `${t.command.actions.board}: ${t.chrome.boards.earth}`,
        meta: 'board earth quake hazard',
        run: () => onChangeBoard('earth'),
      },
      {
        key: 'act-observatory',
        group: 'actions' as const,
        label: t.command.actions.observatory,
        meta: 'letters inbox feeds watch',
        run: () => onOpenObservatory(),
      },
      {
        key: 'act-new',
        group: 'actions' as const,
        label: `${t.command.actions.newOnly} (${newCount})`,
        meta: 'new arrivals fomo',
        run: () => onFilterNew(),
      },
      ...(newCount > 0 ? [{
        key: 'act-mark-seen',
        group: 'actions' as const,
        label: `${t.command.actions.markBatchSeen} (${newCount})`,
        meta: 'seen clear triage shift+a',
        run: () => onMarkBatchSeen(),
      }] : []),
      {
        key: 'act-unread',
        group: 'actions' as const,
        label: t.command.actions.unreadOnly,
        meta: 'reading unread',
        run: () => onFilterUnread(),
      },
      {
        key: 'act-starred',
        group: 'actions' as const,
        label: t.command.actions.starredOnly,
        meta: 'reading starred',
        run: () => onFilterStarred(),
      },
      {
        key: 'act-layout',
        group: 'actions' as const,
        label: `${t.command.actions.layout}: ${layout === 'globe' ? t.layout.themes : t.layout.globe}`,
        meta: 'layout',
        run: () => onChangeLayout(layout === 'globe' ? 'themes' : 'globe'),
      },
      {
        key: 'act-spin',
        group: 'actions' as const,
        label: `${t.command.actions.toggleSpin} (${autoRotate ? 'ON' : 'OFF'})`,
        meta: 'spin rotate',
        run: () => onToggleSpin(),
      },
      {
        key: 'act-quality',
        group: 'actions' as const,
        label: `${t.command.actions.toggleQuality} (${quality === 'full' ? 'FULL' : 'LIGHT'})`,
        meta: 'quality perf',
        run: () => onToggleQuality(),
      },
      {
        key: 'act-motion',
        group: 'actions' as const,
        label: `${t.scene.motion} (${reducedMotion ? 'OFF' : 'ON'})`,
        meta: 'motion animation reduced',
        run: () => onToggleMotion(),
      },
      ...(failedSourceCount > 0 ? [{
        key: 'act-failed-sources',
        group: 'actions' as const,
        label: `${t.command.actions.failedSources} (${failedSourceCount})`,
        meta: 'sources error failed',
        run: () => onOpenSources('failed'),
      }] : []),
      {
        key: 'act-sources',
        group: 'actions' as const,
        label: t.command.actions.openSources,
        meta: 'sources',
        run: () => onOpenSources('all'),
      },
      {
        key: 'act-reset',
        group: 'actions' as const,
        label: t.command.actions.resetView,
        meta: 'reset',
        run: () => onResetView(),
      },
    ]).filter(item => match(item.label, item.meta));

    const regions: PaletteItem[] = ANCHOR_REGIONS
      .filter(region => match(
        region.id,
        regionName(region, locale),
        regionName(region, 'en'),
        regionName(region, 'zh-CN'),
      ))
      .slice(0, 6)
      .map(region => ({
        key: `reg-${region.id}`,
        group: 'regions',
        label: regionName(region, locale),
        meta: region.id,
        run: () => onSelectRegion(region.id),
      }));

    const dispatches: PaletteItem[] = [];
    for (const event of events) {
      const title = eventTitle(event, locale, contentLang);
      const sourceName = providerLabel(event.sources[0]?.name ?? event.sourceId, locale);
      const secIds = event.security?.identifiers?.join(' ') ?? '';
      if (!match(title, event.titleOriginal, sourceName, secIds, event.sourceId)) continue;
      dispatches.push({
        key: `evt-${event.id}`,
        group: 'dispatches',
        label: title,
        meta: secIds ? `${sourceName} · ${event.security!.identifiers![0]}` : sourceName,
        run: () => onSelectEvent(event.id),
      });
      if (dispatches.length >= 8) break;
    }

    return [...actions, ...regions, ...dispatches];
  }, [
    query,
    locale,
    contentLang,
    events,
    layout,
    autoRotate,
    quality,
    failedSourceCount,
    t,
    onChangeBoard,
    onSelectEmbodied,
    onChangeLayout,
    onToggleSpin,
    onToggleQuality,
    onOpenObservatory,
    onFilterUnread,
    onFilterStarred,
    onOpenSources,
    onResetView,
    onSelectRegion,
    onSelectEvent,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    listRef.current?.querySelector('.command-item.is-active')?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const execute = (item: PaletteItem | undefined) => {
    if (!item) return;
    onClose();
    item.run();
  };

  const onKeyDown = (event: ReactKeyboardEvent) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (items.length > 0) setActiveIndex(current => (current + 1) % items.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (items.length > 0) setActiveIndex(current => (current - 1 + items.length) % items.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      execute(items[activeIndex]);
    }
  };

  const groups: Array<{ id: PaletteItem['group']; label: string; rows: Array<{ item: PaletteItem; index: number }> }> = [];
  items.forEach((item, index) => {
    const last = groups[groups.length - 1];
    if (last && last.id === item.group) last.rows.push({ item, index });
    else groups.push({ id: item.group, label: t.command.groups[item.group], rows: [{ item, index }] });
  });

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="modal modal--command"
      aria-label={t.command.title}
      onCancel={event => {
        event.preventDefault();
        onClose();
      }}
      onClose={() => { if (!unmountingRef.current) onClose(); }}
      onClick={event => {
        const node = dialogRef.current;
        if (!node || event.target !== node) return;
        const rect = node.getBoundingClientRect();
        const inside = rect.top <= event.clientY && event.clientY <= rect.top + rect.height
          && rect.left <= event.clientX && event.clientX <= rect.left + rect.width;
        if (!inside) onClose();
      }}
    >
      <div className="command-head">
        <AnimatedIcon name="search" size={16} />
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={event => setQuery(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={t.command.placeholder}
          aria-label={t.command.placeholder}
        />
        <kbd>Esc</kbd>
      </div>
      <div className="command-list" ref={listRef} role="listbox" aria-label={t.command.title}>
        {groups.length === 0 ? (
          <p className="command-empty">{t.command.empty}</p>
        ) : (
          groups.map(group => (
            <div className="command-group" key={group.id}>
              <div className="command-group-label">{group.label}</div>
              {group.rows.map(({ item, index }) => (
                <button
                  key={item.key}
                  type="button"
                  role="option"
                  aria-selected={index === activeIndex}
                  className={`command-item${index === activeIndex ? ' is-active' : ''}`}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => execute(item)}
                >
                  <span className="command-item-label">{item.label}</span>
                  <span className="command-item-meta">{item.meta}</span>
                </button>
              ))}
            </div>
          ))
        )}
      </div>
    </dialog>
  );
}
