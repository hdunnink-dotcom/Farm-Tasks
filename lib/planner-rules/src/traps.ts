const OTHER_CATCH = "Something else";
const PREDATORS = ["Rat", "Mouse", "Stoat", "Weasel", "Ferret", "Hedgehog", "Possum", "Rabbit"];

/** Kinds of trap to pick from, with how often each is usually checked. Every trap can have its own number of days. */
export const TRAP_KINDS: Array<{ kind: string; everyDays: number; catches: string[] }> = [
  { kind: "Rat and stoat trap", everyDays: 14, catches: PREDATORS },
  // Resets itself, so it only needs a look now and then.
  { kind: "Goodnature trap", everyDays: 30, catches: PREDATORS },
  { kind: "Possum trap", everyDays: 14, catches: ["Possum", ...PREDATORS.filter((name) => name !== "Possum")] },
  { kind: "Codling moth trap", everyDays: 7, catches: ["Codling moth"] },
  { kind: "TPP trap", everyDays: 7, catches: ["TPP"] },
  { kind: "Wasp bait station", everyDays: 7, catches: ["Wasp"] },
  { kind: "Other trap", everyDays: 14, catches: PREDATORS },
];

/** What to pick from when something was caught, likeliest first. */
export function catchesFor(kind: string): string[] {
  return [...(TRAP_KINDS.find((item) => item.kind === kind)?.catches ?? PREDATORS), OTHER_CATCH];
}

type Check = { day: string; caught: string; count: number };

function daysOn(date: string, days: number): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

/** When a trap is to be checked next. A new one counts from the day it was set. */
export function trapState({ everyDays, setDay, checks }: { everyDays: number; setDay: string; checks: Check[] }, today: string): { due: boolean; dueDay: string; lastDay: string } {
  const lastDay = checks.reduce((last, { day }) => (day > last ? day : last), "");
  const dueDay = daysOn(lastDay || setDay, everyDays);
  return { due: today >= dueDay, dueDay, lastDay };
}

/** How many of each were caught from a day on, most first. */
export function catchCounts(checks: Check[], from: string): Array<[name: string, count: number]> {
  const counts = new Map<string, number>();
  for (const { day, caught, count } of checks) if (caught && day >= from) counts.set(caught, (counts.get(caught) ?? 0) + count);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
