// Timeline order: one order for entries that follow each other, branch, or are not connected at all.
// Used for scenes that go into a novel together, the entry lists and the Markdown export.
//
//   1. Connections decide first, also when they run through entries that are not asked for.
//   2. At a branch the writer puts the paths in order (`Choices`). A list cannot ask, so dates decide there.
//   3. Dates place what is not connected. Where they are equal or missing, a path is finished before the next starts.
//   4. What has no date, also not from a connection, comes last, in the order in which it was made.

import { earliestDownstream, type Graph, latestUpstream, reachable, topoOrder } from './graph';
import type { Project } from './model';
import { dayOfFn, graphOf } from './ops';

/** A place where the writer has to put paths in order. */
export interface Branch {
  /** names this branch in `Choices` */
  key: string;
  /** the scene before the branch; null when lines start separately and meet later */
  after: string | null;
  /** each path with the scenes that only it leads to: those until it meets another path or line */
  paths: { first: string; scenes: string[] }[];
}

/** For each branch: the first scene of each path, in the chosen order. */
export type Choices = Record<string, string[]>;

/** What the writer has said about a branch, each path by its first scene. */
export interface Answer {
  /** paths that are not named come after the others, in the order of the list */
  order: string[];
  leftOut: string[];
}

/** A branch as the writer sees it, with the paths in the order in which they are told. */
export interface Question {
  key: string;
  after: string | null;
  /** the writer's own order; empty when the paths have the order of the list */
  order: string[];
  /** `scenes`: what goes with the path when it is left out, or what went with it */
  paths: { first: string; scenes: string[]; leftOut: boolean }[];
}

const START = 'start:';

interface Among extends Graph {
  /** as `succs`, with the detours */
  leads: Map<string, string[]>;
}

/**
 * Which of `ids` directly follow which, with the entries between them skipped. Detours are left out: when S leads to A
 * and A to C, a connection straight from S to C adds nothing, and is not a branch.
 */
function graphAmong(p: Project, ids: string[]): Among {
  const all = graphOf(p);
  const rank = new Map(topoOrder(all).map((id, i) => [id, i]));
  // connections run in a circle only in a damaged file; skipping the one that runs back keeps every entry in the order
  const onward = (id: string) => all.succs.get(id)!.filter((n) => rank.get(n)! > rank.get(id)!);
  const wanted = new Set(ids);
  const g: Among = { ids: [...rank.keys()].filter((id) => wanted.has(id)), preds: new Map(), succs: new Map(), leads: new Map() };
  for (const id of g.ids) g.preds.set(id, []);
  // from the last entry back, so that what follows an entry is already known
  for (const id of [...g.ids].reverse()) {
    const seen = new Set(onward(id));
    for (const n of seen) if (!wanted.has(n)) for (const m of onward(n)) seen.add(m);
    const near = [...seen].filter((n) => wanted.has(n));
    const next = near.filter((n) => !near.some((o) => o !== n && reachable(g, o, n)));
    g.succs.set(id, next);
    g.leads.set(id, near);
    for (const n of next) g.preds.get(n)!.push(id);
  }
  return g;
}

/** The entries of `g` in groups that are connected with each other, in the order in which `ids` names them. */
function groupsOf(g: Graph, ids = g.ids): string[][] {
  const done = new Set<string>();
  const groups: string[][] = [];
  for (const start of ids) {
    if (done.has(start) || !g.succs.has(start)) continue;
    const group = new Set([start]);
    for (const id of group) for (const n of [...g.succs.get(id)!, ...g.preds.get(id)!]) group.add(n);
    for (const id of group) done.add(id);
    groups.push(g.ids.filter((id) => group.has(id)));
  }
  return groups;
}

/** `first`, and the scenes that only it leads to. The scene where it meets another path or line is not among them. */
function onlyThrough(g: Among, first: string): string[] {
  const from = (starts: string[]) => {
    const seen = new Set(starts);
    for (const id of seen) for (const n of g.leads.get(id)!) if (n !== first) seen.add(n);
    return seen;
  };
  const path = from([first]);
  const others = from(g.ids.filter((id) => id !== first && !g.preds.get(id)!.length));
  return g.ids.filter((id) => path.has(id) && !others.has(id));
}

/** One connected group with each path finished before the next one starts, and its first branch without an answer. */
function walk(g: Among, group: string[], choices: Choices): { order: string[]; open: Branch | null } {
  const waiting = new Map(group.map((id) => [id, g.preds.get(id)!.length]));
  const order: string[] = [];
  const stack: string[] = [];
  let open: Branch | null = null;
  const enter = (after: string | null, firsts: string[]) => {
    let paths = firsts;
    if (firsts.length > 1) {
      // Separate lines have no scene to be named after, and the name changes when one of them is left out. So any answer
      // about separate lines that holds all of these counts.
      const keys = after !== null ? [after] : Object.keys(choices).filter((k) => k.startsWith(START));
      const answer = keys.map((k) => choices[k]).find((c) => c && firsts.every((f) => c.includes(f)));
      if (answer) paths = [...firsts].sort((a, b) => answer.indexOf(a) - answer.indexOf(b));
      else open ??= { key: after ?? START + firsts[0], after, paths: firsts.map((first) => ({ first, scenes: onlyThrough(g, first) })) };
    }
    // The first path comes out of the stack first. A scene that also follows another path goes in once that is done.
    for (const id of [...paths].reverse()) if (waiting.get(id) === 0) stack.push(id);
  };
  enter(null, group.filter((id) => waiting.get(id) === 0));
  while (stack.length) {
    const id = stack.pop()!;
    const next = g.succs.get(id)!;
    order.push(id);
    for (const n of next) waiting.set(n, waiting.get(n)! - 1);
    enter(id, next);
  }
  return { order, open };
}

/**
 * `ids` in timeline order. With `choices`, each connected group keeps the order the writer chose and dates place the
 * groups; ask `nextBranch` first whether every branch has an answer. Without `choices`, dates decide between paths too.
 */
export function timelineOrder(p: Project, ids: string[], choices?: Choices): string[] {
  const g = graphAmong(p, ids);
  let follows = g.succs;
  if (choices) {
    follows = new Map(g.ids.map((id) => [id, []]));
    for (const group of groupsOf(g)) {
      const { order } = walk(g, group, choices);
      order.slice(1).forEach((id, i) => follows.get(order[i])!.push(id));
    }
  }
  const all = graphOf(p);
  const dayOf = dayOfFn(p);
  const place = new Map(ids.map((id, i) => [id, i]));
  const day = new Map(g.ids.map((id) => [id, (latestUpstream(all, id, dayOf) ?? earliestDownstream(all, id, dayOf))?.day ?? Infinity]));
  const waiting = new Map(g.ids.map((id) => [id, 0]));
  for (const next of follows.values()) for (const n of next) waiting.set(n, waiting.get(n)! + 1);
  /** entries that may come next, with the moment at which that became so */
  const ready = new Map(g.ids.filter((id) => !waiting.get(id)).map((id) => [id, 0]));
  // a time that can't be read, as a file made by hand can have, counts as the last
  const made = new Map(g.ids.map((id) => [id, Date.parse(p.entries[id].created)]));
  const madeAt = (id: string) => (Number.isNaN(made.get(id)!) ? Infinity : made.get(id)!);
  /** by date; then the entry that became ready last, which goes on with the path at hand; without a date, by when it was made; then as given */
  const before = (a: string, b: string) => {
    if (day.get(a) !== day.get(b)) return day.get(a)! < day.get(b)!;
    if (ready.get(a) !== ready.get(b)) return ready.get(a)! > ready.get(b)!;
    if (day.get(a) === Infinity && madeAt(a) !== madeAt(b)) return madeAt(a) < madeAt(b);
    return place.get(a)! < place.get(b)!;
  };
  const out: string[] = [];
  while (ready.size) {
    const id = [...ready.keys()].reduce((best, x) => (before(x, best) ? x : best));
    ready.delete(id);
    out.push(id);
    for (const n of follows.get(id)!) {
      waiting.set(n, waiting.get(n)! - 1);
      if (!waiting.get(n)) ready.set(n, out.length);
    }
  }
  return out;
}

function openBranch(g: Among, choices: Choices, ids = g.ids): Branch | null {
  for (const group of groupsOf(g, ids)) {
    const { open } = walk(g, group, choices);
    if (open) return open;
  }
  return null;
}

/**
 * The next branch among `ids` that has no answer in `choices`; null when there is none. To leave a path out, ask again
 * without its `scenes`.
 */
export const nextBranch = (p: Project, ids: string[], choices: Choices) => openBranch(graphAmong(p, ids), choices);

/**
 * Go through the branches among `ids`, which are in the order of the list, with the writer's answers by the key of the
 * question. Gives every question, the ids without the paths that are left out, and the choices for `timelineOrder`. A
 * branch without an answer has the order of the list.
 *
 * What goes with a path is worked out on everything that is ticked, before anything is left out. So the scenes from where
 * paths meet stay, also when all of those paths are left out. They then follow the scene before the branch, and can be a
 * path there themselves.
 */
export function settle(p: Project, ids: string[], answers: Record<string, Answer>): { ids: string[]; choices: Choices; questions: Question[] } {
  const choices: Choices = {};
  const questions: Question[] = [];
  const whole = graphAmong(p, ids);
  let g = whole;
  const own = (first: string) => onlyThrough(whole, first).filter((id) => g.succs.has(id));
  const place = (order: string[], first: string) => (order.includes(first) ? order.indexOf(first) : order.length + ids.indexOf(first));
  const answerTo = ({ key, after, paths }: Question): Answer => {
    // The key of lines that start separately depends on which are ticked, so the last answer that names one of them counts.
    const found =
      after !== null ? key : Object.keys(answers).reverse().find((k) => k.startsWith(START) && paths.some((x) => [...answers[k].order, ...answers[k].leftOut].includes(x.first)));
    return (found !== undefined && answers[found]) || { order: [], leftOut: [] };
  };
  for (let b = openBranch(g, choices, ids); b; b = openBranch(g, choices, ids)) {
    const { after } = b;
    const firsts = b.paths.map((x) => x.first);
    // Leaving a path out can bring the same branch back, with a path that goes on behind it. For lines that start
    // separately, the key can then be another one.
    let q = questions.find((x) => x.after === after && (after !== null || x.paths.some((y) => firsts.includes(y.first))));
    if (!q) questions.push((q = { key: b.key, after, order: [], paths: [] }));
    for (const first of firsts) if (!q.paths.some((x) => x.first === first)) q.paths.push({ first, scenes: [], leftOut: false });
    const { order, leftOut } = answerTo(q);
    const out = q.paths.filter((x) => leftOut.includes(x.first) && g.succs.has(x.first));
    for (const x of out) Object.assign(x, { leftOut: true, scenes: own(x.first) });
    if (out.length) {
      const gone = new Set(out.flatMap((x) => x.scenes));
      g = graphAmong(p, g.ids.filter((id) => !gone.has(id)));
    } else choices[b.key] = [...firsts].sort((x, y) => place(order, x) - place(order, y));
  }
  for (const q of questions) {
    // a path can also be gone because it was left out at another branch
    q.paths = q.paths.filter((x) => x.leftOut || g.succs.has(x.first));
    for (const x of q.paths) if (!x.leftOut) x.scenes = own(x.first);
    const { order } = answerTo(q);
    q.paths.sort((x, y) => place(order, x.first) - place(order, y.first));
    q.order = order.filter((first) => q.paths.some((x) => x.first === first));
  }
  // then a single path can be left, with nothing to decide about it
  return { ids: ids.filter((id) => g.succs.has(id)), choices, questions: questions.filter((q) => q.paths.length > 1 || q.paths.some((x) => x.leftOut)) };
}

/** `from`, and every entry of type Scene that its connections lead to, on all paths. Other types are passed through. */
export function follow(p: Project, from: string): string[] {
  const g = graphOf(p);
  const seen = new Set([from]);
  for (const id of seen) for (const n of g.succs.get(id) ?? []) seen.add(n);
  return [...seen].filter((id) => id === from || p.entries[id].type === 'scene');
}
