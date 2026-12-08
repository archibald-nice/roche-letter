import { useCallback, useEffect, useId, useRef } from 'react';
import type { ContentLanguageMode } from './domain';
import { CONTENT_LANGUAGE_MODES, LOCALE_OPTIONS, messages } from './i18n';
import type { Locale } from './i18n';
import { AnimatedIcon } from './AnimatedIcon';

export function LanguageHub({
  locale,
  contentLang,
  open,
  onOpenChange,
  onLocaleChange,
  onContentLangChange,
}: {
  locale: Locale;
  contentLang: ContentLanguageMode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onLocaleChange: (locale: Locale) => void;
  onContentLangChange: (mode: ContentLanguageMode) => void;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const t = messages[locale];
  const translatedActive = contentLang !== 'original';

  const dismiss = useCallback((restoreFocus: boolean) => {
    onOpenChange(false);
    if (restoreFocus) trigger.current?.focus({ preventScroll: true });
  }, [onOpenChange]);

  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (root.current && !event.composedPath().includes(root.current)) dismiss(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      dismiss(true);
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [dismiss, open]);

  return (
    <div
      ref={root}
      className="lang-hub"
      data-open={open}
      onPointerDown={event => event.stopPropagation()}
    >
      <button
        ref={trigger}
        type="button"
        className="lang-hub-trigger"
        aria-label={t.locale.hubAria}
        data-tooltip={open ? undefined : t.locale.hubTip}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? `${id}-popover` : undefined}
        onClick={() => open ? dismiss(true) : onOpenChange(true)}
      >
        <AnimatedIcon name={locale === 'zh-CN' ? 'translateZh' : 'translate'} size={18} />
        {translatedActive && <span className="lang-hub-dot" aria-hidden="true" />}
      </button>

      {open && (
        <div
          id={`${id}-popover`}
          className="lang-hub-popover"
          role="dialog"
          aria-modal="false"
          aria-label={t.locale.hubAria}
          onKeyDown={event => event.stopPropagation()}
        >
          <div className="lang-hub-columns">
            <section className="lang-hub-col">
              <div className="lang-hub-col-head">
                <strong>{t.locale.uiColumnTitle}</strong>
                <small>{t.locale.uiColumnHint}</small>
              </div>
              <div className="lang-hub-list" role="listbox" aria-label={t.locale.switchLabel}>
                {LOCALE_OPTIONS.map(option => {
                  const selected = option.value === locale;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      data-value={option.value}
                      onClick={() => onLocaleChange(option.value)}
                    >
                      <span className="lang-hub-option-main">{option.label}</span>
                      <AnimatedIcon name="check" size={13} />
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="lang-hub-col">
              <div className="lang-hub-col-head">
                <strong>{t.locale.contentColumnTitle}</strong>
                <small>{t.locale.contentColumnHint}</small>
              </div>
              <div className="lang-hub-list" role="radiogroup" aria-label={t.locale.contentLangLabel}>
                {CONTENT_LANGUAGE_MODES.map(mode => {
                  const selected = mode === contentLang;
                  return (
                    <button
                      key={mode}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      data-content-lang={mode}
                      onClick={() => onContentLangChange(mode)}
                    >
                      <span className="lang-hub-option-stack">
                        <span className="lang-hub-option-main">{t.locale.contentLangModes[mode]}</span>
                        <small className="lang-hub-option-sub">{t.locale.contentLangHints[mode]}</small>
                      </span>
                      <AnimatedIcon name="check" size={13} />
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
