import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../Icons.js';

const COMPACT_QUERY = '(max-width: 860px)';

export function FilterOptions({
  children,
  active,
  label,
}: {
  children: ReactNode;
  active: number;
  label?: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const media = matchMedia(COMPACT_QUERY);
    const changed = () => {
      const focus = document.activeElement;
      if (media.matches && focus instanceof Node && root.current?.contains(focus))
        trigger.current?.focus();
      if (!media.matches && focus === trigger.current)
        root.current?.querySelector('select')?.focus();
      setOpen(false);
    };
    media.addEventListener('change', changed);
    return () => media.removeEventListener('change', changed);
  }, []);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    const escapeKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return;
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escapeKey);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escapeKey);
    };
  }, [open]);
  return (
    <div ref={root} className="browse-filter-options">
      <button
        type="button"
        ref={trigger}
        className="browse-filter-trigger"
        aria-expanded={open}
        aria-controls="browse-options"
        onClick={() => setOpen(!open)}
      >
        <Icon name="filter" />
        <span className="browse-filter-label">{label ?? t('browse.filters')}</span>
        {active > 0 && <span className="filter-count">{active}</span>}
      </button>
      <div
        id="browse-options"
        data-search-blocker={open || undefined}
        className={`browse-options${open ? ' is-open' : ''}`}
      >
        {children}
      </div>
    </div>
  );
}
