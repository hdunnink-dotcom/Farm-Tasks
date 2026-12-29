import { aucklandTime, minuteOf } from "./clock";
import { sortDay, taskDays } from "./plan-days";

export type OverviewTask = {
  id: string; task: string; done: boolean; calendarStart: string; scheduledDates?: string[];
  assigneeId?: string; assigneeName?: string; assigneeIds?: string[]; assigneeNames?: string[];
  estimatedHours?: number | null; reviewStatus?: string; skippedReason?: string; dayOrder?: Record<string, number>;
};
export type OverviewPerson = { id: string; name: string; /** A work day for them, and not on leave. */ working: boolean };
export type MorningMessage = { title: string; body: string };

/** How far back an open job still shows as left over. */
const OPEN_DAYS_BACK = 7;

const isOn = (task: OverviewTask, memberId: string) => (task.assigneeIds?.length ? task.assigneeIds.includes(memberId) : task.assigneeId === memberId);
const isOpen = (task: OverviewTask) => !task.done && !task.skippedReason && (task.reviewStatus ?? "approved") === "approved";
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? "";
const hours = (value: number) => `${Math.round(value * 100) / 100} h`;

/** A person's open jobs on a day, in the order set for the day. */
export function jobsFor<T extends OverviewTask>(tasks: T[], memberId: string, date: string): T[] {
  return sortDay(date, tasks.filter((task) => isOn(task, memberId) && isOpen(task) && taskDays(task).includes(date)));
}

/** A person's jobs from the last week that are still open and not on today. */
export function openBefore<T extends OverviewTask>(tasks: T[], memberId: string, date: string): T[] {
  const oldest = new Date(Date.parse(date) - OPEN_DAYS_BACK * 86_400_000).toISOString().slice(0, 10);
  return tasks.filter((task) => {
    const last = taskDays(task).at(-1);
    return isOn(task, memberId) && isOpen(task) && last !== undefined && last < date && last >= oldest;
  }).sort((a, b) => taskDays(a).at(-1)!.localeCompare(taskDays(b).at(-1)!) || a.task.localeCompare(b.task));
}

/** First names of the others on a job. */
export function othersOn(task: OverviewTask, memberId: string): string[] {
  return (task.assigneeIds ?? []).flatMap((id, index) => (id === memberId || !task.assigneeNames?.[index] ? [] : [firstName(task.assigneeNames[index]!)]));
}

/** The planned hours of some jobs: "about 8 h", "2 h or more" when one has none, or blank. */
export function plannedText(tasks: OverviewTask[]): string {
  const known = tasks.flatMap((task) => task.estimatedHours ?? []);
  if (!known.length) return "";
  const total = hours(known.reduce((sum, value) => sum + value, 0));
  return known.length < tasks.length ? `${total} or more` : `about ${total}`;
}

function jobLines(tasks: OverviewTask[], memberId: string): string[] {
  return tasks.map((task, index) => {
    const others = othersOn(task, memberId);
    return `${index + 1}. ${task.task}${others.length ? ` (with ${others.join(" and ")})` : ""}`;
  });
}

function own(tasks: OverviewTask[], person: { id: string; name: string }, date: string) {
  const jobs = jobsFor(tasks, person.id, date);
  const left = openBefore(tasks, person.id, date);
  const planned = plannedText(jobs);
  return {
    jobs,
    title: `${firstName(person.name)}, ${jobs.length ? `${jobs.length} ${jobs.length === 1 ? "job" : "jobs"} today${planned && `, ${planned}`}` : "no jobs of your own today"}`,
    lines: [...jobLines(jobs, person.id), ...(left.length ? [`Still open: ${left.map((task) => task.task).join(", ")}`] : [])],
  };
}

/** What a person has on today. Null without a job. */
export function crewMorning(tasks: OverviewTask[], person: { id: string; name: string }, date: string): MorningMessage | null {
  const { jobs, title, lines } = own(tasks, person, date);
  return jobs.length ? { title, body: lines.join("\n") } : null;
}

export type TeamLine = { id: string; name: string; text: string };

/** One line for each of the others: their jobs, or that a person at work has none. */
export function teamLines(tasks: OverviewTask[], myId: string, people: OverviewPerson[], date: string): TeamLine[] {
  return people.filter((person) => person.id !== myId).flatMap((person) => {
    const jobs = jobsFor(tasks, person.id, date);
    if (!jobs.length) return person.working ? [{ id: person.id, name: firstName(person.name), text: "nothing planned" }] : [];
    const known = jobs.flatMap((task) => task.estimatedHours ?? []);
    const total = known.length ? ` (${hours(known.reduce((sum, value) => sum + value, 0))})` : "";
    return [{ id: person.id, name: firstName(person.name), text: `${jobs.map((task) => task.task).join(", ")}${total}` }];
  });
}

/** The manager's own jobs and a line for each of the others. Null when nobody has a job. */
export function teamMorning(tasks: OverviewTask[], me: { id: string; name: string }, people: OverviewPerson[], date: string): MorningMessage | null {
  const { jobs, title, lines } = own(tasks, me, date);
  if (!jobs.length && !people.some((person) => jobsFor(tasks, person.id, date).length)) return null;
  return { title, body: [...lines, ...teamLines(tasks, me.id, people, date).map((line) => `${line.name}: ${line.text}`)].join("\n") };
}

/** Sent late when the server was down, but not once the morning is over. */
const MORNING_WINDOW_MINUTES = 3 * 60;

/** Whether the morning message may go out now. A blank time means it is off. */
export function isMorningTime(now: Date, sendAt: string): boolean {
  const from = minuteOf(sendAt);
  const minute = minuteOf(aucklandTime(now))!;
  return from !== null && minute >= from && minute < from + MORNING_WINDOW_MINUTES;
}

/** The reminders run every half hour, so only those times are kept. */
export function morningTimeProblem(sendAt: string): string | null {
  if (!sendAt) return null;
  const minute = minuteOf(sendAt);
  return minute === null || minute % 30 || minute < 5 * 60 || minute > 10 * 60 ? "Choose a time from 5:00 to 10:00, on the hour or half hour." : null;
}
