/** Public holidays for Nelson Tasman, on the day they are observed. */

const DAY = 86_400_000;
const at = (year: number, month: number, day: number) => Date.UTC(year, month - 1, day);
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);
const weekday = (time: number) => new Date(time).getUTCDay();

/** Set by law each year, from the Matariki Public Holiday Act. */
const MATARIKI: Readonly<Record<number, readonly [number, number]>> = {
  2025: [6, 20], 2026: [7, 10], 2027: [6, 25], 2028: [7, 14], 2029: [7, 6], 2030: [6, 21], 2031: [7, 11], 2032: [7, 2],
};

function easterSunday(year: number): number {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return at(year, Math.floor(n / 31), (n % 31) + 1);
}

/** Saturday and Sunday move to the Monday. */
function mondayised(time: number): number {
  return time + (weekday(time) === 6 ? 2 : weekday(time) === 0 ? 1 : 0) * DAY;
}

/** Two holidays in a row, each moved to the next free working day. */
function pair(first: number): [number, number] {
  const second = first + DAY;
  const day = weekday(first);
  if (day === 5) return [first, first + 3 * DAY];
  if (day === 6) return [first + 2 * DAY, first + 3 * DAY];
  // The Sunday one moves past the Monday one.
  if (day === 0) return [first + 2 * DAY, first + DAY];
  return [first, second];
}

function nthMonday(year: number, month: number, nth: number): number {
  const first = at(year, month, 1);
  return first + (((8 - weekday(first)) % 7) + (nth - 1) * 7) * DAY;
}

/** The Monday nearest to 1 February. */
function nelsonAnniversary(year: number): number {
  const first = at(year, 2, 1);
  const sinceMonday = (weekday(first) + 6) % 7;
  return first + (sinceMonday <= 3 ? -sinceMonday : 7 - sinceMonday) * DAY;
}

/** Each observed date with its name. */
export function publicHolidays(year: number): Record<string, string> {
  const [newYear, afterNewYear] = pair(at(year, 1, 1));
  const [christmas, boxing] = pair(at(year, 12, 25));
  const easter = easterSunday(year);
  const matariki = MATARIKI[year];
  const holidays: Array<[number, string]> = [
    [newYear, "New Year's Day"],
    [afterNewYear, "Day after New Year's Day"],
    [nelsonAnniversary(year), "Nelson Anniversary Day"],
    [mondayised(at(year, 2, 6)), "Waitangi Day"],
    [easter - 2 * DAY, "Good Friday"],
    [easter + DAY, "Easter Monday"],
    [mondayised(at(year, 4, 25)), "Anzac Day"],
    [nthMonday(year, 6, 1), "King's Birthday"],
    ...(matariki ? [[at(year, ...matariki), "Matariki"] satisfies [number, string]] : []),
    [nthMonday(year, 10, 4), "Labour Day"],
    [christmas, "Christmas Day"],
    [boxing, "Boxing Day"],
  ];
  return Object.fromEntries(holidays.map(([time, name]) => [iso(time), name]));
}

/** The name of the public holiday on a day, or "". */
export function publicHoliday(date: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? publicHolidays(Number(date.slice(0, 4)))[date] ?? "" : "";
}
