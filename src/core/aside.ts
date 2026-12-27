// What stands in the files of a project and can't be shown: what belongs to an entry whose file is missing, and connections
// that would run in a circle. `links` and `manual` never hold it, because everything that reads those counts on both ends
// being there and on no circles. It goes back into the files where it stood, so it is there again when the file is.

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
