import { type RefObject, useEffect, useRef } from 'react';

/** the windows that are open, the last one on top */
const open: RefObject<HTMLElement | null>[] = [];

/**
 * For a window drawn beside the app (createPortal to the body): while it is open, nothing behind it can be used, by mouse
 * or by keys, except saving. That goes for another such window too, because a question about files can come up over any of them.
 * `onEscape`: Escape was pressed while the focus was not in the window.
 */
export function useModal(ref: RefObject<HTMLElement | null>, { onEscape, onClosed }: { onEscape?: () => void; onClosed?: () => void } = {}) {
  const live = useRef({ onEscape, onClosed });
  live.current = { onEscape, onClosed };
  useEffect(() => {
    open.push(ref);
    const behind = [...document.body.children].filter((el): el is HTMLElement => el instanceof HTMLElement && !el.contains(ref.current) && !el.inert);
    for (const el of behind) el.inert = true;
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (open.at(-1) !== ref || isSave(e) || e.altKey || e.key === 'Tab' || ref.current?.contains(e.target as Node)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') live.current.onEscape?.();
    };
    window.addEventListener('keydown', key, true);
    return () => {
      open.splice(open.indexOf(ref), 1);
      for (const el of behind) el.inert = false;
      window.removeEventListener('keydown', key, true);
      live.current.onClosed?.(); // what is behind can take the focus only now
    };
  }, [ref]);
}

/** Ctrl+S, which works in every window */
export const isSave = (e: { ctrlKey: boolean; metaKey: boolean; key: string }) => (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's';
