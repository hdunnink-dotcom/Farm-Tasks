/** What a reminder on the phone asks the app to open: the jobs of today, or a day to finish. */
export type DayLink = { open: 'today' } | { open: 'finish'; date: string | null };

export function readDayLink(search: string): DayLink | null {
  const query = new URLSearchParams(search);
  if (query.get('day') === 'today') return { open: 'today' };
  if (query.get('day') !== 'finish') return null;
  const date = query.get('date') ?? '';
  return { open: 'finish', date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null };
}

/** So it does not open again when the page is loaded again. */
export function clearDayLink(): void {
  if (readDayLink(window.location.search)) window.history.replaceState(window.history.state, '', window.location.pathname);
}
