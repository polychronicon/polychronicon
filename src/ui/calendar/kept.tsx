// What was typed in a field of the calendar editor and can't be used there: "ten" for a number, or a year that the calendar does not have. The
// field keeps it and says why, and the value from before counts. The editor holds these texts, because fields go away when another section opens.
// A file has no place for them, so leaving the editor asks first.

import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';

export interface KeptText {
  text: string;
  /** why it can't be used */
  why: string;
  /** which value counts instead */
  counts: string;
  /** opens the section with this field */
  go: () => void;
  /** not the text of one field: `why` says all of it */
  whole?: boolean;
}

/** under this name the steps of a new calendar say that something was typed in them */
export const STEPS = 'new steps';

interface Kept {
  /** by field: the place in the editor, and the name of the field there */
  texts: Record<string, KeptText>;
  keep: (id: string, text: KeptText | null) => void;
  /** rows without an id of their own are named by their number: `to` gives the new one, or null when the row goes */
  renumber: (rows: string, to: (row: number) => number | null) => void;
  forget: (gone: (id: string) => boolean) => void;
  /** what is on the screen */
  on: { fields: Set<string>; places: Set<string> };
}

export const KeptContext = createContext<Kept | null>(null);
const Place = createContext<{ path: string; go: () => void }>({ path: '', go: () => {} });

const without = <T,>(all: Record<string, T>, gone: (id: string) => boolean) => {
  const left = Object.entries(all).filter(([id]) => !gone(id));
  return left.length === Object.keys(all).length ? all : Object.fromEntries(left);
};

export function useKept(): Kept {
  const [texts, setTexts] = useState<Record<string, KeptText>>({});
  const on = useRef({ fields: new Set<string>(), places: new Set<string>() }).current;
  const forget = useCallback((gone: (id: string) => boolean) => setTexts((all) => without(all, gone)), []);
  const keep = useCallback((id: string, text: KeptText | null) => setTexts((all) => (text ? { ...all, [id]: text } : without(all, (x) => x === id))), []);
  const renumber = useCallback(
    (rows: string, to: (row: number) => number | null) =>
      setTexts((all) =>
        Object.fromEntries(
          Object.entries(all).flatMap(([id, text]) => {
            if (!id.startsWith(rows)) return [[id, text]];
            const [row, ...rest] = id.slice(rows.length).split(' ');
            const at = to(Number(row));
            return at === null ? [] : [[`${rows}${[at, ...rest].join(' ')}`, text]];
          }),
        ),
      ),
    [],
  );
  // a field that is gone while its section is open: its row was removed, or something else was chosen there
  // Which ones is decided here and not in the update: React can run an update later, when rows have other numbers.
  useEffect(() => {
    const gone = Object.keys(texts).filter((id) => !on.fields.has(id) && [...on.places].some((path) => id.startsWith(path)));
    if (gone.length) forget((id) => gone.includes(id));
  });
  return { texts, keep, renumber, on, forget };
}

export const KeptProvider = ({ kept, children }: { kept: Kept; children: ReactNode }) => <KeptContext.Provider value={kept}>{children}</KeptContext.Provider>;

/** A section of the editor. `go` opens it again. */
export function KeptIn({ path, go, children }: { path: string; go: () => void; children: ReactNode }) {
  const places = useContext(KeptContext)?.on.places;
  useEffect(() => {
    places?.add(path);
    return () => void places?.delete(path);
  }, [places, path]);
  return <Place.Provider value={{ path, go }}>{children}</Place.Provider>;
}

/** For lists of rows without an id: call these beside moving or removing one. `rows`: what the ids of their fields begin with, up to the number. */
export function useRows() {
  const kept = useContext(KeptContext);
  const { path } = useContext(Place);
  return {
    moved: (rows: string, from: number, to: number) => kept?.renumber(path + rows, (i) => (i === from ? to : from < i && i <= to ? i - 1 : to <= i && i < from ? i + 1 : i)),
    removed: (rows: string, row: number) => kept?.renumber(path + rows, (i) => (i === row ? null : i > row ? i - 1 : i)),
  };
}

let pressed = false;
window.addEventListener('pointerdown', () => (pressed = true), true);
for (const end of ['pointerup', 'pointercancel']) window.addEventListener(end, () => (pressed = false), true);

/** `text`, but not while a mouse button is down. A press on a button takes the focus from a field, and a line that comes up then moves the button away before the click. */
function useAfterPress(text: string): string {
  const [now, setNow] = useState(text);
  useEffect(() => {
    if (now === text) return;
    if (!pressed) return setNow(text);
    const up = () => window.setTimeout(() => setNow(text));
    window.addEventListener('pointerup', up);
    return () => window.removeEventListener('pointerup', up);
  }, [now, text]);
  return now;
}

/**
 * The text of a field. `shown` is that of the value that counts. `use` takes over what was typed, or returns why it can't.
 * `id`: its name in the section; null for a field that only chooses what to look at, which leaving does not ask about.
 */
export function useTyped(id: string | null, shown: string, use: (text: string) => string | null, plural = false) {
  const kept = useContext(KeptContext);
  const { path, go } = useContext(Place);
  const [typing, setTyping] = useState<string | null>(null);
  const [own, setOwn] = useState<KeptText | null>(null);
  const full = kept && id !== null ? path + id : null;
  const held = full ? kept!.texts[full] : own;
  const fields = kept?.on.fields;
  useEffect(() => {
    if (!full) return;
    fields!.add(full);
    return () => void fields!.delete(full);
  }, [fields, full]);
  const keep = (text: KeptText | null) => (full ? kept!.keep(full, text) : setOwn(text));
  const counts = shown ? `${shown.replace(/\s*\n\s*/g, ', ')} ${plural ? 'count' : 'counts'}.` : 'Nothing counts.';
  useEffect(() => {
    if (held && held.counts !== counts) keep({ ...held, counts }); // another field changed the value
  });
  const note = useAfterPress(held && typing === null ? `${held.why} ${held.counts}` : '');
  return {
    value: typing ?? held?.text ?? shown,
    onChange: (e: { target: { value: string } }) => setTyping(e.target.value),
    commit: () => {
      if (typing === null) return; // nothing was typed since the last time
      setTyping(null);
      const why = typing.trim() === shown.trim() ? null : use(typing);
      keep(why ? { text: typing, why, counts, go } : null);
    },
    note: note ? (
      <span className="error small cf-kept" data-testid="cf-kept">
        {note}
      </span>
    ) : null,
  };
}

/** Asks before texts that can't be saved are gone. */
export function AskKept({ list, say, onLeave, onBack }: { list: KeptText[]; say: string; onLeave: () => void; onBack: () => void }) {
  const one = list.length === 1;
  const whole = list.some((x) => x.whole);
  return (
    <div
      className="modal-backdrop"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        onBack();
      }}
    >
      <div className="modal" role="alertdialog" aria-label="Not saved" data-testid="kept-question">
        <div className="modal-title">{whole ? 'Something here can’t be saved' : one ? 'What is in one field can’t be saved' : `What is in ${list.length} fields can’t be saved`}</div>
        <ul className="kept-list">
          {list.slice(0, 6).map((x, i) => (
            <li key={i}>
              {x.why} {x.counts}
            </li>
          ))}
          {list.length > 6 && <li>And {list.length - 6} more.</li>}
        </ul>
        <p className="small muted">{whole ? 'It is gone when you go on.' : `A calendar has no place for ${one ? 'these words' : 'such words'}. They are gone when you go on.`}</p>
        <div className="modal-actions">
          <button onClick={onLeave} data-testid="kept-leave">
            {say}
          </button>
          <button
            className="primary"
            autoFocus
            onClick={() => {
              list[0].go();
              onBack();
            }}
            data-testid="kept-back"
          >
            {whole ? 'Back to the editor' : one ? 'Back to the field' : 'Back to the first'}
          </button>
        </div>
      </div>
    </div>
  );
}
