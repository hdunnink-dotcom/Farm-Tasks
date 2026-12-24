import { aboutYurts, currentCategory } from "@workspace/planner-rules";
import type { SheetTask } from "./farm-sheet";

export function taskAssignedTo(task: { assigneeIds?: string[]; assigneeId?: string }, memberId: string): boolean {
  return task.assigneeIds?.includes(memberId) === true || task.assigneeId === memberId;
}

/** Which jobs a worker sees: their own approved ones, and what they sent in themselves. */
export function workerSees(task: SheetTask, clerkId: string): boolean {
  return (task.reviewStatus === "approved" && taskAssignedTo(task, clerkId))
    || (task.reviewStatus !== "approved" && task.submittedById === clerkId);
}

const FARM_CALENDAR = "@group.calendar.google.com";
const NOT_FOR_CREW = ["Yurts", "Farm management"];

/**
 * Whether crew may find somebody else's job. Customer and private jobs sit in
 * several categories, so the words and the calendar a job came from count too:
 * only shared group calendars are farm calendars.
 */
export function crewMayFind(task: SheetTask): boolean {
  if (task.reviewStatus !== "approved" || NOT_FOR_CREW.includes(currentCategory(task.group))) return false;
  if (aboutYurts([task.task, task.notes, task.location, task.link].join(" "))) return false;
  if (task.calendarEventId && !task.calendarEventId.includes(FARM_CALENDAR)) return false;
  return !task.id.startsWith("gcal-") || task.id.includes(FARM_CALENDAR);
}

const EMAIL = /[^\s@<>()[\]:;,"]+@[^\s@<>()[\]:;,"]+\.[^\s@<>()[\]:;,"]+/g;
export const withoutEmails = (text: string): string => text.replace(EMAIL, "(email left out)");
