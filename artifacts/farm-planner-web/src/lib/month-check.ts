import type { LeaveDay, MonthFlag } from '@workspace/api-client-react';

const DAY = new Intl.DateTimeFormat('en-NZ', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });

/** "Tue, 1 Dec" */
export function dayLabel(date: string): string {
  return DAY.format(new Date(`${date.slice(0, 10)}T00:00:00Z`));
}

const MONEY = new Intl.NumberFormat('en-NZ', { style: 'currency', currency: 'NZD' });
export const money = (amount: number | null): string => (amount === null ? '' : MONEY.format(amount));

export type FlagGroup = { memberId: string; memberName: string; flags: MonthFlag[] };

/** The points to check, per person. */
export function flagsByPerson(flags: MonthFlag[]): FlagGroup[] {
  const groups = new Map<string, FlagGroup>();
  for (const flag of flags) {
    const group = groups.get(flag.memberId) ?? { memberId: flag.memberId, memberName: flag.memberName, flags: [] };
    group.flags.push(flag);
    groups.set(flag.memberId, group);
  }
  return [...groups.values()];
}

export type LeaveRun = { memberId: string; memberName: string; kind: string; from: string; to: string; days: number; hours: number };

/** Leave of the same person and kind that follows on in the list, as one line. */
export function leaveRuns(days: LeaveDay[]): LeaveRun[] {
  const runs: LeaveRun[] = [];
  for (const day of [...days].sort((a, b) => a.memberName.localeCompare(b.memberName) || a.memberId.localeCompare(b.memberId) || a.date.localeCompare(b.date))) {
    const last = runs.at(-1);
    if (last && last.memberId === day.memberId && last.kind === day.kind && Date.parse(day.date) - Date.parse(last.to) <= 5 * 86_400_000) {
      Object.assign(last, { to: day.date, days: last.days + 1, hours: last.hours + day.hours });
    } else runs.push({ memberId: day.memberId, memberName: day.memberName, kind: day.kind, from: day.date, to: day.date, days: 1, hours: day.hours });
  }
  return runs;
}
