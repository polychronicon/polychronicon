import { kbd } from './platform';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isSave } from './useModal';

export type MenuItem =
  | {
      label: string; hint?: string; disabled?: boolean; danger?: boolean; checked?: boolean; note?: string; onSelect: () => void; testId?: string;
      /** `checked` is a choice of this kind, and a screen reader says whether it is ticked */
      role?: 'menuitemcheckbox' | 'menuitemradio';
      /** choosing it leaves the menu open */
      stays?: boolean;
      title?: string;
    }
  | { separator: true }
  | { header: string }
  | { title: string; row: { label: string; on?: boolean; onSelect: () => void }[] };

export interface MenuState {
  x: number;
  y: number;
  items: MenuItem[];
}

/**
 * A right-click style menu at screen position (x, y). Closes on outside click, Escape, scroll outside it or blur.
 * `back`: the keyboard, or a choice, closed it while it had the focus, so the focus can go back to where it came from.
 */
export function ContextMenu({
  x, y, items, onClose, anchor, focus, byKeyboard, label,
}: MenuState & {
  onClose: (back?: boolean) => void;
  /** a click on what matches this is left to it: the button that opens the menu closes it too */
  anchor?: string;
  /** the focus goes into the menu and follows the lit row, for the keyboard and screen readers; Tab closes it */
  focus?: boolean;
  /** it was opened with a key, so its first row is lit at once */
  byKeyboard?: boolean;
  label?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });
  const [active, setActive] = useState(-1);
  /** the arrow keys can scroll the menu under a mouse that rests; that must not choose the row there */
  const byKeys = useRef(false);
  const actionable = items.map((it, i) => ('onSelect' in it && !it.disabled ? i : -1)).filter((i) => i >= 0);
  const close = (back?: boolean) => onClose(back && !!ref.current?.contains(document.activeElement));

  useEffect(() => {
    if (!focus) return;
    if (byKeyboard) setActive(actionable[0] ?? -1);
    ref.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    // the menu of a button stays below it, and scrolls: the button, which closes it, is never under it
    setPos(anchor ? { x: Math.max(4, Math.min(x, window.innerWidth - r.width - 6)), y } : { x: Math.max(4, Math.min(x, window.innerWidth - r.width - 6)), y: Math.max(4, Math.min(y, window.innerHeight - r.height - 6)) });
  }, [x, y, items, anchor]); // suggestions for a misspelled word come in a moment later

  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (ref.current?.contains(e.target as Node) || (anchor && (e.target as Element).closest?.(anchor))) return;
      onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (focus && isSave(e)) return; // the menu stays open for long, and Ctrl+S works in it
      if (e.key === 'Escape') {
        e.preventDefault();
        close(true);
      } else if (focus && e.key === 'Tab') {
        close(true); // and the focus moves on from the button
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        byKeys.current = true;
        const idx = actionable.indexOf(active); // -1: no row is chosen yet, or the mouse is on a greyed-out one
        const n = e.key === 'ArrowDown' ? (idx + 1) % actionable.length : (idx > 0 ? idx : actionable.length) - 1;
        setActive(actionable[n] ?? -1);
      } else if (focus && (e.key === 'Home' || e.key === 'End')) {
        e.preventDefault();
        byKeys.current = true;
        setActive(actionable.at(e.key === 'Home' ? 0 : -1) ?? -1);
      } else if (e.key === 'Enter' && active >= 0) {
        e.preventDefault();
        const it = items[active];
        if ('onSelect' in it && !it.disabled) {
          if (!it.stays) close(true);
          it.onSelect();
        }
      }
      e.stopPropagation();
    };
    const blur = () => onClose();
    // a menu that is taller than the window scrolls
    const wheel = (e: WheelEvent) => {
      byKeys.current = false;
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('blur', blur);
    window.addEventListener('wheel', wheel, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('blur', blur);
      window.removeEventListener('wheel', wheel);
    };
  }, [onClose, active, actionable, items, anchor, focus]);

  useEffect(() => {
    const row = ref.current?.querySelector<HTMLElement>('.active');
    row?.scrollIntoView({ block: 'nearest' });
    if (focus) row?.focus({ preventScroll: true });
  }, [active, focus]);

  return (
    <div
      ref={ref}
      className="context-menu"
      style={{ left: pos.x, top: pos.y, ...(anchor && { maxHeight: `calc(100vh - ${y + 4}px)` }) }}
      onContextMenu={(e) => e.preventDefault()}
      role="menu"
      aria-label={label}
      tabIndex={focus ? -1 : undefined}
      data-testid="context-menu"
    >
      {items.map((it, i) => {
        if ('separator' in it) return <div key={i} className="cm-sep" role="separator" />;
        if ('header' in it) return <div key={i} className="cm-header">{it.header}</div>;
        if ('row' in it)
          return (
            <div key={i} className="cm-row">
              <span className="cm-row-title">{it.title}</span>
              <div className="cm-row-btns">
                {it.row.map((b) => (
                  <button
                    key={b.label}
                    className={b.on ? 'on' : ''}
                    onClick={() => {
                      onClose();
                      b.onSelect();
                    }}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            </div>
          );
        return (
          <button
            key={i}
            role={it.role ?? 'menuitem'}
            aria-checked={it.role ? !!it.checked : undefined}
            aria-current={(!it.role && it.checked) || undefined}
            title={it.title}
            className={`cm-item ${it.danger ? 'danger' : ''} ${active === i ? 'active' : ''}`}
            disabled={it.disabled}
            onPointerEnter={() => !byKeys.current && setActive(i)}
            onPointerMove={() => {
              byKeys.current = false;
              setActive(i);
            }}
            onClick={() => {
              if (!it.stays) close(true);
              it.onSelect();
            }}
            data-testid={it.testId}
          >
            <span>
              {it.checked !== undefined && <span className="cm-check" aria-hidden="true">{it.checked ? '✓' : ''}</span>}
              {it.label}
            </span>
            {it.note && <span className="cm-note">{it.note}</span>}
            {it.hint && <kbd>{kbd(it.hint)}</kbd>}
          </button>
        );
      })}
    </div>
  );
}
