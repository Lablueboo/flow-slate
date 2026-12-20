import { type RefObject, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

type Entry = { id: string; name: string };
export function QuickJump({
  items,
  total,
  list,
}: {
  items: Entry[];
  total: number;
  list: RefObject<HTMLDivElement | null>;
}) {
  const { t } = useTranslation();
  const rail = useRef<HTMLElement>(null);
  const [current, setCurrent] = useState('');
  const focusedId = useRef<string | undefined>(undefined);
  const pending = useRef<{ id: string; top: number } | null>(null);
  const finish = useRef<() => void>(() => {});
  const clearArrival = useRef<() => void>(() => {});
  const enabled = total >= 12 && items.length > 0;
  useEffect(() => {
    const element = list.current;
    if (!element) return;
    let frame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const visibleIds = new Set(items.map((item) => item.id));
    const rows = () =>
      Array.from(element.querySelectorAll<HTMLElement>('[data-browse-id]')).filter((row) =>
        visibleIds.has(row.dataset.browseId ?? ''),
      );
    const clear = () => {
      clearTimeout(timer);
      for (const row of rows()) row.removeAttribute('data-jump-arrival');
    };
    clearArrival.current = clear;
    const measure = () => {
      frame = 0;
      const bounds = element.getBoundingClientRect();
      if (!bounds.width || !bounds.height) {
        setCurrent('');
        return;
      }
      const visible = rows().find((row) => row.getBoundingClientRect().bottom >= bounds.top + 24);
      setCurrent(visible?.dataset.browseId ?? '');
    };
    const scroll = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    const settle = () => {
      const target = pending.current;
      if (!target || Math.abs(element.scrollTop - target.top) > 2) return;
      pending.current = null;
      const row = rows().find((item) => item.dataset.browseId === target.id);
      if (!row) return;
      clear();
      row.dataset.jumpArrival = 'true';
      timer = setTimeout(clear, 900);
      measure();
    };
    finish.current = settle;
    const cancel = () => {
      pending.current = null;
      element.scrollTo({ top: element.scrollTop, behavior: 'instant' });
      clear();
    };
    const key = (event: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(event.key))
        cancel();
    };
    const activeAtSetup = document.activeElement;
    if (activeAtSetup instanceof HTMLElement && rail.current?.contains(activeAtSetup))
      focusedId.current = activeAtSetup.dataset.jumpTarget;
    const rememberFocus = (event: FocusEvent) => {
      focusedId.current =
        event.target instanceof HTMLElement && rail.current?.contains(event.target)
          ? event.target.dataset.jumpTarget
          : undefined;
    };
    const outsidePointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !rail.current?.contains(event.target))
        focusedId.current = undefined;
    };
    const media = matchMedia('(min-width: 1024px)');
    const breakpoint = () => {
      cancel();
      const active = document.activeElement;
      if (
        (!media.matches || !enabled) &&
        focusedId.current &&
        (active === document.body || (active && rail.current?.contains(active)))
      ) {
        rows()
          .find((row) => row.dataset.browseId === focusedId.current)
          ?.querySelector<HTMLAnchorElement>('a')
          ?.focus({ preventScroll: true });
        focusedId.current = undefined;
      }
    };
    breakpoint();
    element.addEventListener('scroll', scroll, { passive: true });
    element.addEventListener('scrollend', settle);
    element.addEventListener('wheel', cancel, { passive: true });
    element.addEventListener('touchstart', cancel, { passive: true });
    element.addEventListener('pointerdown', cancel);
    document.addEventListener('keydown', key);
    document.addEventListener('focusin', rememberFocus);
    document.addEventListener('pointerdown', outsidePointer);
    media.addEventListener('change', breakpoint);
    const resize = new ResizeObserver(() => {
      cancel();
      scroll();
    });
    resize.observe(element);
    if (element.firstElementChild) resize.observe(element.firstElementChild);
    measure();
    return () => {
      cancel();
      cancelAnimationFrame(frame);
      resize.disconnect();
      element.removeEventListener('scroll', scroll);
      element.removeEventListener('scrollend', settle);
      element.removeEventListener('wheel', cancel);
      element.removeEventListener('touchstart', cancel);
      element.removeEventListener('pointerdown', cancel);
      document.removeEventListener('keydown', key);
      document.removeEventListener('focusin', rememberFocus);
      document.removeEventListener('pointerdown', outsidePointer);
      media.removeEventListener('change', breakpoint);
      clearArrival.current = () => {};
      finish.current = () => {};
    };
  }, [items, list, enabled]);
  function jump(id: string) {
    const element = list.current;
    const row = Array.from(element?.querySelectorAll<HTMLElement>('[data-browse-id]') ?? []).find(
      (item) => item.dataset.browseId === id,
    );
    if (!element || !row) return;
    clearArrival.current();
    const bounds = element.getBoundingClientRect();
    const target = row.getBoundingClientRect();
    const top = Math.max(
      0,
      Math.min(
        element.scrollHeight - element.clientHeight,
        element.scrollTop +
          target.top -
          bounds.top -
          Math.max(0, (bounds.height - target.height) / 2),
      ),
    );
    const instant = matchMedia('(prefers-reduced-motion: reduce)').matches;
    pending.current = { id, top };
    setCurrent(id);
    element.scrollTo({ top, behavior: instant ? 'instant' : 'smooth' });
    // No-motion jumps do not necessarily dispatch a native scrollend event.
    if (instant || Math.abs(element.scrollTop - top) <= 2) finish.current();
  }
  const totals = new Map<string, number>();
  const occurrences = new Map<string, number>();
  for (const item of items) totals.set(item.name, (totals.get(item.name) ?? 0) + 1);
  return (
    <nav ref={rail} className="quick-jump" aria-label={t('browse.quickJump')} hidden={!enabled}>
      {items.map((item) => {
        const occurrence = (occurrences.get(item.name) ?? 0) + 1;
        occurrences.set(item.name, occurrence);
        const count = totals.get(item.name) ?? 1;
        return (
          <button
            type="button"
            key={item.id}
            data-jump-target={item.id}
            title={item.name}
            aria-current={current === item.id ? 'true' : undefined}
            aria-label={t(count > 1 ? 'browse.jumpDuplicate' : 'browse.jump', {
              name: item.name,
              occurrence,
              count,
            })}
            onClick={() => jump(item.id)}
          >
            {item.name}
          </button>
        );
      })}
    </nav>
  );
}
