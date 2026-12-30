// What stands in the files of a project and can't be shown: what belongs to an entry whose file is missing, and connections
// that would run in a circle. `links` and `manual` never hold it, because everything that reads those counts on both ends
// being there and on no circles. It goes back into the files where it stood, so it is there again when the file is.

import { inCircles } from './graph';
import type { Link, Project } from './model';

/** `after`: the ids of the shown items that stood before it in the file, in their order there */
export interface Put<T> {
  item: T;
  after: string[];
}

/** Take out of `all` what is not to be shown. */
export function putAside<T>(all: T[], show: (x: T) => boolean, idOf: (x: T) => string): { shown: T[]; aside: Put<T>[] } {
  const shown: T[] = [];
  const aside: Put<T>[] = [];
  for (const item of all) {
    if (show(item)) shown.push(item);
    else aside.push({ item, after: shown.map(idOf) });
  }
  return { shown, aside };
}

/** `shown` with all of `aside` back at its place: behind the nearest item before it that is still there, or first. So it always stands before what was added since. */
export function putBack<T>(shown: T[], aside: Put<T>[] = [], idOf: (x: T) => string): T[] {
  const all = [...shown];
  // the last one first, so that several at one place keep their order
  for (const { item, after } of [...aside].reverse()) {
    let at = -1;
    for (let i = after.length - 1; i >= 0 && at < 0; i--) at = all.findIndex((x) => idOf(x) === after[i]);
    all.splice(at + 1, 0, item);
  }
  return all;
}

/** Entries are there again, for example from the version history: what waited for them is shown, at its old place. What the app has for them now stays. */
export function bringBack(p: Project): Project {
  if (!p.aside) return p;
  const { links, manual, free, ...rest } = p.aside;
  const is = (id: string) => !!p.entries[id];
  const places = <T>(now: Record<string, T>, waits: Put<[string, T]>[] = []) => {
    const back = waits.filter(({ item: [id] }) => is(id) && !(id in now));
    return { all: Object.fromEntries(putBack(Object.entries(now), back, ([id]) => id)), waits: waits.filter(({ item: [id] }) => !is(id)) };
  };
  const between = (l: Link) => is(l.source) && is(l.target);
  const back = links.filter(({ item: l }) => between(l) && !p.links.some((x) => x.id === l.id || (x.source === l.source && x.target === l.target)));
  const all = putBack(p.links, back, (l) => l.id);
  const circles = inCircles(Object.keys(p.entries), all);
  const [byHand, freely] = [places(p.manual, manual), p.free && places(p.free, free)];
  const waits = links.filter(({ item: l }) => !between(l) || circles.has(l));
  return {
    ...p,
    links: all.filter((l) => !circles.has(l)),
    manual: byHand.all,
    ...(freely ? { free: freely.all } : {}),
    aside: { ...rest, links: waits, manual: byHand.waits, ...(freely?.waits.length ? { free: freely.waits } : {}) },
  };
}

/** One change to every connection, also to those that are set aside: for what gives an entry's connections to another one, or takes them away (null). */
export function changeLinks(p: Project, change: (l: Link) => Link | null): Project {
  const next = { ...p, links: p.links.flatMap((l) => change(l) ?? []) };
  if (p.aside)
    next.aside = {
      ...p.aside,
      links: p.aside.links.flatMap(({ item, after }) => {
        const l = change(item);
        return l ? { item: l, after } : [];
      }),
    };
  return next;
}
