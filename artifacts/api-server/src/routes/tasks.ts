import { randomUUID } from "node:crypto";
import { listCrewNotes, saveCrewNote, type CrewNoteRecord } from "../lib/crew-notes";
import { crewMayFind, taskAssignedTo, withoutEmails, workerSees } from "../lib/task-access";
import { resolveTaskId } from "../lib/task-id-param";
import { Router, type IRouter, type Request, type Response } from "express";
import {
  ListFarmJobsResponse,
  ListSprayPlanResponse,
  CreateFarmTaskBody,
  CreateFarmTaskResponse,
  DeleteFarmTaskParams,
  GetFarmMonthlySummaryQueryParams,
  GetFarmMonthlySummaryResponse,
  GetFarmTaskSummaryResponse,
  ListFarmTasksQueryParams,
  ListFarmTasksResponse,
  ListTaskMovesResponse,
  SetTaskDayOrderBody,
  SetTaskDayOrderResponse,
  MarkTaskMoveSeenResponse,
  UndoTaskMoveResponse,
  UpdateFarmTaskBody,
  UpdateFarmTaskParams,
  UpdateFarmTaskResponse,
  SetMyTaskHoursBody,
  ListSkippedFarmTasksResponse,
  MarkSkipCheckedResponse,
} from "@workspace/api-zod";
import {
  appendCompletionRecord,
  createSheetTask,
  deleteSheetTask,
  farmSheetSource,
  farmSheetSourceUrl,
  findSheetTask,
  listSheetTasks,
  listCompletionRecords,
  findTaskMove,
  listTaskMoves,
  markTaskMoveSeen,
  markTaskMoveUndone,
  recordTaskMove,
  setDayOrder,
  updateSheetTask,
  type TaskMoveRecord,
  type TaskRecurrence,
} from "../lib/farm-sheet";
import type { SheetTask } from "../lib/farm-sheet";
import { CalendarWritebackError, withoutClearedCalendarDate, writeBackToCalendar, type CalendarChange } from "../lib/calendar-writeback";
import { listReadyAttachments } from "../lib/farm-attachments";
import { currentMember, isMaster, requireMember } from "../lib/farm-access";
import { normalizeSheetTaskInput } from "../lib/task-input-normalization";
import { getAuth } from "@clerk/express";
import { db, farmMembers } from "@workspace/db";
import { queueDailyPlanRefresh } from "../lib/daily-plan";
import { readMutationReceipt, writeMutationReceipt } from "../lib/task-repository";
import { checkWorkerMove, sameDates } from "../lib/task-move-rules";
import { checkPartlyDone, DEFAULT_WORK_DAYS, partlyDoneChoice } from "@workspace/planner-rules";
import { isCalendarLinked, sortDay, taskDays } from "@workspace/planner-rules";
import { logger } from "../lib/logger";
import { clearPinsForTask } from "../lib/task-pins";
import { recordCounts } from "../lib/spray-store";
import { MonthApprovedError } from "../lib/month-lock";
import { checkHours, listWorkedHours, recordHours, workedHoursReply, type WorkedHoursRecord } from "../lib/work-entries";

const AUCKLAND_TIME_ZONE = "Pacific/Auckland";

/**
 * Older planner builds persisted an empty recurrence string for one-off tasks.
 * Accept that legacy wire value so queued offline edits can still be recovered.
 */
export function normalizeLegacyTaskBody(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const body = value as Record<string, unknown>;
  return body.recurrence === ""
    ? { ...body, recurrence: "none", repeatWeekly: false }
    : value;
}

const AUCKLAND_FORMATTER_OPTIONS = {
  timeZone: AUCKLAND_TIME_ZONE,
  year: "numeric" as const,
  month: "2-digit" as const,
  day: "2-digit" as const,
  hour: "2-digit" as const,
  minute: "2-digit" as const,
  second: "2-digit" as const,
  hourCycle: "h23" as const,
};

type AucklandParts = { year: number; month: number; day: number; hour: number; minute: number; second: number };

function formatAucklandParts(date: Date): AucklandParts {
  return new Intl.DateTimeFormat("en-CA", AUCKLAND_FORMATTER_OPTIONS).formatToParts(date).reduce<Record<string, number>>((result, part) => {
    if (part.type !== "literal") result[part.type] = Number(part.value);
    return result;
  }, {}) as AucklandParts;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function addCalendarUnits(parts: AucklandParts, recurrence: TaskRecurrence): AucklandParts {
  const days = recurrence === "weekly" ? 7 : recurrence === "biweekly" ? 14 : recurrence === "every4weeks" ? 28 : 0;
  if (days) {
    const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
    return { ...parts, year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
  }
  const months = recurrence === "monthly" ? 1 : recurrence === "quarterly" ? 3 : recurrence === "halfyearly" ? 6 : recurrence === "yearly" ? 12 : 0;
  if (!months) return parts;
  const totalMonths = parts.year * 12 + parts.month - 1 + months;
  const year = Math.floor(totalMonths / 12);
  const month = totalMonths % 12 + 1;
  return { ...parts, year, month, day: Math.min(parts.day, daysInMonth(year, month)) };
}

function resolveAucklandWallTime(parts: AucklandParts): string {
  const desired = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  let instant = desired;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const actual = formatAucklandParts(new Date(instant));
    const actualAsUtc = Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute, actual.second);
    const correction = desired - actualAsUtc;
    instant += correction;
    if (correction === 0) break;
  }
  return new Date(instant).toISOString();
}

/** Today's Pacific/Auckland date key. */
function aucklandToday(): string {
  return aucklandDateKey(new Date().toISOString());
}

/** The days a job is on now, falling back to its start for rows saved before date lists. */
function currentTaskDates(task: Pick<SheetTask, "calendarStart" | "scheduledDates">): string[] {
  if (task.scheduledDates?.length) return [...new Set(task.scheduledDates)].sort();
  return task.calendarStart ? [aucklandDateKey(task.calendarStart)] : [];
}

function aucklandDateKey(calendarStart: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(calendarStart)) return calendarStart;
  const date = new Date(calendarStart);
  if (Number.isNaN(date.getTime())) return calendarStart.slice(0, 10);
  const parts = formatAucklandParts(date);
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

function taskScheduledDates(task: Pick<SheetTask, "calendarStart" | "scheduledDates">): string[] {
  if (task.scheduledDates) return [...new Set(task.scheduledDates)].sort();
  return task.calendarStart ? [aucklandDateKey(task.calendarStart)] : [];
}

function aucklandTimestamp(value: string): string {
  const instant = new Date(value);
  if (Number.isNaN(instant.getTime())) return value;
  const parts = formatAucklandParts(instant);
  const wallClockAsUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  const offsetMinutes = Math.round((wallClockAsUtc - instant.getTime()) / 60_000);
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const absoluteOffset = Math.abs(offsetMinutes);
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}T${String(parts.hour).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")}:${String(parts.second).padStart(2, "0")}${sign}${String(Math.floor(absoluteOffset / 60)).padStart(2, "0")}:${String(absoluteOffset % 60).padStart(2, "0")}`;
}

function completionRecord(task: SheetTask, member: { clerkId: string; displayName: string }, clientOperationId?: string) {
  return {
    eventId: clientOperationId
      ? `completion:${clientOperationId}`
      : `completion:${task.id}:${task.updatedAt}`,
    taskId: task.id,
    taskTitle: task.task,
    scheduledDate: task.calendarStart ? aucklandDateKey(task.calendarStart) : "",
    completedAt: aucklandTimestamp(task.updatedAt),
    completedById: member.clerkId,
    completedByName: member.displayName,
    group: task.group,
    location: task.location,
    source: task.source,
    recurrence: task.recurrence ?? (task.repeatWeekly ? "weekly" : "none"),
    assigneeIds: task.assigneeIds ?? (task.assigneeId ? [task.assigneeId] : []),
    assigneeNames: task.assigneeNames ?? (task.assigneeName ? [task.assigneeName] : []),
    outcome: task.skippedReason ? "skipped" as const : "done" as const,
  };
}

/** Advances one manual occurrence in Auckland wall-clock time. */
export function nextAucklandOccurrence(calendarStart: string, recurrence: TaskRecurrence): string {
  if (recurrence === "none") return calendarStart;
  if (/^\d{4}-\d{2}-\d{2}$/.test(calendarStart)) {
    const [year, month, day] = calendarStart.split("-").map(Number);
    const next = addCalendarUnits({ year, month, day, hour: 0, minute: 0, second: 0 }, recurrence);
    return `${next.year}-${String(next.month).padStart(2, "0")}-${String(next.day).padStart(2, "0")}`;
  }
  const original = new Date(calendarStart);
  if (Number.isNaN(original.getTime())) return calendarStart;
  return resolveAucklandWallTime(addCalendarUnits(formatAucklandParts(original), recurrence));
}

/** Legacy alias retained for callers and tests that specifically advance weekly routines. */
export function nextAucklandWeek(calendarStart: string): string {
  return nextAucklandOccurrence(calendarStart, "weekly");
}

const OCCURRENCE_SUFFIX = /--(?:weekly|biweekly|every4weeks|monthly|quarterly|halfyearly|yearly)-\d{4}-\d{2}-\d{2}$/;

/** Sheet-only recovery for a completed routine whose follow-up write failed. */
export async function ensureNextOccurrence(task: SheetTask): Promise<void> {
  const recurrence = task.recurrence ?? (task.repeatWeekly ? "weekly" : "none");
  if (isCalendarLinked(task) || recurrence === "none" || !task.done || !task.calendarStart || (task.reviewStatus && task.reviewStatus !== "approved")) return;
  const seriesId = task.id.replace(OCCURRENCE_SUFFIX, "");
  let calendarStart = nextAucklandOccurrence(task.calendarStart, recurrence);
  // An overdue routine ticked late (a weekly check from 7 Sep ticked on
  // 16 Nov) continues from the first occurrence after the day it was done,
  // not with a string of occurrences that are already overdue.
  const doneDay = task.updatedAt ? aucklandDateKey(task.updatedAt) : "";
  if (doneDay && aucklandDateKey(calendarStart) <= doneDay) {
    // updatedAt moves when a done row is edited later, so this date is not
    // fixed like the plain next one: never add a second later occurrence.
    const thisDay = aucklandDateKey(task.calendarStart);
    const series = (await listSheetTasks()) ?? [];
    const laterExists = series.some((item) => item.id !== task.id
      && item.id.replace(OCCURRENCE_SUFFIX, "") === seriesId
      && taskScheduledDates(item).some((day) => day > thisDay));
    if (laterExists) return;
    for (let step = 0; step < 5000 && aucklandDateKey(calendarStart) <= doneDay; step += 1) {
      calendarStart = nextAucklandOccurrence(calendarStart, recurrence);
    }
  }
  const id = `${seriesId}--${recurrence}-${aucklandDateKey(calendarStart)}`;
  const { updatedAt: _updatedAt, ...nextOccurrence } = task;
  await createSheetTask({
    ...nextOccurrence,
    id,
    done: false,
    calendarStart,
    scheduledDates: [aucklandDateKey(calendarStart)],
    recurrence,
    repeatWeekly: recurrence === "weekly",
    attachmentIds: [],
    // A skip belongs to this copy only; the next one starts fresh.
    skippedReason: "",
    skippedById: "",
    skippedByName: "",
    skipCheckedAt: null,
    // With the calendar link off, a copy of an imported job is a normal job:
    // no calendar event belongs to it.
    source: "Manual",
    calendarEventId: "",
    calendarRecurringEventId: "",
  });
}

/** @deprecated Use ensureNextOccurrence. */
export async function ensureNextWeeklyOccurrence(task: SheetTask): Promise<void> {
  return ensureNextOccurrence(task);
}

/** The newest move per task that Harnold has not yet seen or undone. */
async function pendingMovesFor(taskIds: string[]): Promise<Map<string, TaskMoveRecord>> {
  const pending = new Map<string, TaskMoveRecord>();
  if (!taskIds.length) return pending;
  try {
    for (const move of await listTaskMoves({ unseenOnly: true, taskIds })) {
      if (!pending.has(move.taskId)) pending.set(move.taskId, move);
    }
  } catch (error) {
    // A task list must still load if the moves table is not there yet.
    logger.warn({ err: error }, "Could not read pending task moves");
  }
  return pending;
}

/** The parts of an update that say where the job is. */
function whereOf(input: Partial<SheetTask>): Partial<SheetTask> {
  const { location, latitude, longitude, locationCapturedAt, placeIds, markers } = input;
  return Object.fromEntries(Object.entries({ location, latitude, longitude, locationCapturedAt, placeIds, markers }).filter(([, value]) => value !== undefined));
}

async function withAttachments<T extends Awaited<ReturnType<typeof listSheetTasks>>[number]>(tasks: T[], member: Parameters<typeof isMaster>[0]) {
  const ids = tasks.map((task) => task.id);
  const [attachments, pendingMoves, workedHours, sprayCounts, crewNotes] = await Promise.all([
    listReadyAttachments(ids), pendingMovesFor(ids), workedHoursFor(ids), sprayCountsFor(ids), crewNotesFor(ids),
  ]);
  return tasks.map((task) => ({
    ...task,
    managerNotes: isMaster(member) ? task.managerNotes ?? "" : "",
    scheduledDates: taskScheduledDates(task),
    assigneeIds: task.assigneeIds ?? (task.assigneeId ? [task.assigneeId] : []),
    assigneeNames: task.assigneeNames ?? (task.assigneeName ? [task.assigneeName] : []),
    reviewedAt: task.reviewedAt?.trim() || undefined,
    attachments: attachments.get(task.id) ?? [],
    pendingMove: pendingMoves.get(task.id) ?? null,
    skipCheckedAt: task.skipCheckedAt ?? null,
    workedHours: workedHours.get(task.id) ?? [],
    sprayRecordCount: sprayCounts.get(task.id) ?? 0,
    crewNotes: crewNotes.get(task.id) ?? [],
  }));
}

/** Crew notes are extra: if they can't be read, the jobs still load. */
async function crewNotesFor(ids: string[]): Promise<Map<string, CrewNoteRecord[]>> {
  try {
    return await listCrewNotes(ids);
  } catch (error) {
    logger.warn({ err: error }, "Could not read crew notes");
    return new Map();
  }
}

/** Spray records are extra too: if they can't be read, the jobs still load. */
async function sprayCountsFor(ids: string[]): Promise<Map<string, number>> {
  try {
    return await recordCounts(ids);
  } catch (error) {
    logger.warn({ err: error }, "Could not read spray records");
    return new Map();
  }
}

/** Hours are extra: if they can't be read, the jobs still load. */
async function workedHoursFor(ids: string[]): Promise<Map<string, WorkedHoursRecord[]>> {
  try {
    return await listWorkedHours(ids);
  } catch (error) {
    logger.warn({ err: error }, "Could not read hours worked");
    return new Map();
  }
}

const router: IRouter = Router();

const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Wed 16 Dec" for an Auckland date key. */
/** A real calendar day as YYYY-MM-DD, not just the right shape. */
function isRealDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10) === value;
}

function shortDayLabel(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return `${SHORT_DAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]} ${day} ${SHORT_MONTHS[month - 1]}`;
}




function aucklandDayKey(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const instant = new Date(value);
  if (Number.isNaN(instant.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Auckland", year: "numeric", month: "2-digit", day: "2-digit" }).format(instant);
}

/** The one date a calendar task should move to when several were sent. */
function singleCalendarDate(existing: SheetTask, input: { calendarStart?: string; scheduledDates?: string[] }): { date: string } | { error: string } | null {
  const dates = input.scheduledDates;
  if (!dates || dates.length <= 1) return null;
  const startDay = input.calendarStart ? aucklandDayKey(input.calendarStart) : "";
  if (startDay && dates.includes(startDay)) return { date: startDay };
  const currentDay = aucklandDayKey(existing.calendarStart);
  const others = dates.filter((date) => date !== currentDay);
  if (others.length === 1) return { date: others[0]! };
  return { error: "A calendar task can only be on one day. Pick one date, or add a separate task for the extra day." };
}

function sameStart(a: string, b: string): boolean {
  if (!a || !b) return a === b;
  if (a.includes("T") !== b.includes("T")) return false;
  return a.includes("T") ? Date.parse(a) === Date.parse(b) : a.slice(0, 10) === b.slice(0, 10);
}

/** What an edit changes on a calendar-imported task's source event. */
function calendarChangeFor(existing: SheetTask, input: Partial<SheetTask>): CalendarChange | { error: string } {
  const change: CalendarChange = {};
  if (input.calendarStart !== undefined || input.scheduledDates !== undefined) {
    const target = input.calendarStart || input.scheduledDates?.[0] || "";
    if (!target) return { error: "Calendar tasks always need a date. Delete the event in Google Calendar to remove it." };
    if (!sameStart(target, existing.calendarStart)) change.start = target;
  }
  if (input.task !== undefined && input.task.trim() !== existing.task.trim()) change.task = input.task;
  if (input.notes !== undefined && input.notes.trim() !== existing.notes.trim()) change.notes = input.notes;
  if (input.location !== undefined && input.location.trim() !== existing.location.trim()) change.location = input.location;
  return change;
}

/**
 * The team members a job is given to. Someone already on the job stays on it
 * when it is saved, even if they have since left the team; anyone new must be
 * a current or invited member.
 */
async function authorizedAssignments(input: {
  assigneeIds?: string[];
  assigneeNames?: string[];
  assigneeId?: string;
  assigneeName?: string;
}, existing?: { assigneeIds?: string[]; assigneeNames?: string[] }): Promise<{ assigneeIds: string[]; assigneeNames: string[]; assigneeId: string; assigneeName: string } | null | undefined> {
  const requested = input.assigneeIds ?? (input.assigneeId !== undefined ? [input.assigneeId] : undefined);
  if (requested === undefined) return undefined;
  const ids = [...new Set(requested.map((id) => id.trim()).filter(Boolean))];
  const members = await db.select().from(farmMembers);
  const resolved = ids.map((id) => {
    const member = members.find((candidate) =>
      (candidate.status === "active" || candidate.status === "invited")
      && (candidate.clerkId === id || (candidate.status === "invited" && candidate.invitationId === id)),
    );
    if (member) return { id, name: member.displayName };
    const kept = existing?.assigneeIds?.indexOf(id) ?? -1;
    return kept >= 0 ? { id, name: existing?.assigneeNames?.[kept] || id } : null;
  });
  if (resolved.some((item) => item === null)) return null;
  const assignments = resolved.filter((item): item is { id: string; name: string } => item !== null);
  return {
    assigneeIds: assignments.map(({ id }) => id),
    assigneeNames: assignments.map(({ name }) => name),
    assigneeId: assignments[0]?.id ?? "",
    assigneeName: assignments[0]?.name ?? "",
  };
}

router.param("taskId", resolveTaskId);

/**
 * Every approved spray job, so the whole crew can read and print the spray
 * list. Crew see who did a spray but not how long it took.
 */
router.get("/spray-plan", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  const sprays = (await listSheetTasks()).filter((task) => task.reviewStatus === "approved" && (task.mix?.length ?? 0) > 0);
  const tasks = await withAttachments(sprays, member);
  const shown = isMaster(member) ? tasks : tasks.map((task) => ({
    ...task,
    workedHours: task.workedHours.map((entry) => ({ memberId: entry.memberId, memberName: entry.memberName, date: entry.date, hours: 0 })),
  }));
  res.json(ListSprayPlanResponse.parse({ tasks: shown }));
});

/** Every farm job to search through. What crew may read of other people's jobs is decided here, not on the phone. */
router.get("/farm-jobs", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  try {
    const all = await listSheetTasks();
    const master = isMaster(member);
    const own = new Set(all.filter((task) => workerSees(task, member.clerkId)).map((task) => task.id));
    const tasks = await withAttachments(master ? all : all.filter((task) => own.has(task.id) || crewMayFind(task)), member);
    const shown = master ? tasks : tasks.map((task) => own.has(task.id) ? task : {
      ...task,
      task: withoutEmails(task.task), notes: withoutEmails(task.notes), location: withoutEmails(task.location),
      subtasks: task.subtasks.map((step) => ({ ...step, title: withoutEmails(step.title) })),
      attachments: [], crewNotes: [], pendingMove: null, reviewNote: "", calendarEventId: "", calendarRecurringEventId: "",
      workedHours: task.workedHours.map((entry) => ({ memberId: entry.memberId, memberName: entry.memberName, date: entry.date, hours: 0 })),
    });
    res.set("Cache-Control", "no-store");
    res.json(ListFarmJobsResponse.parse({ tasks: shown }));
  } catch (error) {
    req.log.error({ err: error }, "Could not list the farm's jobs");
    res.status(502).json({ error: "Could not load the farm's jobs." });
  }
});

router.get("/tasks", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  const query = ListFarmTasksQueryParams.safeParse(req.query);
  if (!query.success) {
    req.log.warn({ errors: query.error.message }, "Invalid task query");
    res.status(400).json({ error: query.error.message });
    return;
  }

  try {
    const tasks = await listSheetTasks();
    const visible = isMaster(member) ? tasks : tasks.filter((task) => workerSees(task, member.clerkId));
    const filtered = query.data.includeDone === false ? visible.filter((task) => !task.done) : visible;
    res.set("Cache-Control", "no-store");
    res.json(ListFarmTasksResponse.parse({
      tasks: await withAttachments(filtered, member),
      source: farmSheetSource,
      sourceUrl: farmSheetSourceUrl,
    }));
  } catch (error) {
    req.log.error({ err: error }, "Could not read Google Sheets tasks");
    res.status(502).json({ error: "Could not read the connected Google Sheet." });
  }
});

router.post("/tasks", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  const ownerCreated = isMaster(member);
  const body = CreateFarmTaskBody.safeParse(normalizeLegacyTaskBody(req.body));
  if (!body.success) {
    req.log.warn({ errors: body.error.message }, "Invalid task creation");
    res.status(400).json({ error: body.error.message });
    return;
  }

  try {
    if (body.data.clientTaskId) {
      const receipt = await readMutationReceipt(`create:${body.data.clientTaskId}`, member.clerkId, "create", body.data.clientTaskId);
      if (receipt) {
        res.status(201).json(CreateFarmTaskResponse.parse(receipt));
        return;
      }
    }
    const normalized = normalizeSheetTaskInput(body.data);
    // The spray mix, its saved mix link and the managers' notes are Harnold's to set.
    const { mix: _mix, mixId: _mixId, managerNotes: _managerNotes, ...workerInput } = normalized;
    const sheetInput = ownerCreated ? normalized : workerInput;
    if (sheetInput.scheduledDates && sheetInput.scheduledDates.length > 1 && sheetInput.recurrence && sheetInput.recurrence !== "none") {
      res.status(400).json({ error: "Recurring tasks cannot use linked scheduled dates." });
      return;
    }
    const assignments = ownerCreated ? await authorizedAssignments(body.data) : undefined;
    if (assignments === null) {
      res.status(400).json({ error: "Every assignee must be a current or invited farm team member." });
      return;
    }
    if (sheetInput.recurrence && sheetInput.recurrence !== "none" && !sheetInput.calendarStart) {
      res.status(400).json({ error: sheetInput.recurrence === "weekly"
        ? "Weekly tasks require a scheduled calendar start."
        : "Recurring tasks require a scheduled calendar start." });
      return;
    }
    const existing = body.data.clientTaskId ? await findSheetTask(body.data.clientTaskId) : undefined;
    if (existing) {
       if (!ownerCreated && existing.submittedById !== member.clerkId && !taskAssignedTo(existing, member.clerkId)) {
        res.status(403).json({ error: "This task belongs to another farm member." });
        return;
      }
      res.status(200).json(CreateFarmTaskResponse.parse((await withAttachments([existing], member))[0]));
      return;
    }
    const task = await createSheetTask({
      ...sheetInput,
      ...(assignments ?? {}),
      id: body.data.clientTaskId,
      ...(ownerCreated
        ? { reviewStatus: "approved" as const }
        : {
          done: false,
          assigneeId: member.clerkId,
          assigneeName: member.displayName,
          assigneeIds: [member.clerkId],
          assigneeNames: [member.displayName],
          reviewStatus: "pending" as const,
          submittedById: member.clerkId,
          submittedByName: member.displayName,
        }),
    });
    queueDailyPlanRefresh(`task-create:${member.clerkId}`);
     const response = CreateFarmTaskResponse.parse((await withAttachments([task], member))[0]);
     if (body.data.clientTaskId) {
       await writeMutationReceipt(`create:${body.data.clientTaskId}`, task.id, response, member.clerkId, "create");
     }
     res.status(201).json(response);
  } catch (error) {
    if (
      error instanceof Error
      && (
        error.message.includes("Calendar start")
        || error.message.includes("Scheduled dates")
        || error.message.includes("at most")
        || error.message.includes("Weekly tasks")
        || error.message.includes("Recurring tasks")
        || error.message.includes("Hours must")
        || error.message.includes("Do-by must")
        || error.message.includes("Weather need must")
        || error.message.includes("at most 10 places")
      )
    ) {
      res.status(400).json({ error: error.message });
      return;
    }
    req.log.error({ err: error }, "Could not create Google Sheets task");
    res.status(502).json({ error: "Could not save this task to the connected Google Sheet." });
  }
});

router.patch("/tasks/:taskId", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  const params = UpdateFarmTaskParams.safeParse(req.params);
  const body = UpdateFarmTaskBody.safeParse(normalizeLegacyTaskBody(req.body));
  if (!params.success || !body.success) {
    const error = !params.success
      ? params.error.message
      : body.error?.message ?? "Invalid task update.";
    req.log.warn({ errors: error }, "Invalid task update");
    res.status(400).json({ error });
    return;
  }

  try {
    if (body.data.clientOperationId) {
      const receipt = await readMutationReceipt(body.data.clientOperationId, member.clerkId, "update", params.data.taskId);
      if (receipt) {
        const committed = await findSheetTask(params.data.taskId);
        if (!committed) {
          res.status(404).json({ error: "Task not found." });
          return;
        }
        if (body.data.done === true && committed.done) {
          await appendCompletionRecord(completionRecord(committed, member, body.data.clientOperationId));
          await ensureNextOccurrence(committed);
        }
        res.json(UpdateFarmTaskResponse.parse((await withAttachments([committed], member))[0]));
        return;
      }
    }
    if (!isMaster(member)) {
      const existing = (await listSheetTasks()).find((item) => item.id === params.data.taskId);
      if (!existing) { res.status(404).json({ error: "Task not found in the connected Google Sheet." }); return; }
      if (existing.submittedById === member.clerkId && existing.reviewStatus === "rejected") {
        res.status(403).json({ error: "Rejected submissions cannot be edited. Submit a new task instead." });
        return;
      }
      const canUpdate = existing.reviewStatus === "approved"
        ? taskAssignedTo(existing, member.clerkId)
        : taskAssignedTo(existing, member.clerkId) || existing.submittedById === member.clerkId;
      if (!canUpdate) {
        res.status(403).json({ error: "Workers can only update tasks assigned to them or awaiting their review." }); return;
      }
    }
    const existing = (await listSheetTasks()).find((item) => item.id === params.data.taskId);
    if (!existing) { res.status(404).json({ error: "Task not found in the connected Google Sheet." }); return; }
    const requestedRecurrence = body.data.recurrence ?? (
      body.data.repeatWeekly === true ? "weekly" : "none"
    );
    const calendarLinked = isCalendarLinked(existing);
    if (calendarLinked && requestedRecurrence !== "none") {
      res.status(400).json({ error: "Imported calendar tasks cannot be made into manual recurrence routines." });
      return;
    }
    // A bare empty calendarStart (no scheduledDates alongside it) is a stale or
    // partial client value, not an unschedule: the planner's unschedule always
    // sends scheduledDates too. Without this, completing or reassigning a
    // recurring task whose saved start is blank fails and jams the phone's
    // offline queue.
    const { skipReason, partlyDone, ...incoming } = { ...body.data };
    if (partlyDone) {
      if (body.data.done === true) { res.status(400).json({ error: "Partly done keeps the job open." }); return; }
      if (!isRealDay(partlyDone.day) || (!partlyDone.next && partlyDone.carryOn && !isRealDay(partlyDone.carryOn))) {
        res.status(400).json({ error: "Send the day the work was done and a day to carry on." });
        return;
      }
      if (partlyDone.day > aucklandToday()) { res.status(400).json({ error: "The day worked can't be after today." }); return; }
      // The server works out the days; any days the phone sent are ignored.
      delete incoming.scheduledDates;
      delete incoming.calendarStart;
    }
    const skipping = body.data.done === true && skipReason !== undefined;
    if (skipping && !skipReason.trim()) {
      res.status(400).json({ error: "Say why the job is no longer needed." });
      return;
    }
    // Skipping marks the job done with the reason; putting it back clears the reason.
    // Harnold's own skips need no check from him.
    const skipFields = skipping && !existing.done
      ? { skippedReason: skipReason.trim().slice(0, 200), skippedById: member.clerkId, skippedByName: member.displayName, skipCheckedAt: isMaster(member) ? new Date().toISOString() : null }
      : body.data.done === false && existing.skippedReason
        ? { skippedReason: "", skippedById: "", skippedByName: "", skipCheckedAt: null }
        : {};
    if (incoming.calendarStart === "" && incoming.scheduledDates === undefined) delete incoming.calendarStart;
    // The mirror case: phones on an older app added an empty date list to
    // every change (a tick, a new priority). Alone, that is not an unschedule
    // either. Treating it as one wiped one-off tasks' dates on completion and
    // refused completions of recurring tasks.
    if (incoming.scheduledDates?.length === 0 && incoming.calendarStart === undefined) delete incoming.scheduledDates;
    // Only Harnold sets these; a worker's phone may still send them back unchanged.
    if (!isMaster(member)) {
      delete incoming.doBy;
      delete incoming.estimatedHours;
      delete incoming.fixedDate;
      delete incoming.weatherNeed;
    }
    const sheetInput = calendarLinked
      ? withoutClearedCalendarDate(normalizeSheetTaskInput(incoming))
      : normalizeSheetTaskInput(incoming);
    // A worker may change a job's days within the move rules. Unchanged
    // dates (older phones send them with every tick) are not a move.
    let workerMove: { fromDates: string[]; toDates: string[] } | undefined;
    if (!isMaster(member) && sheetInput.scheduledDates !== undefined) {
      const fromDates = currentTaskDates(existing);
      const toDates = sheetInput.scheduledDates;
      if (!sameDates(fromDates, toDates)) {
        const check = checkWorkerMove(existing, fromDates, toDates, aucklandToday());
        if (!check.ok) {
          res.status(check.status).json({ error: check.error });
          return;
        }
        workerMove = { fromDates, toDates: [...new Set(toDates)].sort() };
      }
    }
    // Partly done: the job stays open and carries on to another day. Crew carry-ons go to Harnold to check.
    let partlyMove: { fromDates: string[]; toDates: string[]; note: string; workedDay: string } | undefined;
    let partlyFields: { scheduledDates?: string[]; calendarStart?: string } = {};
    if (partlyDone) {
      const fromDates = currentTaskDates(existing);
      let toDates = fromDates;
      let carryOn = partlyDone.next ? "" : partlyDone.carryOn;
      if (partlyDone.next) {
        // The phone's day may be stale (another person carried on, or the save waited offline): work it out from the job as it is now.
        const choice = partlyDoneChoice(existing, aucklandToday(), member.workDays?.length ? member.workDays : DEFAULT_WORK_DAYS);
        if ("blocked" in choice) { res.status(403).json({ error: choice.blocked }); return; }
        if ("none" in choice) { res.status(400).json({ error: "No working day before the do by date. Pick a day or leave it for Harnold." }); return; }
        carryOn = "planned" in choice ? choice.planned : choice.next;
      }
      if (carryOn) {
        const check = checkPartlyDone(existing, aucklandToday(), carryOn);
        if (!check.ok) { res.status(check.status).json({ error: check.error }); return; }
        toDates = check.toDates;
        partlyFields = { scheduledDates: toDates, calendarStart: toDates[0] };
      }
      const note = partlyDone.note?.trim() ?? "";
      partlyMove = { fromDates, toDates, note, workedDay: partlyDone.day };
    }
    const assignments = isMaster(member) ? await authorizedAssignments(body.data, existing) : undefined;
    if (assignments === null) {
      res.status(400).json({ error: "Every assignee must be a current or invited farm team member." });
      return;
    }
    const effectiveRecurrence = sheetInput.recurrence ?? existing.recurrence ?? (existing.repeatWeekly ? "weekly" : "none");
    const effectiveCalendarStart = sheetInput.calendarStart ?? (existing.calendarStart || taskScheduledDates(existing)[0]);
    if (effectiveRecurrence !== "none" && !effectiveCalendarStart) {
      res.status(400).json({ error: effectiveRecurrence === "weekly"
        ? "Weekly tasks require a scheduled calendar start."
        : "Recurring tasks require a scheduled calendar start." });
      return;
    }
    if (calendarLinked) {
      // A calendar event has one date. Moves from the planner can arrive as
      // [old day, new day]; treat that as a move to the day chosen.
      const requested = { calendarStart: body.data.calendarStart, scheduledDates: sheetInput.scheduledDates };
      const collapsed = singleCalendarDate(existing, requested);
      if (collapsed && "error" in collapsed) {
        res.status(400).json({ error: collapsed.error });
        return;
      }
      if (collapsed) {
        const schedule = sheetInput as { calendarStart?: string; scheduledDates?: string[] };
        schedule.scheduledDates = [collapsed.date];
        // Keep a chosen time on that day; otherwise move by date (the event keeps its time).
        const rawStart = body.data.calendarStart ?? "";
        schedule.calendarStart = rawStart.includes("T") && aucklandDayKey(rawStart) === collapsed.date
          ? new Date(rawStart).toISOString()
          : collapsed.date;
      }
    }
    const effectiveScheduledDates = sheetInput.scheduledDates ?? taskScheduledDates(existing);
    if (effectiveScheduledDates.length > 1 && (calendarLinked || effectiveRecurrence !== "none")) {
      res.status(400).json({ error: calendarLinked
        ? "Imported calendar tasks cannot use linked scheduled dates."
        : "Recurring tasks cannot use linked scheduled dates." });
      return;
    }
    if (body.data.baseUpdatedAt && new Date(existing.updatedAt).getTime() !== new Date(body.data.baseUpdatedAt).getTime()) {
      // A stale retry may be the completion whose first response failed after
      // persisting Done. Reconcile only that idempotent completion intent; all
      // other stale edits retain normal optimistic-concurrency protection.
      // A Partly done on its own works its days out from the job as it is now, so a late one is still safe to save.
      const partlyOnly = Boolean(partlyDone) && Object.keys(incoming).every((key) =>
        ["task", "baseUpdatedAt", "clientOperationId", "clientTaskId"].includes(key),
      ) && body.data.task === existing.task;
      const completionOnly = Object.keys(incoming).every((key) =>
        ["task", "done", "baseUpdatedAt", "clientOperationId", "clientTaskId"].includes(key),
      ) && body.data.task === existing.task;
      if (completionOnly && body.data.done === true && existing.done) {
        await appendCompletionRecord(completionRecord(existing, member, body.data.clientOperationId));
        await ensureNextOccurrence(existing);
        res.json(UpdateFarmTaskResponse.parse((await withAttachments([existing], member))[0]));
        return;
      }
      if (!partlyOnly) {
        res.status(409).json({ error: "This task changed on the server.", currentTask: await withAttachments([existing], member).then((items) => items[0]) });
        return;
      }
    }
    const input = isMaster(member)
      ? { ...sheetInput, ...(assignments ?? {}), ...skipFields, ...partlyFields }
      : {
        task: body.data.task,
        done: body.data.done,
        subtasks: body.data.subtasks,
        notes: body.data.notes,
        // Until it is approved, a job is still the worker's own to put in the right place.
        ...(existing.reviewStatus === "pending" && existing.submittedById === member.clerkId ? whereOf(sheetInput) : {}),
        reviewStatus: existing.reviewStatus === "pending" ? "pending" as const : existing.reviewStatus,
        ...(workerMove ? { scheduledDates: workerMove.toDates, calendarStart: workerMove.toDates[0] } : {}),
        ...skipFields,
        ...partlyFields,
      };
    if (isMaster(member) && calendarLinked) {
      // Changes to an imported calendar task are written to its Google
      // Calendar event first, so the calendar sync keeps them.
      const change = calendarChangeFor(existing, sheetInput as Partial<SheetTask>);
      if ("error" in change) {
        res.status(400).json({ error: change.error });
        return;
      }
      if (Object.keys(change).length) {
        try {
          Object.assign(input, await writeBackToCalendar(existing, change));
        } catch (error) {
          if (error instanceof CalendarWritebackError) {
            res.status(error.status === 403 ? 403 : 400).json({ error: error.message });
            return;
          }
          throw error;
        }
      }
    }
    if (partlyMove?.note) {
      // Before the job itself: if this fails nothing has changed, and the phone sends it all again.
      // Kept with the crew notes, so the job's own notes and its calendar event stay as Harnold wrote them.
      await saveCrewNote({
        id: body.data.clientOperationId ?? randomUUID(), taskId: existing.id, taskTitle: existing.task, memberId: member.clerkId, memberName: member.displayName ?? "",
        text: `Partly done ${shortDayLabel(partlyMove.workedDay)}. What's left: ${partlyMove.note}`, writtenAt: new Date(), seen: true,
      });
    }
    const task = await updateSheetTask(
      params.data.taskId,
      input,
      body.data.clientOperationId
        ? { operationId: body.data.clientOperationId, memberId: member.clerkId }
        : undefined,
    );
    if (!task) {
      res.status(404).json({ error: "Task not found in the connected Google Sheet." });
      return;
    }
    if (!existing.done && task.done) {
      await appendCompletionRecord(completionRecord(task, member, body.data.clientOperationId));
      try {
        await clearPinsForTask(task.id);
      } catch (error) {
        // Done is saved; a stale pin only lingers until the next pin.
        req.log.warn({ err: error }, "Could not clear pins for a finished job");
      }
    }
    if (workerMove) {
      try {
        await recordTaskMove({
          taskId: task.id,
          taskTitle: task.task,
          movedById: member.clerkId,
          movedByName: member.displayName,
          ...workerMove,
        });
      } catch (error) {
        // The move itself is saved; only Harnold's note of it failed.
        req.log.error({ err: error }, "Could not record task move");
      }
    }
    if (partlyMove && !isMaster(member)) {
      try {
        await recordTaskMove({ taskId: task.id, taskTitle: task.task, movedById: member.clerkId, movedByName: member.displayName, kind: "partly", ...partlyMove });
      } catch (error) {
        // The job is saved; only Harnold's note of it failed.
        req.log.error({ err: error }, "Could not record partly done");
      }
    }
    // A Sheet row is one occurrence. Completing a recurring manual row creates
    // exactly one deterministic next occurrence, so historical completions
    // remain visible and retries/list refreshes cannot synthesize duplicates.
    // This deliberately also runs when a retry sees the task already done:
    // the prior PATCH may have persisted completion before Sheets rejected the
    // follow-up write. createSheetTask's stable-ID lock makes it safe under
    // concurrent duplicate completion requests.
    await ensureNextOccurrence(task);
    queueDailyPlanRefresh(`task-update:${member.clerkId}`);
     const response = UpdateFarmTaskResponse.parse((await withAttachments([task], member))[0]);
     if (body.data.clientOperationId) {
       await writeMutationReceipt(body.data.clientOperationId, task.id, response, member.clerkId, "update");
     }
     res.json(response);
  } catch (error) {
    if (
      error instanceof Error
      && (
        error.message.includes("Calendar start")
        || error.message.includes("Scheduled dates")
        || error.message.includes("at most")
        || error.message.includes("Weekly tasks")
        || error.message.includes("Recurring tasks")
        || error.message.includes("Hours must")
        || error.message.includes("Do-by must")
        || error.message.includes("Weather need must")
        || error.message.includes("at most 10 places")
      )
    ) {
      res.status(400).json({ error: error.message });
      return;
    }
    req.log.error({ err: error }, "Could not update Google Sheets task");
    res.status(502).json({ error: "Could not update this task in the connected Google Sheet." });
  }
});

const MOVES_MASTER_ONLY = "Only Harnold can see moves.";

/** Jobs a worker sees: approved jobs given to them, and their own jobs still waiting for Harnold. */

/**
 * Sets the order jobs are done in on one day. The listed jobs take the spots
 * they already hold, in the new order, so a worker reordering their own jobs
 * never pushes anyone else's job around. Not a move: Harnold is not told.
 */
router.put("/tasks/day-order", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  const body = SetTaskDayOrderBody.safeParse(req.body);
  const date = body.success ? body.data.date : "";
  if (!body.success || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) {
    res.status(400).json({ error: "Pick a valid day." });
    return;
  }
  const wanted = [...new Set(body.data.taskIds)];
  try {
    const tasks = await listSheetTasks();
    // The same jobs the worker sees in their list, their own waiting ones included.
    const visible = (task: SheetTask) => isMaster(member) || workerSees(task, member.clerkId);
    const day = sortDay(date, tasks.filter((task) => task.reviewStatus !== "rejected" && taskDays(task).includes(date)));
    const onDay = new Map(day.map((task) => [task.id, task]));
    if (!wanted.length || wanted.some((id) => !onDay.has(id) || !visible(onDay.get(id)!))) {
      res.status(400).json({ error: "Those jobs are not all on that day." });
      return;
    }
    const wantedSet = new Set(wanted);
    const queue = [...wanted];
    const ordered = day.map((task) => wantedSet.has(task.id) ? onDay.get(queue.shift()!)! : task);
    const positions = Object.fromEntries(ordered.map((task, index) => [task.id, index + 1]));
    await setDayOrder(date, positions);
    res.json(SetTaskDayOrderResponse.parse({ date, taskIds: ordered.filter(visible).map((task) => task.id) }));
  } catch (error) {
    req.log.error({ err: error }, "Could not save the day order");
    res.status(502).json({ error: "Could not save the order." });
  }
});

router.get("/tasks/moves", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  if (!isMaster(member)) { res.status(403).json({ error: MOVES_MASTER_ONLY }); return; }
  try {
    // Read the flag by hand: a coerced boolean would treat "false" as true.
    const unseenOnly = req.query.unseen === "true";
    const moves = await listTaskMoves({ unseenOnly });
    const unseenCount = unseenOnly
      ? moves.length
      : moves.filter((move) => move.seenAt === null && move.undoneAt === null).length;
    res.set("Cache-Control", "no-store");
    res.json(ListTaskMovesResponse.parse({ moves, unseenCount }));
  } catch (error) {
    req.log.error({ err: error }, "Could not read task moves");
    res.status(502).json({ error: "Could not read job moves." });
  }
});

router.post("/tasks/moves/:moveId/seen", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  if (!isMaster(member)) { res.status(403).json({ error: MOVES_MASTER_ONLY }); return; }
  try {
    const move = await markTaskMoveSeen(String(req.params.moveId));
    if (!move) { res.status(404).json({ error: "Move not found." }); return; }
    res.json(MarkTaskMoveSeenResponse.parse(move));
  } catch (error) {
    req.log.error({ err: error }, "Could not mark task move seen");
    res.status(502).json({ error: "Could not update this move." });
  }
});

router.post("/tasks/moves/:moveId/undo", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  if (!isMaster(member)) { res.status(403).json({ error: MOVES_MASTER_ONLY }); return; }
  try {
    const move = await findTaskMove(String(req.params.moveId));
    if (!move) { res.status(404).json({ error: "Move not found." }); return; }
    if (move.undoneAt) { res.status(409).json({ error: "Already moved back." }); return; }
    const existing = await findSheetTask(move.taskId);
    if (!existing) { res.status(404).json({ error: "Task not found." }); return; }
    if (!sameDates(currentTaskDates(existing), move.toDates)) {
      res.status(409).json({ error: "This job changed after the move. Check it and move it by hand." });
      return;
    }
    const task = await updateSheetTask(move.taskId, {
      task: existing.task,
      scheduledDates: move.fromDates,
      calendarStart: move.fromDates[0] ?? "",
    });
    if (!task) { res.status(404).json({ error: "Task not found." }); return; }
    // A second tap at the same moment finds it already undone; the dates are the same either way.
    await markTaskMoveUndone(move.id);
    queueDailyPlanRefresh(`task-move-undo:${member.clerkId}`);
    res.json(UndoTaskMoveResponse.parse((await withAttachments([task], member))[0]));
  } catch (error) {
    req.log.error({ err: error }, "Could not undo task move");
    res.status(502).json({ error: "Could not move this job back." });
  }
});

router.get("/tasks/pending", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
   if (!isMaster(member)) {
     res.status(403).json({ error: "Only a farm manager can review worker submissions." });
    return;
  }
  try {
    const tasks = (await listSheetTasks()).filter((task) => task.reviewStatus === "pending");
    res.set("Cache-Control", "no-store");
    res.json({ tasks: await withAttachments(tasks, member), pendingCount: tasks.length });
  } catch (error) {
    req.log.error({ err: error }, "Could not read pending worker tasks");
    res.status(502).json({ error: "Could not read pending worker submissions." });
  }
});

async function reviewTask(
  req: Request,
  res: Response,
  status: "approved" | "rejected",
): Promise<void> {
  const member = await requireMember(req, res);
  if (!member) return;
   if (!isMaster(member)) {
     res.status(403).json({ error: "Only a farm manager can review worker submissions." });
    return;
  }
  const taskId = typeof req.params.taskId === "string" ? req.params.taskId : "";
  const current = (await listSheetTasks()).find((task) => task.id === taskId);
  if (!current) { res.status(404).json({ error: "Pending task not found." }); return; }
  if (current.reviewStatus !== "pending") {
    res.status(409).json({ error: "This submission has already been reviewed." });
    return;
  }
  const note = typeof req.body?.reviewNote === "string" ? req.body.reviewNote.trim().slice(0, 500) : "";
  if (status === "rejected" && !note) {
    res.status(400).json({ error: "Add a short reason when rejecting a task." });
    return;
  }
  try {
    const updated = await updateSheetTask(taskId, {
      reviewStatus: status,
      reviewNote: note,
      reviewedAt: new Date().toISOString(),
    });
    if (!updated) { res.status(404).json({ error: "Pending task not found." }); return; }
    queueDailyPlanRefresh(`task-review:${member.clerkId}`);
    res.json(UpdateFarmTaskResponse.parse((await withAttachments([updated], member))[0]));
  } catch (error) {
    req.log.error({ err: error, taskId, status }, "Could not review worker task");
    res.status(502).json({ error: "Could not save the task review." });
  }
}

router.put("/tasks/:taskId/hours/me", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  const body = SetMyTaskHoursBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Send a day and the hours worked." }); return; }
  const checked = checkHours(body.data, aucklandToday());
  if ("error" in checked) { res.status(400).json({ error: checked.error }); return; }
  try {
    const task = await findSheetTask(req.params.taskId);
    if (!task) { res.status(404).json({ error: "Job not found." }); return; }
    const onJob = isMaster(member) || taskAssignedTo(task, member.clerkId) || task.submittedById === member.clerkId;
    if (!onJob) { res.status(403).json({ error: "You can only record hours on your own jobs." }); return; }
    const saved = await recordHours({
      memberId: member.clerkId, memberName: member.displayName, taskId: task.id, taskTitle: task.task,
      date: body.data.date, minutes: checked.minutes, note: body.data.note?.trim() ?? "", activity: body.data.activity?.trim(), category: task.group,
      byId: member.clerkId, byName: member.displayName,
    });
    res.json(workedHoursReply(saved, member.clerkId, member.displayName, body.data.date));
  } catch (error) {
    if (error instanceof MonthApprovedError) { res.status(409).json({ error: error.message }); return; }
    req.log.error({ err: error }, "Could not save hours");
    res.status(502).json({ error: "Could not save the hours." });
  }
});

router.get("/tasks/skipped", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  if (!isMaster(member)) { res.status(403).json({ error: "Only Harnold checks skipped jobs." }); return; }
  try {
    const skipped = (await listSheetTasks()).filter((task) => task.skippedReason && !task.skipCheckedAt);
    res.set("Cache-Control", "no-store");
    res.json(ListSkippedFarmTasksResponse.parse({ tasks: await withAttachments(skipped, member), uncheckedCount: skipped.length }));
  } catch (error) {
    req.log.error({ err: error }, "Could not list skipped jobs");
    res.status(502).json({ error: "Could not load the skipped jobs." });
  }
});

router.post("/tasks/:taskId/skip-checked", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  if (!isMaster(member)) { res.status(403).json({ error: "Only Harnold checks skipped jobs." }); return; }
  try {
    const existing = await findSheetTask(req.params.taskId);
    if (!existing) { res.status(404).json({ error: "Job not found." }); return; }
    const task = await updateSheetTask(existing.id, { task: existing.task, skipCheckedAt: new Date().toISOString() });
    if (!task) { res.status(404).json({ error: "Job not found." }); return; }
    res.json(MarkSkipCheckedResponse.parse((await withAttachments([task], member))[0]));
  } catch (error) {
    req.log.error({ err: error }, "Could not mark a skip as checked");
    res.status(502).json({ error: "Could not save the check." });
  }
});

router.post("/tasks/:taskId/approve", async (req, res): Promise<void> => reviewTask(req, res, "approved"));
router.post("/tasks/:taskId/reject", async (req, res): Promise<void> => reviewTask(req, res, "rejected"));

router.delete("/tasks/:taskId", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  if (!isMaster(member)) { res.status(403).json({ error: "Only the farm owner can delete tasks." }); return; }
  const params = DeleteFarmTaskParams.safeParse(req.params);
  if (!params.success) {
    req.log.warn({ errors: params.error.message }, "Invalid task deletion");
    res.status(400).json({ error: params.error.message });
    return;
  }

  try {
    const operationId = req.get("Idempotency-Key")?.trim().slice(0, 200) ?? "";
    if (operationId) {
      const receipt = await readMutationReceipt(operationId, member.clerkId, "delete", params.data.taskId);
      if (receipt) {
        res.sendStatus(204);
        return;
      }
    }
    const deleted = await deleteSheetTask(
      params.data.taskId,
      operationId ? { operationId, memberId: member.clerkId } : undefined,
    );
    if (!deleted) {
      res.status(404).json({ error: "Task not found in the connected Google Sheet." });
      return;
    }
    queueDailyPlanRefresh(`task-delete:${member.clerkId}`);
    res.sendStatus(204);
  } catch (error) {
    req.log.error({ err: error }, "Could not delete Google Sheets task");
    res.status(502).json({ error: "Could not delete this task from the connected Google Sheet." });
  }
});

router.get("/tasks/summary", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  try {
    const allTasks = await listSheetTasks();
    const tasks = isMaster(member) ? allTasks : allTasks.filter((task) => taskAssignedTo(task, member.clerkId));
    const now = new Date();
    const currentMonth = new Intl.DateTimeFormat("en-US", { month: "long" }).format(now).toLowerCase();
    const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const summary = {
      total: tasks.length,
      open: tasks.filter((task) => !task.done).length,
      // A skipped job is closed but not work done.
      done: tasks.filter((task) => task.done && !task.skippedReason).length,
      highPriority: tasks.filter((task) => !task.done && (task.urgency === "Urgent" || task.urgency === "High")).length,
      dueThisMonth: tasks.filter((task) => !task.done && (task.month.toLowerCase().includes(currentMonth) || task.month === currentMonthKey)).length,
      workerProgress: isMaster(member) ? (await db.select().from(farmMembers)).filter((worker) => worker.role === "worker").map((worker) => {
        const workerIds = [worker.clerkId, worker.invitationId].filter((id): id is string => Boolean(id));
        const assigned = allTasks.filter((task) => workerIds.some((id) => taskAssignedTo(task, id)));
        return { workerId: worker.clerkId, workerName: worker.displayName, total: assigned.length, done: assigned.filter((task) => task.done && !task.skippedReason).length };
      }) : [],
    };
    res.set("Cache-Control", "no-store");
    res.json(GetFarmTaskSummaryResponse.parse(summary));
  } catch (error) {
    req.log.error({ err: error }, "Could not summarize Google Sheets tasks");
    res.status(502).json({ error: "Could not read the connected Google Sheet." });
  }
});

router.get("/tasks/monthly-summary", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  const query = GetFarmMonthlySummaryQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: "Choose a valid calendar month in YYYY-MM format." });
    return;
  }
  try {
    const [allTasks, allCompletions] = await Promise.all([
      listSheetTasks(),
      listCompletionRecords(),
    ]);
    const canSeeTask = (task: SheetTask) =>
      isMaster(member) || taskAssignedTo(task, member.clerkId);
    const canSeeCompletion = (record: Awaited<ReturnType<typeof listCompletionRecords>>[number]) =>
      isMaster(member)
      || record.completedById === member.clerkId
      || record.assigneeIds.includes(member.clerkId);
    const visibleTasks = allTasks.filter((task) =>
      task.reviewStatus === "approved" && canSeeTask(task));
    const visibleCompletions = allCompletions.filter(canSeeCompletion);
    const month = query.data.month;
    const scheduledTasks = visibleTasks.filter((task) =>
      taskScheduledDates(task).some((date) => date.startsWith(month))
      || (!task.calendarStart && task.month === month));
    const completions = visibleCompletions.filter((record) =>
      record.outcome !== "skipped" && aucklandDateKey(record.completedAt).startsWith(month));
    const completedTaskIds = new Set(visibleCompletions.map(({ taskId }) => taskId));
    const today = aucklandDateKey(new Date().toISOString());
    const outstandingTasks = scheduledTasks.filter(({ done }) => !done);
    const dueKey = (task: SheetTask) =>
      taskScheduledDates(task)[0] ?? (task.calendarStart ? aucklandDateKey(task.calendarStart) : `${task.month}-31`);
    const countBy = <T>(items: T[], keyFor: (item: T) => string) =>
      [...items.reduce((counts, item) => {
        const key = keyFor(item).trim() || "Not specified";
        counts.set(key, (counts.get(key) ?? 0) + 1);
        return counts;
      }, new Map<string, number>())]
        .map(([name, completed]) => ({ name, completed }))
        .sort((left, right) => right.completed - left.completed || left.name.localeCompare(right.name));
    const workerCounts = new Map<string, { workerId: string; workerName: string; completed: number }>();
    for (const record of completions) {
      const workerId = record.completedById || record.completedByName;
      const current = workerCounts.get(workerId);
      if (current) current.completed += 1;
      else workerCounts.set(workerId, {
        workerId: record.completedById,
        workerName: record.completedByName || "Unknown worker",
        completed: 1,
      });
    }
    const summary = {
      month,
      scheduled: scheduledTasks.length,
      completed: completions.length,
      completionRate: scheduledTasks.length ? Math.min(1, completions.length / scheduledTasks.length) : 0,
      outstanding: outstandingTasks.length,
      overdue: outstandingTasks.filter((task) => dueKey(task) < today).length,
      completionDateUnknown: scheduledTasks.filter((task) => task.done && !completedTaskIds.has(task.id)).length,
      workers: [...workerCounts.values()].sort((left, right) =>
        right.completed - left.completed || left.workerName.localeCompare(right.workerName)),
      groups: countBy(completions, ({ group }) => group),
      locations: countBy(completions, ({ location }) => location),
      completions,
    };
    res.set("Cache-Control", "no-store");
    res.json(GetFarmMonthlySummaryResponse.parse(summary));
  } catch (error) {
    req.log.error({ err: error }, "Could not summarize monthly Google Sheets completions");
    res.status(502).json({ error: "Could not read completion history from the connected Google Sheet." });
  }
});

export default router;