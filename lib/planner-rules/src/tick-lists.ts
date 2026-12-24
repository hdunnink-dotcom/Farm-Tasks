export type ListEvery = "week" | "month";
export const LIST_MAX_LINES = 60;

function daysOn(date: string, days: number): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

/** The week or month a list is on for a date: the Monday of the week, or the month as 2026-12. */
export function listPeriod(every: ListEvery, date: string): string {
  if (every === "month") return date.slice(0, 7);
  return daysOn(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));
}

/** The week or month before. */
export function periodBefore(every: ListEvery, period: string): string {
  return every === "week" ? daysOn(period, -7) : daysOn(`${period}-01`, -1).slice(0, 7);
}

export type ListLine = { id: string; text: string; addedOn: string };

/**
 * The lines after an edit. A line keeps its ticks when its text is the same,
 * or when it was reworded in its place.
 */
export function editLines(before: ListLine[], texts: string[], today: string, newId: () => string): ListLine[] {
  const wanted = texts.map((text) => text.trim()).filter(Boolean).slice(0, LIST_MAX_LINES);
  const left = new Map(before.map((line) => [line.id, line]));
  const take = (line: ListLine | undefined) => { if (line) left.delete(line.id); return line; };
  const same = wanted.map((text) => take([...left.values()].find((line) => line.text === text)));
  return wanted.map((text, index) => {
    const old = same[index] ?? take(before[index] && left.get(before[index]!.id));
    return old ? { ...old, text } : { id: newId(), text, addedOn: today };
  });
}
