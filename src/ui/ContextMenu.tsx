import { kbd } from './platform';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export type MenuItem =
  | { label: string; hint?: string; disabled?: boolean; danger?: boolean; checked?: boolean; note?: string; onSelect: () => void; testId?: string }
  | { separator: true }
  | { header: string }
  | { title: string; row: { label: string; on?: boolean; onSelect: () => void }[] };

export interface MenuState {
  x: number;
  y: number;
  items: MenuItem[];
}

/** A right-click style menu at screen position (x, y). Closes on outside click, Escape, scroll outside it or blur. */
export function ContextMenu({ x, y, items, onClose }: MenuState & { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });
  const [active, setActive] = useState(-1);
  /** the arrow keys can scroll the menu under a mouse that rests; that must not choose the row there */
  const byKeys = useRef(false);
  const actionable = items.map((it, i) => ('onSelect' in it && !it.disabled ? i : -1)).filter((i) => i >= 0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({ x: Math.max(4, Math.min(x, window.innerWidth - r.width - 6)), y: Math.max(4, Math.min(y, window.innerHeight - r.height - 6)) });
  }, [x, y, items]); // suggestions for a misspelled word come in a moment later

  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        byKeys.current = true;
        const idx = actionable.indexOf(active); // -1: no row is chosen yet, or the mouse is on a greyed-out one
        const n = e.key === 'ArrowDown' ? (idx + 1) % actionable.length : (idx > 0 ? idx : actionable.length) - 1;
        setActive(actionable[n] ?? -1);
      } else if (e.key === 'Enter' && active >= 0) {
        e.preventDefault();
        const it = items[active];
        if ('onSelect' in it && !it.disabled) {
          onClose();
          it.onSelect();
        }
      }
      e.stopPropagation();
    };
    const close = () => onClose();
    // a menu that is taller than the window scrolls
    const wheel = (e: WheelEvent) => {
      byKeys.current = false;
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('blur', close);
    window.addEventListener('wheel', wheel, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('blur', close);
      window.removeEventListener('wheel', wheel);
    };
  }, [onClose, active, actionable, items]);

  useEffect(() => {
    ref.current?.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  return (
    <div
      ref={ref}
      className="context-menu"
      style={{ left: pos.x, top: pos.y }}
      onContextMenu={(e) => e.preventDefault()}
      role="menu"
      data-testid="context-menu"
    >
      {items.map((it, i) => {
        if ('separator' in it) return <div key={i} className="cm-sep" />;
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
            role="menuitem"
            aria-current={it.checked || undefined}
            className={`cm-item ${it.danger ? 'danger' : ''} ${active === i ? 'active' : ''}`}
            disabled={it.disabled}
            onPointerEnter={() => !byKeys.current && setActive(i)}
            onPointerMove={() => {
              byKeys.current = false;
              setActive(i);
            }}
            onClick={() => {
              onClose();
              it.onSelect();
            }}
            data-testid={it.testId}
          >
            <span>
              {it.checked !== undefined && <span className="cm-check">{it.checked ? '✓' : ''}</span>}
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
