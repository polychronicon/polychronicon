import type { Tag } from '../model';
import type { CalSystem, ResolvedDate } from './system';

/** An entry's date as shown in the viewing calendar. Dates written in another calendar are
 *  converted; when that loses precision (a year in one calendar spans two in another) the
 *  label says "≈". When the viewing calendar wasn't in use, the date shows as written. So does one
 *  of which a part can't be read, in every calendar. */
export function dateLabel(sys: CalSystem, viewId: string | undefined, d: ResolvedDate): { text: string; title: string } {
  const view = sys.pick(viewId);
  const own = sys.def(d.calendar)?.name ?? '';
  if (d.asWritten) return { text: d.label, title: view === d.calendar ? d.label : `${d.label} (${own})` };
  if (view === d.calendar) return { text: d.label, title: d.others.length ? `${d.label} (${own})` : d.label };
  const shown = sys.format(view, d.day, d.precision, { chosen: d.others.find((o) => o.calendar === view)?.chosen?.id });
  if (shown === '—') return { text: d.label, title: `${d.label} — ${own}; ${sys.def(view)?.name} was not in use then` };
  const text = d.precision === 'day' ? shown : `≈ ${shown}`;
  return { text, title: `${text} — written as ${d.label} (${own})` };
}

/** The date of an entry for its card and for lists, also when it has no place because it can't be read. Null: it has none. */
export function shownDate(sys: CalSystem, viewId: string | undefined, tags: Tag[]): { text: string; title: string } | null {
  const { date, dates } = sys.resolve(tags);
  if (date) return dateLabel(sys, viewId, date);
  const text = dates.find((d) => d.written)?.written;
  return text ? { text, title: text } : null;
}
