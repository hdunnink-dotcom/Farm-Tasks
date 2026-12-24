import { dayOfWeek, leaveKind, NOT_IN_BUDGET } from "@workspace/planner-rules";
import type { LeaveDay } from "./month-check";

export type LeaveRun = { memberId: string; kind: string; from: string; to: string; hours: number };

/** The next day that isn't in the weekend. */
function nextWeekday(date: string): string {
  let next = date;
  do next = new Date(Date.parse(next) + 86_400_000).toISOString().slice(0, 10); while ([0, 6].includes(dayOfWeek(next)));
  return next;
}

/** Leave days joined into periods, so a week off is one line. */
export function leaveRuns(days: LeaveDay[]): LeaveRun[] {
  const runs: LeaveRun[] = [];
  const sorted = [...days].sort((a, b) => a.memberId.localeCompare(b.memberId) || a.date.localeCompare(b.date));
  for (const day of sorted) {
    const last = runs.at(-1);
    const follows = last && (nextWeekday(last.to) === day.date || Date.parse(day.date) - Date.parse(last.to) === 86_400_000);
    if (last && follows && last.memberId === day.memberId && last.kind === day.kind) {
      last.to = day.date;
      last.hours += day.hours;
    } else runs.push({ memberId: day.memberId, kind: day.kind, from: day.date, to: day.date, hours: day.hours });
  }
  return runs;
}

const PAY_RATE = "1";
/** The department for any category without its own is kept under "". */
export const OTHER_DEPARTMENT = "";
const slashDate = (date: string) => date.split("-").reverse().join("/");
const field = (value: string | number) => /[",\r\n]/.test(String(value)) ? `"${String(value).replace(/"/g, '""')}"` : String(value);

export type SmartlyFile = { csv: string; totals: Array<{ memberId: string; hours: number; days: number }>; noDepartment: string[] };

/**
 * The payroll file: no header, a #50 line a day with the department of the main
 * work that day (the last one carries the number of days), then a line a leave period.
 */
export function smartlyCsv(input: {
  entries: Array<{ memberId: string; date: string; hours: number; category: string }>;
  leave: LeaveDay[];
  employeeCodes: Record<string, string>;
  departments: Record<string, string>;
}): SmartlyFile {
  const lines: Array<Array<string | number>> = [];
  const totals: SmartlyFile["totals"] = [];
  const noDepartment = new Set<string>();
  const employees = Object.entries(input.employeeCodes).filter(([, code]) => code).sort(([, a], [, b]) => a.localeCompare(b));
  for (const [memberId, code] of employees) {
    const perDay = new Map<string, Map<string, number>>();
    for (const entry of input.entries) {
      if (entry.memberId !== memberId || NOT_IN_BUDGET.includes(entry.category)) continue;
      const day = perDay.get(entry.date) ?? new Map<string, number>();
      day.set(entry.category, (day.get(entry.category) ?? 0) + entry.hours);
      perDay.set(entry.date, day);
    }
    if (!perDay.size) continue;
    let total = 0;
    [...perDay].sort(([a], [b]) => a.localeCompare(b)).forEach(([, day], index) => {
      const hours = [...day.values()].reduce((sum, value) => sum + value, 0);
      const main = [...day].sort(([a, one], [b, two]) => two - one || a.localeCompare(b))[0]![0];
      const department = input.departments[main] || input.departments[OTHER_DEPARTMENT] || "";
      if (!department) noDepartment.add(main || "No category");
      total += hours;
      lines.push(["#50", code, PAY_RATE, hours.toFixed(2), department, index === perDay.size - 1 ? perDay.size : 0]);
    });
    totals.push({ memberId, hours: total, days: perDay.size });
  }
  for (const run of leaveRuns(input.leave)) {
    const code = input.employeeCodes[run.memberId];
    const line = leaveKind(run.kind)?.line;
    if (code && line) lines.push([line, code, "", run.hours, "", "", slashDate(run.from), slashDate(run.to)]);
  }
  return { csv: lines.map((line) => line.map(field).join(",")).join("\r\n"), totals, noDepartment: [...noDepartment] };
}
