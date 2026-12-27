// Linked phrases in the text: the shared actions, the entry picker and the hover card.

import { type Editor, EditorContent, useEditor } from "@tiptap/react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { matchEntries } from "../../core/links";
import { docToMarkdown, markdownToDoc } from "../../core/markdown";
import {
  ENTRY_TYPES,
  type Entry,
  type EntryType,
  type Project,
} from "../../core/model";
import { kbd } from "../platform";
import { TitleField } from "../TitleField";
import { editorExtensions } from "./extensions";

export interface LinkApi {
  project: Project;
  /** a new entry with this title; returns its id */
  createEntry: (title: string, type: EntryType) => string | null;
  /** open in the writing view; `beside` puts it in another pane */
  openEntry: (id: string, opts?: { beside?: boolean }) => void;
  changeBody: (id: string, md: string) => void;
  rename: (id: string, title: string) => void;
  findOnTimeline: (id: string) => void;
  /** short date text for a card, or '' */
  dateOf: (id: string) => string;
  /** whether an entry's text may only be read in a card, because the novel page has it open */
  textLocked?: (id: string) => boolean;
  /** register a function that passes typed text on at once, and what that text is; returns how to take it back (see useHandOver) */
  onHandOver: (fn: () => void, what: () => string) => () => void;
  /** `fn` passes text on. An error in it counts as a save that failed. With `words`, the editor goes away after this: they are kept when it fails. */
  pass: (fn: () => void, what: string, words?: () => string) => void;
  /** register a function that takes over the texts of entries for which the writer chose another version (see useReplaced) */
  onReplaced: (fn: (p: Project, ids: string[]) => void) => () => void;
}

export const LinkContext = createContext<LinkApi | null>(null);
export const useLinks = () => useContext(LinkContext);

/**
 * Editors wait a moment before they pass typed text on. `fn` is called when it is needed at once: before a save, before closing and before another view opens.
 * It may end with an error, and then has to keep the text for the next time: until that works, the save counts as failed. `what`: the text, for that message.
 * Returns `pass`: the editor goes through it when it passes its text on by itself.
 */
export function useHandOver(fn: () => void, what: string) {
  const links = useLinks();
  const live = useRef({ fn, what, links });
  live.current = { fn, what, links };
  const register = links?.onHandOver;
  useEffect(() => register?.(() => live.current.fn(), () => live.current.what), [register]);
  return useCallback((fn: () => void, words?: () => string) => {
    const { links, what } = live.current;
    if (links) links.pass(fn, what, words);
    else fn();
  }, []);
}

/** For an editor that does not follow the texts in the project by itself: `fn` gets the project with the versions that the writer chose, and their ids. */
export function useReplaced(fn: (p: Project, ids: string[]) => void) {
  const register = useLinks()?.onReplaced;
  const live = useRef(fn);
  live.current = fn;
  useEffect(() => register?.((p, ids) => live.current(p, ids)), [register]);
}

/** what is left of a text that can't be written as Markdown */
export const wordsOnly = (editor: Editor) => editor.state.doc.textBetween(0, editor.state.doc.content.size, "\n\n", " ");

export const typeLabel = (t: string) =>
  ENTRY_TYPES.find((x) => x.id === t)?.label ?? t;

// ---- picking an entry ------------------------------------------------------

interface PickerProps {
  x: number;
  y: number;
  project: Project;
  initial: string;
  exclude?: string;
  onPick: (id: string) => void;
  /** offer "New <type> entry" for the typed text */
  onCreate?: (title: string, type: EntryType) => void;
  onClose: () => void;
}

/** A small search box listing entries; Enter picks the highlighted one. */
export function EntryPicker({
  x,
  y,
  project,
  initial,
  exclude,
  onPick,
  onCreate,
  onClose,
}: PickerProps) {
  const [q, setQ] = useState(initial);
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });
  /** a key can scroll or change the list under a mouse that rests; that must not choose the row there */
  const byKeys = useRef(false);

  const results = useMemo(() => {
    const all = Object.values(project.entries).filter((e) => e.id !== exclude);
    const query = q.trim().toLowerCase();
    if (!query)
      return all.sort((a, b) => a.title.localeCompare(b.title)).slice(0, 40);
    const best = matchEntries(project, q, { exclude, limit: 6 }).map(
      (m) => project.entries[m.id],
    );
    const seen = new Set(best.map((e) => e.id));
    const rest = all
      .filter(
        (e) =>
          !seen.has(e.id) &&
          (e.title.toLowerCase().includes(query) ||
            e.tags.some(
              (t) =>
                t.type === "alias" && t.value.toLowerCase().includes(query),
            )),
      )
      .sort((a, b) => a.title.localeCompare(b.title));
    return [...best, ...rest].slice(0, 40);
  }, [project, q, exclude]);

  const creating = onCreate && q.trim() ? ENTRY_TYPES.map((t) => t.id) : [];
  const count = results.length + creating.length;

  useLayoutEffect(() => {
    const r = ref.current?.getBoundingClientRect();
    if (r)
      setPos({
        x: Math.max(4, Math.min(x, window.innerWidth - r.width - 6)),
        y: Math.max(4, Math.min(y, window.innerHeight - r.height - 6)),
      });
  }, [x, y]);
  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    window.addEventListener("pointerdown", down, true);
    return () => window.removeEventListener("pointerdown", down, true);
  }, [onClose]);
  useEffect(() => setActive(0), [q]);
  useEffect(() => {
    ref.current?.querySelector(".active")?.scrollIntoView({ block: "nearest" });
  }, [active, q]);

  const underMouse = (i: number) => ({
    onMouseEnter: () => !byKeys.current && setActive(i),
    onMouseMove: () => {
      byKeys.current = false;
      setActive(i);
    },
  });

  const choose = (i: number) => {
    if (i < results.length) onPick(results[i].id);
    else if (onCreate) onCreate(q.trim(), creating[i - results.length]);
  };

  return (
    <div
      ref={ref}
      className="entry-picker"
      style={{ left: pos.x, top: pos.y }}
      data-testid="entry-picker"
    >
      <input
        autoFocus
        value={q}
        placeholder="Find an entry…"
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          byKeys.current = true;
          if (e.key === "Escape") {
            e.preventDefault();
            onClose();
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(count - 1, a + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(0, a - 1));
          } else if (e.key === "Enter") {
            e.preventDefault();
            if (count) choose(active);
          }
        }}
        data-testid="entry-picker-input"
      />
      <div
        className="entry-picker-list"
        onWheel={() => (byKeys.current = false)}
      >
        {results.map((e, i) => (
          <button
            key={e.id}
            className={i === active ? "active" : ""}
            {...underMouse(i)}
            onClick={() => choose(i)}
            data-testid="entry-picker-item"
          >
            <span className="title">{e.title || "Untitled"}</span>
            <span className="muted">{typeLabel(e.type)}</span>
          </button>
        ))}
        {!results.length && (
          <div className="muted empty">No entry by that name.</div>
        )}
        {creating.map((t, k) => (
          <button
            key={t}
            className={`create ${results.length + k === active ? "active" : ""}`}
            {...underMouse(results.length + k)}
            onClick={() => choose(results.length + k)}
            data-testid={`entry-picker-create-${t}`}
          >
            New {typeLabel(t)} entry “{q.trim()}”
          </button>
        ))}
      </div>
    </div>
  );
}

// ---- the card shown for a linked phrase -------------------------------------

/** An entry's text in a small editor; read-only until the card is pinned. */
function CardBody({
  entry,
  editable,
  onChange,
}: {
  entry: Entry;
  editable: boolean;
  onChange: (md: string) => void;
}) {
  const last = useRef(entry.body);
  const timer = useRef<number | null>(null);
  const live = useRef(onChange);
  live.current = onChange;
  const flush = (md: string) => {
    if (md !== last.current) {
      last.current = md;
      live.current(md);
    }
  };
  const handOver = (ed: Editor | null) => {
    if (!timer.current || !ed || ed.isDestroyed) return;
    const md = docToMarkdown(ed.state.doc); // after an error the text is still due
    window.clearTimeout(timer.current);
    timer.current = null;
    flush(md);
  };
  const editor = useEditor(
    {
      extensions: editorExtensions(),
      content: markdownToDoc(entry.body).toJSON(),
      editable,
      immediatelyRender: true,
      shouldRerenderOnTransaction: false,
      editorProps: {
        attributes: {
          class: "prose card-prose",
          spellcheck: "true",
          "data-testid": "card-editor",
        },
      },
      onUpdate: ({ editor: ed }) => {
        if (timer.current) window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => pass(() => handOver(ed)), 250);
      },
      onBlur: ({ editor: ed }) => pass(() => handOver(ed)),
    },
    [entry.id],
  );
  useEffect(() => {
    editor?.setEditable(editable);
  }, [editor, editable]);
  const pass = useHandOver(() => handOver(editor), `“${entry.title || "Untitled"}”`);
  useEffect(
    () => () => pass(() => handOver(editor), () => wordsOnly(editor!)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editor],
  );
  // edits from elsewhere
  useEffect(() => {
    if (
      !editor ||
      editor.isDestroyed ||
      entry.body === last.current ||
      timer.current
    )
      return;
    last.current = entry.body;
    editor.commands.setContent(markdownToDoc(entry.body).toJSON(), {
      emitUpdate: false,
    });
  }, [entry.body, editor]);
  return <EditorContent editor={editor} />;
}

export interface CardState {
  id: string;
  /** the linked phrase on screen */
  rect: DOMRect;
  pinned: boolean;
}

interface CardProps {
  card: CardState;
  onPin: () => void;
  onClose: () => void;
  onUnlink?: () => void;
  onHover: (inside: boolean) => void;
}

export function EntryCard({
  card,
  onPin,
  onClose,
  onUnlink,
  onHover,
}: CardProps) {
  const api = useLinks();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const entry = api?.project.entries[card.id];

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const below = card.rect.bottom + 6;
    const top =
      below + r.height > window.innerHeight - 6
        ? Math.max(6, card.rect.top - r.height - 6)
        : below;
    setPos({
      left: Math.max(
        6,
        Math.min(card.rect.left, window.innerWidth - r.width - 6),
      ),
      top,
    });
  }, [card.rect, card.pinned, entry?.id]);

  useEffect(() => {
    if (!card.pinned) return;
    const down = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (!ref.current?.contains(t) && !t.closest?.(".context-menu")) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("keydown", key);
    };
  }, [card.pinned, onClose]);

  if (!api) return null;
  const date = entry ? api.dateOf(entry.id) : "";
  const locked = !!entry && !!api.textLocked?.(entry.id);
  return createPortal(
    <div
      ref={ref}
      className={`entry-card ${card.pinned ? "pinned" : ""}`}
      style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: 0 }}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      onPointerDown={() => !card.pinned && onPin()}
      data-testid="entry-card"
    >
      {!entry ? (
        <>
          <div className="entry-card-head">
            <strong>Missing entry</strong>
          </div>
          <p className="muted">The entry this phrase linked to was deleted.</p>
          {onUnlink && (
            <div className="entry-card-actions">
              <button onClick={onUnlink}>Remove link</button>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="entry-card-head">
            {card.pinned ? (
              <TitleField
                className="entry-card-title"
                value={entry.title}
                onRename={(title) => api.rename(entry.id, title)}
                data-testid="card-title"
              />
            ) : (
              <strong className="entry-card-title">
                {entry.title || "Untitled"}
              </strong>
            )}
            <span className="muted">
              {typeLabel(entry.type)}
              {date ? ` · ${date}` : ""}
            </span>
          </div>
          <div className="entry-card-body">
            {!card.pinned && !entry.body.trim() ? (
              <p className="muted">
                Nothing written yet.{locked ? "" : " Click to write."}
              </p>
            ) : (
              <CardBody
                entry={entry}
                editable={card.pinned && !locked}
                onChange={(md) => api.changeBody(entry.id, md)}
              />
            )}
          </div>
          {card.pinned && locked && (
            <p className="entry-card-hint muted" data-testid="card-locked">
              While this novel is open, the text of its scenes is changed on the
              page, not here.
            </p>
          )}
          {card.pinned && (
            <div className="entry-card-actions">
              <button
                onClick={() => (
                  api.openEntry(entry.id, { beside: true }),
                  onClose()
                )}
                data-testid="card-open-beside"
              >
                Open beside
              </button>
              <button
                onClick={() => (api.openEntry(entry.id), onClose())}
                data-testid="card-open"
              >
                Open
              </button>
              {!entry.hidden && (
                <button
                  onClick={() => (api.findOnTimeline(entry.id), onClose())}
                >
                  Find on timeline
                </button>
              )}
              {onUnlink && (
                <button
                  className="ghost"
                  onClick={onUnlink}
                  data-testid="card-unlink"
                >
                  Remove link
                </button>
              )}
              <span className="grow" />
              <button className="ghost" onClick={onClose} aria-label="Close">
                ×
              </button>
            </div>
          )}
          {!card.pinned && (
            <div className="entry-card-hint muted">
              Click to {locked ? "keep it open" : "edit"} · {kbd("Ctrl")}+click
              the phrase to open it beside
            </div>
          )}
        </>
      )}
    </div>,
    document.body,
  );
}
