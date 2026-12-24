import { publicHoliday } from "./holidays";
import { dayOfWeek } from "./plan-days";

/** open: not submitted. changed: hours changed after submitting. */
export type DayState = "open" | "changed" | "submitted";

export function dayState(hoursNow: number, submittedHours: number | null | undefined): DayState {
  if (submittedHours === null || submittedHours === undefined) return "open";
  return Math.round(hoursNow * 60) === Math.round(submittedHours * 60) ? "submitted" : "changed";
}

/** Whether a person is expected to submit a day: their work days except public holidays, or for odd jobs people a day with a job. */
export function isCheckDay(member: { workDays: number[]; oddJobs?: boolean }, date: string, hasJob: boolean): boolean {
  return member.oddJobs ? hasJob : member.workDays.includes(dayOfWeek(date)) && !publicHoliday(date);
}

/** Reminders go out from 6 pm, and not late in the evening if the server was down. */
export const REMIND_FROM_HOUR = 18;
export const REMIND_UNTIL_HOUR = 21;

const hourFormat = new Intl.DateTimeFormat("en-NZ", { timeZone: "Pacific/Auckland", hour: "2-digit", hourCycle: "h23" });

export function aucklandHour(now: Date): number {
  return Number(hourFormat.formatToParts(now).find((part) => part.type === "hour")?.value ?? 0);
}

export function isReminderTime(now: Date): boolean {
  const hour = aucklandHour(now);
  return hour >= REMIND_FROM_HOUR && hour < REMIND_UNTIL_HOUR;
}
