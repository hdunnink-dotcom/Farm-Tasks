import { aucklandDate, clockGap, dayOfWeek, dayState, leaveKind, publicHoliday, quarterHours, spanText, suggestWork, workedMinutes } from "@workspace/planner-rules";
import type { ClockDayRecord } from "./clock";
import type { HoursEventRecord, HoursEntryRecord } from "./work-entries";
import type { SubmittedDayRecord } from "./work-days";

export type MonthEntry = HoursEntryRecord & { location: string };
export type LeaveDay = { memberId: string; date: string; kind: string; hours: number };
export type MonthFlagKind = "missing" | "holiday" | "open" | "changed" | "long" | "late" | "category" | "type" | "filed" | "leave" | "clock";
/** fix: likely to make the pay or the budget wrong. look: worth a glance. */
export type MonthFlag = { kind: MonthFlagKind; level: "fix" | "look"; memberId: string; memberName: string; date: string; text: string };

export type CheckInput = {
  month: string;
  today: string;
  members: Array<{ clerkId: string; displayName: string; workDays: number[]; oddJobs: boolean }>;
  entries: MonthEntry[];
  history: HoursEventRecord[];
  days: SubmittedDayRecord[];
  leave: LeaveDay[];
  clocks: ClockDayRecord[];
  /** Members on the payroll, who are paid for public holidays. */
  employees: Set<string>;
};

export const LONG_DAY_HOURS = 10;
/** Adding hours the next day or two is normal. */
const LATE_ADD_DAYS = 2;

const daysApart = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;
const round = (hours: number) => Math.round(hours * 100) / 100;

/** The first and last day of a month written as "2026-12", or null. */
export function monthDates(month: string): { from: string; to: string } | null {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!match) return null;
  return { from: `${month}-01`, to: new Date(Date.UTC(Number(match[1]), Number(match[2]), 0)).toISOString().slice(0, 10) };
}

export function datesFrom(from: string, to: string): string[] {
  const dates: string[] = [];
  for (let time = Date.parse(from); time <= Date.parse(to); time += 86_400_000) dates.push(new Date(time).toISOString().slice(0, 10));
  return dates;
}

/** Everything in a month worth a look before it is approved, by person and day. */
export function checkMonth(input: CheckInput): MonthFlag[] {
  const range = monthDates(input.month);
  if (!range) return [];
  const flags: MonthFlag[] = [];
  const names = new Map<string, string>([...input.clocks.map((day) => [day.memberId, day.memberName] as const), ...input.entries.map((entry) => [entry.memberId, entry.memberName] as const), ...input.members.map((member) => [member.clerkId, member.displayName] as const)]);
  const add = (kind: MonthFlagKind, level: MonthFlag["level"], memberId: string, date: string, text: string) =>
    flags.push({ kind, level, memberId, memberName: names.get(memberId) ?? "", date, text });
  const key = (memberId: string, date: string) => `${memberId}|${date}`;

  const worked = new Map<string, number>();
  for (const entry of input.entries) worked.set(key(entry.memberId, entry.date), (worked.get(key(entry.memberId, entry.date)) ?? 0) + entry.hours);
  const submitted = new Map(input.days.map((day) => [key(day.memberId, day.date), day.hours]));
  const leave = new Map(input.leave.map((day) => [key(day.memberId, day.date), day]));

  const clocked = new Set(input.clocks.map((day) => key(day.memberId, day.date)));
  for (const day of input.clocks) {
    const onJobs = worked.get(key(day.memberId, day.date)) ?? 0;
    const minutes = workedMinutes(day);
    if (minutes === null) {
      if (day.date < input.today) add("clock", "look", day.memberId, day.date, `Clocked in at ${day.start.replace(/^0/, "")} and never out.`);
    } else if (clockGap(day, onJobs)) {
      add("clock", onJobs ? "look" : "fix", day.memberId, day.date, `${quarterHours(minutes)} h on the clock${onJobs ? `, ${round(onJobs)} h on jobs` : " and nothing on jobs"} (${spanText(day)}).`);
    }
  }

  const lastDay = input.today < range.to ? input.today : range.to;
  for (const member of input.members) {
    if (member.oddJobs) continue;
    for (const date of datesFrom(range.from, lastDay)) {
      const id = key(member.clerkId, date);
      if (!member.workDays.includes(dayOfWeek(date)) || worked.has(id) || clocked.has(id) || leave.has(id)) continue;
      const holiday = publicHoliday(date);
      if (holiday) {
        if (input.employees.has(member.clerkId)) add("holiday", "fix", member.clerkId, date, `${holiday}: add it as a public holiday, or it isn't paid.`);
      } else if (!submitted.has(id)) add("missing", "fix", member.clerkId, date, "A work day with no hours.");
    }
  }
  for (const [id, hours] of worked) {
    const [memberId, date] = id.split("|") as [string, string];
    const state = dayState(hours, submitted.get(id));
    if (state === "open") add("open", "look", memberId, date, `${round(hours)} h, not submitted.`);
    if (state === "changed") add("changed", "look", memberId, date, `${round(submitted.get(id)!)} h submitted, now ${round(hours)} h.`);
    if (hours > LONG_DAY_HOURS) add("long", "look", memberId, date, `A long day: ${round(hours)} h.`);
    const off = leave.get(id);
    if (off) add("leave", "fix", memberId, date, `${round(hours)} h worked and ${round(off.hours)} h ${leaveKind(off.kind)?.label.toLowerCase() ?? "leave"} on one day.`);
  }
  const late = new Map<string, HoursEventRecord>();
  for (const event of input.history) {
    const changedOn = aucklandDate(new Date(event.at));
    const apart = daysApart(event.date, changedOn);
    if (event.action === "added" ? apart > LATE_ADD_DAYS : apart > 0) late.set(key(event.memberId, event.date), event);
  }
  for (const event of late.values()) add("late", "look", event.memberId, event.date, `Hours ${event.action} on a later day by ${event.byName || "someone"}.`);
  for (const entry of input.entries) {
    if (!entry.category) add("category", "fix", entry.memberId, entry.date, `${entry.taskTitle}: no category.`);
    else if (!entry.activity) add("type", "look", entry.memberId, entry.date, `${entry.taskTitle}: no type of work.`);
    if (!entry.category || entry.taskId.startsWith("other-")) continue;
    const { category } = suggestWork({ title: entry.taskTitle, location: entry.location });
    if (category && category !== entry.category) add("filed", "look", entry.memberId, entry.date, `${entry.taskTitle}: under ${entry.category}, but it reads like ${category}.`);
  }
  return flags.sort((a, b) => a.memberName.localeCompare(b.memberName) || a.date.localeCompare(b.date));
}
