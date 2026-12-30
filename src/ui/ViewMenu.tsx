// The View menu of the toolbar of the timeline: the choices of where the cards are placed, of the scale and of the time axis. It shows
// what is on, stays open while things are chosen, and closes with a jump to a scale. What has no effect now is grey, and says why.

import { useRef, useState } from 'react';
import { ContextMenu, type MenuItem } from './ContextMenu';

/** The button "View" and its menu. */
export function ViewMenu({ items }: { items: () => MenuItem[] }) {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState<{ x: number; y: number; byKeyboard: boolean } | null>(null);
  return (
    <>
      <button
        ref={button}
        className={open ? 'on-btn' : ''}
        aria-haspopup="menu"
        aria-expanded={!!open}
        title="Where the cards are placed, the scale and the time axis"
        data-testid="view-menu"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          // a click that a key made has no count of clicks
          setOpen(open ? null : { x: r.left, y: r.bottom + 4, byKeyboard: e.detail === 0 });
        }}
      >
        View ▾
      </button>
      {open && (
        <ContextMenu
          {...open}
          items={items()}
          label="View"
          focus
          anchor="[data-testid=view-menu]"
          onClose={(back) => {
            setOpen(null);
            if (back) button.current?.focus();
          }}
        />
      )}
    </>
  );
}
