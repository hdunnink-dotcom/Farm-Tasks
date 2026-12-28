import { randomUUID } from "node:crypto";
import { currentCategory, MAIN_CATEGORIES } from "@workspace/planner-rules";
import { db, farmMembers } from "@workspace/db";
import { INTERNAL_AUTH_HEADER, internalMemberToken } from "./internal-auth";
import { loadPastJobs } from "./past-hours";
import { listPlaces } from "./places";

/**
 * Full planner tools for the Claude connector. Every change goes through the
 * app's own /api/tasks endpoints (in-process loopback), so it follows exactly
 * the same rules as an edit in the planner: validation, assignment checks,
 * completion history, recurring next occurrences, Sheet sync and daily plan.
 */

type Json = Record<string, unknown>;
type ToolResult = { text: string; isError?: boolean };

const DATE = { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "Auckland date, YYYY-MM-DD" };
const RECURRENCE = ["none", "weekly", "biweekly", "every4weeks", "monthly", "quarterly", "halfyearly", "yearly"];
const URGENCY = ["Urgent", "High", "Medium", "Low"];

const taskFields = {
  task: { type: "string", description: "Short task title" },
  group: { type: "string", description: `Main category: ${MAIN_CATEGORIES.join(", ")}. Leave out on a new task to have it picked from the title.` },
  workType: { type: "string", description: "Type of work within the category, e.g. Pruning, Hand release, Fence repair. Leave out on a new task to have it picked from the title." },
  urgency: { type: "string", enum: URGENCY },
  notes: { type: "string", description: "What the crew need in the field: instructions, rates, safety notes. No reasons, sources or remarks about other tasks." },
  location: { type: "string", description: "Where, in words. Leave out when places are given." },
  places: { type: "array", items: { type: "string" }, description: "The farm's own places, by name or id from farm_list_places. They show the job's area on the map and fill in the location. Empty array removes them." },
  dates: { type: "array", items: DATE, description: "Day(s) to do it. One date, or several linked days for multi-day work. Empty array unschedules." },
  time: { type: "string", pattern: "^\\d{2}:\\d{2}$", description: "Optional start time HH:MM (Auckland) on the first date" },
  assignees: { type: "array", items: { type: "string" }, description: "Team member names (or ids from farm_list_team). Empty array unassigns." },
  recurrence: { type: "string", enum: RECURRENCE, description: "Repeat after completion. Needs exactly one date." },
  steps: { type: "array", items: { type: "string" }, description: "Checklist steps (replaces existing steps)" },
  doBy: { type: "string", description: "Last day the job may be done on, YYYY-MM-DD. Empty string removes it. Workers can move the job to any day up to this." },
  estimatedHours: { type: ["number", "null"], description: "Hours per person per day, 0.25 to 24. Take it from farm_past_hours when a job like it was done before. Null removes it." },
  fixedDate: { type: "boolean", description: "True for spray windows, bookings and visits. Workers cannot move these." },
  weatherNeed: { type: "string", enum: ["", "dry", "calm", "evening"], description: "Weather the job needs. Empty means any." },
};

export const plannerTools = [
  {
    name: "farm_list_team",
    description: "List farm team members who can be assigned tasks (name, id, role, status).",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "farm_list_places",
    description: "List the farm's own places (orchard blocks, gullies, paddocks, plantings, buildings, water) with their ids, to set where a job is.",
    inputSchema: { type: "object", properties: { search: { type: "string", description: "Part of a name or folder" } } },
  },
  {
    name: "farm_list_tasks",
    description: "Find tasks in the Farm Planner. Filter by date range (scheduled day), group, assignee, text, or unscheduled only. Returns task ids for updating.",
    inputSchema: {
      type: "object",
      properties: {
        from: DATE, to: DATE,
        group: { type: "string" },
        assignee: { type: "string", description: "Team member name or id" },
        search: { type: "string", description: "Text in title or notes" },
        unscheduledOnly: { type: "boolean" },
        includeDone: { type: "boolean", description: "Default false" },
        limit: { type: "integer", minimum: 1, maximum: 300, description: "Default 80" },
      },
    },
  },
  {
    name: "farm_get_task",
    description: "Get one task with full notes, steps, places and the notes the crew left on it.",
    inputSchema: { type: "object", properties: { taskId: { type: "string" } }, required: ["taskId"] },
  },
  {
    name: "farm_past_hours",
    description: "How long earlier jobs really took: finished jobs like the one you describe, with the hours of everyone added up. Always look here before you plan a job or set its hours or number of days, and share the total between the people on it. Say it is a guess when nothing is found.",
    inputSchema: { type: "object", properties: { search: { type: "string", description: "The kind of work and the place, e.g. hand release gully 1" } }, required: ["search"] },
  },
  {
    name: "farm_create_task",
    description: "Add a task to the Farm Planner, optionally scheduled on day(s) and assigned to people. It appears in the planner straight away (no approval step).",
    inputSchema: {
      type: "object",
      properties: { ...taskFields, requestId: { type: "string", description: "Stable unique id so a retry does not create a duplicate" } },
      required: ["task"],
    },
  },
  {
    name: "farm_update_task",
    description: "Change a task: reschedule (dates/time), assign people, rename, change urgency, notes, steps or recurrence, or mark done/undone. Only send the fields to change. For tasks imported from Google Calendar, a new date/time, title, notes or location is also written to the calendar event (one date only; the read-only Hirshberg public feed can't be changed).",
    inputSchema: {
      type: "object",
      properties: { taskId: { type: "string" }, ...taskFields, done: { type: "boolean" } },
      required: ["taskId"],
    },
  },
  {
    name: "farm_complete_task",
    description: "Mark a task done (records it in completion history; recurring tasks create their next occurrence). Set done=false to reopen.",
    inputSchema: { type: "object", properties: { taskId: { type: "string" }, done: { type: "boolean" } }, required: ["taskId"] },
  },
  {
    name: "farm_delete_task",
    description: "Permanently delete a task. Confirm with the user before calling.",
    inputSchema: { type: "object", properties: { taskId: { type: "string" } }, required: ["taskId"] },
  },
  {
    name: "farm_list_shopping",
    description: "The farm's shopping list: what is still to buy, what is ordered, and what was bought in the last day. checkPortal means check the BioGro portal before buying.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "farm_add_shopping",
    description: "Put one thing on the shopping list. Use this for things to buy instead of making a task. The name of a stock product adds to that product's line.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "What to buy, up to 120 letters" },
        amount: { type: "string", description: "In words, e.g. 2 bags" },
        shop: { type: "string", description: "Where to buy it. Leave out for anywhere." },
        neededBy: { ...DATE, description: "Needed by, YYYY-MM-DD. Leave out to follow the job's day." },
        note: { type: "string" },
        taskId: { type: "string", description: "The task it is for" },
        requestId: { type: "string", description: "Stable unique id so a retry does not add it twice" },
      },
      required: ["name"],
    },
  },
  {
    name: "farm_mark_shopping",
    description: "Tick something on the shopping list: bought, ordered, removed, or needed to put it back. Only tick what the user says was done.",
    inputSchema: {
      type: "object",
      properties: {
        itemId: { type: "string" }, status: { type: "string", enum: ["bought", "ordered", "removed", "needed"] },
        stockAmount: { type: "number", minimum: 0, description: "For a stock product that was bought: how much goes on the count, in its own unit" },
      },
      required: ["itemId", "status"],
    },
  },
];

const SMALL_WORDS = new Set(["the", "and", "for", "with", "all", "around", "job", "jobs"]);

export const plannerToolNames = new Set(plannerTools.map((tool) => tool.name));

// ---------------------------------------------------------------------------

async function api(clerkId: string, method: string, path: string, body?: unknown): Promise<{ status: number; data: any }> {
  const port = process.env.PORT ?? "8080";
  const response = await fetch(`http://127.0.0.1:${port}/api${path}`, {
    method,
    headers: {
      [INTERNAL_AUTH_HEADER]: internalMemberToken(clerkId),
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: response.status, data };
}

async function findTask(clerkId: string, taskId: string): Promise<any | undefined> {
  const list = await api(clerkId, "GET", "/tasks");
  return (list.data?.tasks ?? []).find((item: any) => item.id === taskId);
}

function taskPath(taskId: string): string {
  return `/tasks/${encodeURIComponent(taskId)}`;
}

/** Auckland wall-clock date + time to a UTC instant. */
export function aucklandInstant(date: string, time: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const guess = Date.UTC(y!, m! - 1, d!, hh!, mm!);
  const offsetAt = (instant: number) => {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
      timeZone: "Pacific/Auckland", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
    }).formatToParts(new Date(instant)).map((part) => [part.type, part.value]));
    return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute)) - instant;
  };
  let instant = guess - offsetAt(guess);
  instant = guess - offsetAt(instant);
  return new Date(instant).toISOString();
}

type Member = { clerkId: string; displayName: string; email: string; role: string; status: string };

async function team(): Promise<Member[]> {
  const rows = await db.select().from(farmMembers);
  return rows.filter((row) => row.status === "active" || row.status === "invited");
}

function resolveAssignees(requested: string[], members: Member[]): { ids: string[] } | { error: string } {
  const ids: string[] = [];
  for (const raw of requested) {
    const value = raw.trim().toLowerCase();
    const matches = members.filter((member) =>
      member.clerkId.toLowerCase() === value
      || member.displayName.trim().toLowerCase() === value
      || member.email.trim().toLowerCase() === value
      || member.displayName.trim().toLowerCase().split(/\s+/)[0] === value);
    if (matches.length !== 1) {
      const names = members.map((member) => member.displayName).join(", ");
      return { error: matches.length ? `"${raw}" matches more than one person (${matches.map((m) => m.displayName).join(", ")}).` : `No team member called "${raw}". Team: ${names}.` };
    }
    ids.push(matches[0]!.clerkId);
  }
  return { ids: [...new Set(ids)] };
}

type PlaceRow = { id: string; name: string; group: string; subgroup: string; latitude: number | null; longitude: number | null; hidden: boolean };

/** Turns place names or ids into the job's places, its location text and its pin. */
export function placeFields(requested: string[], places: PlaceRow[]): Json | { error: string } {
  const plain = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");
  const picked: PlaceRow[] = [];
  for (const raw of requested) {
    const shown = places.filter((place) => !place.hidden);
    const matches = shown.filter((place) => place.id === raw.trim() || plain(place.name) === plain(raw));
    if (matches.length !== 1) {
      const near = (matches.length ? matches : shown.filter((place) => plain(place.name).includes(plain(raw)))).slice(0, 8)
        .map((place) => `${place.name} (${[place.group, place.subgroup].filter(Boolean).join(" ")}, ${place.id})`).join("; ");
      return { error: `${matches.length ? `"${raw}" is the name of more than one place. Use the id` : `No place called "${raw}"`}${near ? `: ${near}` : ". See farm_list_places"}.` };
    }
    if (!picked.includes(matches[0]!)) picked.push(matches[0]!);
  }
  const pin = picked.find((place) => place.latitude !== null && place.longitude !== null);
  return {
    placeIds: picked.map((place) => place.id),
    location: picked.map((place) => place.name).join(", "),
    latitude: pin?.latitude ?? null, longitude: pin?.longitude ?? null,
  };
}

function scheduleFields(args: Json): Json | { error: string } {
  if (args.dates === undefined) {
    if (args.time !== undefined) return { error: "Send dates together with time." };
    return {};
  }
  const dates = [...new Set((args.dates as string[]).map((date) => date.trim()))].sort();
  if (!dates.length) return { calendarStart: "", scheduledDates: [] };
  const time = typeof args.time === "string" && args.time ? args.time : "";
  return { calendarStart: time ? aucklandInstant(dates[0]!, time) : dates[0], scheduledDates: dates, month: dates[0]!.slice(0, 7) };
}

async function taskBody(args: Json, existingSteps?: Array<{ id: string; title: string; done: boolean }>): Promise<Json | { error: string }> {
  const body: Json = {};
  for (const field of ["task", "group", "workType", "urgency", "notes", "location", "recurrence", "done", "doBy", "estimatedHours", "fixedDate", "weatherNeed"]) {
    if (args[field] !== undefined) body[field] = args[field];
  }
  if (body.recurrence !== undefined) body.repeatWeekly = body.recurrence === "weekly";
  const schedule = scheduleFields(args);
  if ("error" in schedule) return schedule;
  Object.assign(body, schedule);
  if (args.assignees !== undefined) {
    const resolved = resolveAssignees(args.assignees as string[], await team());
    if ("error" in resolved) return resolved;
    body.assigneeIds = resolved.ids;
  }
  if (args.places !== undefined) {
    const placed = placeFields(args.places as string[], await listPlaces());
    if ("error" in placed) return placed;
    Object.assign(body, placed, typeof args.location === "string" && args.location.trim() ? { location: args.location } : {});
  }
  if (args.steps !== undefined) {
    body.subtasks = (args.steps as string[]).map((title, index) => ({
      id: `step-${index}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "work"}`,
      title,
      done: existingSteps?.find((step) => step.title === title)?.done ?? false,
    }));
  }
  return body;
}

function summarise(task: any, full = false): Json {
  const dates: string[] = task.scheduledDates?.length ? task.scheduledDates : task.calendarStart ? [String(task.calendarStart).slice(0, 10)] : [];
  const hasTime = typeof task.calendarStart === "string" && task.calendarStart.includes("T");
  return {
    id: task.id,
    task: task.task,
    group: task.group,
    ...(task.workType ? { workType: task.workType } : {}),
    urgency: task.urgency,
    done: task.done,
    dates,
    ...(hasTime ? { startsAt: new Date(task.calendarStart).toLocaleString("en-NZ", { timeZone: "Pacific/Auckland", dateStyle: "medium", timeStyle: "short" }) } : {}),
    assignees: task.assigneeNames?.length ? task.assigneeNames : task.assigneeName ? [task.assigneeName] : [],
    source: task.source,
    ...(task.recurrence && task.recurrence !== "none" ? { recurrence: task.recurrence } : {}),
    ...(task.location ? { location: task.location } : {}),
    ...(task.doBy ? { doBy: task.doBy } : {}),
    ...(typeof task.estimatedHours === "number" ? { estimatedHours: task.estimatedHours } : {}),
    ...(task.fixedDate ? { fixedDate: true } : {}),
    ...(task.weatherNeed ? { weatherNeed: task.weatherNeed } : {}),
    ...(task.pendingMove ? { movedBy: task.pendingMove.movedByName, movedFrom: task.pendingMove.fromDates } : {}),
    ...(task.reviewStatus && task.reviewStatus !== "approved" ? { reviewStatus: task.reviewStatus } : {}),
    notes: full ? task.notes : String(task.notes ?? "").slice(0, 160),
    ...(full && task.placeIds?.length ? { placeIds: task.placeIds } : {}),
    ...(full && task.crewNotes?.length ? { crewNotes: task.crewNotes.map((note: any) => `${note.memberName}, ${String(note.createdAt).slice(0, 10)}: ${note.text}`) } : {}),
    ...(full ? { steps: (task.subtasks ?? []).map((step: any) => `${step.done ? "[x]" : "[ ]"} ${step.title}`), updatedAt: task.updatedAt } : {}),
  };
}

function failure(result: { status: number; data: any }): ToolResult {
  const message = typeof result.data === "object" && result.data?.error ? result.data.error : `Request failed (${result.status}).`;
  return { isError: true, text: message };
}

export async function callPlannerTool(clerkId: string, name: string, rawArgs: unknown): Promise<ToolResult> {
  const args = (rawArgs && typeof rawArgs === "object" ? rawArgs : {}) as Json;
  switch (name) {
    case "farm_list_team": {
      const members = await team();
      return { text: JSON.stringify(members.map((m) => ({ id: m.clerkId, name: m.displayName, role: m.role, status: m.status }))) };
    }
    case "farm_list_places": {
      const needle = typeof args.search === "string" ? args.search.trim().toLowerCase() : "";
      const places = (await listPlaces()).filter((place) => !place.hidden && `${place.name} ${place.group} ${place.subgroup}`.toLowerCase().includes(needle));
      return { text: JSON.stringify(places.map(({ id, name, group, subgroup }) => ({ id, name, group, ...(subgroup ? { subgroup } : {}) }))) };
    }
    case "farm_list_tasks": {
      const result = await api(clerkId, "GET", "/tasks");
      if (result.status !== 200) return failure(result);
      let tasks: any[] = result.data.tasks ?? [];
      const includeDone = args.includeDone === true;
      if (!includeDone) tasks = tasks.filter((task) => !task.done);
      const datesOf = (task: any): string[] => task.scheduledDates?.length ? task.scheduledDates : task.calendarStart ? [String(task.calendarStart).slice(0, 10)] : [];
      if (args.unscheduledOnly) tasks = tasks.filter((task) => !datesOf(task).length);
      if (typeof args.from === "string") tasks = tasks.filter((task) => datesOf(task).some((date) => date >= (args.from as string)));
      if (typeof args.to === "string") tasks = tasks.filter((task) => datesOf(task).some((date) => date <= (args.to as string) && (typeof args.from !== "string" || date >= (args.from as string))));
      if (typeof args.group === "string") tasks = tasks.filter((task) => String(task.group).toLowerCase() === currentCategory(args.group as string).toLowerCase());
      if (typeof args.search === "string") {
        const needle = (args.search as string).toLowerCase();
        tasks = tasks.filter((task) => `${task.task} ${task.notes}`.toLowerCase().includes(needle));
      }
      if (typeof args.assignee === "string") {
        const resolved = resolveAssignees([args.assignee as string], await team());
        if ("error" in resolved) return { isError: true, text: resolved.error };
        tasks = tasks.filter((task) => (task.assigneeIds ?? [task.assigneeId]).includes(resolved.ids[0]));
      }
      tasks.sort((a, b) => (datesOf(a)[0] ?? "9999").localeCompare(datesOf(b)[0] ?? "9999"));
      const limit = typeof args.limit === "number" ? Math.min(300, Math.max(1, args.limit)) : 80;
      return { text: JSON.stringify({ total: tasks.length, shown: Math.min(limit, tasks.length), tasks: tasks.slice(0, limit).map((task) => summarise(task)) }) };
    }
    case "farm_list_shopping": {
      const result = await api(clerkId, "GET", "/shopping");
      if (result.status !== 200) return failure(result);
      const items = result.data.items.map((item: any) => Object.fromEntries(Object.entries({
        id: item.id, name: item.name, amount: item.amount, shop: item.shop, neededBy: item.by, note: item.note, status: item.status,
        checkPortal: item.checkPortal, taskId: item.taskId, job: item.taskName, addedBy: item.addedByName, stockUnit: item.unit,
      }).filter(([, value]) => value)));
      return { text: JSON.stringify({ shops: result.data.shops, items }) };
    }
    case "farm_add_shopping": {
      if (typeof args.name !== "string" || !args.name.trim()) return { isError: true, text: "Say what to buy." };
      const { name: _name, requestId, ...rest } = args;
      const id = (typeof requestId === "string" && requestId ? `claude-${requestId}` : `claude-${randomUUID()}`).slice(0, 100);
      const result = await api(clerkId, "POST", "/shopping", { ...rest, name: args.name, id });
      return result.status === 200 ? { text: JSON.stringify({ added: result.data }) } : failure(result);
    }
    case "farm_mark_shopping": {
      if (typeof args.itemId !== "string") return { isError: true, text: "itemId is required. See farm_list_shopping." };
      const { itemId, ...mark } = args;
      const result = await api(clerkId, "POST", `/shopping/${encodeURIComponent(itemId as string)}/mark`, mark);
      return result.status === 204 ? { text: "Saved." } : failure(result);
    }
    case "farm_get_task": {
      const task = typeof args.taskId === "string" ? await findTask(clerkId, args.taskId) : undefined;
      return task ? { text: JSON.stringify(summarise(task, true)) } : { isError: true, text: "Task not found." };
    }
    case "farm_past_hours": {
      const wanted = [...new Set((typeof args.search === "string" ? args.search : "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length >= 3 && !SMALL_WORDS.has(word)))];
      if (!wanted.length) return { isError: true, text: "Say what kind of work to look for." };
      const [result, members] = await Promise.all([api(clerkId, "GET", "/tasks"), team()]);
      if (result.status !== 200) return failure(result);
      const isManager = members.find((member) => member.clerkId === clerkId)?.role === "master";
      const found = (await loadPastJobs(result.data.tasks ?? [], isManager ? undefined : clerkId))
        .map((job) => ({ job, hits: wanted.filter((word) => `${job.title} ${job.workType}`.toLowerCase().includes(word)).length }))
        .filter(({ hits }) => hits > 0).sort((a, b) => b.hits - a.hits || b.job.date.localeCompare(a.job.date)).slice(0, 20);
      return { text: JSON.stringify(found.length
        ? { jobs: found.map(({ job }) => ({ task: job.title, workType: job.workType, totalHours: job.hours, lastDay: job.date })) }
        : { jobs: [], note: "No hours are written down for work like this yet, so any estimate is a guess." }) };
    }
    case "farm_create_task": {
      if (typeof args.task !== "string" || !args.task.trim()) return { isError: true, text: "A task title is required." };
      const body = await taskBody(args);
      if ("error" in body) return { isError: true, text: body.error as string };
      body.clientTaskId = typeof args.requestId === "string" && args.requestId ? `claude-${args.requestId}`.slice(0, 120) : `claude-${randomUUID()}`;
      const result = await api(clerkId, "POST", "/tasks", body);
      if (result.status !== 201 && result.status !== 200) return failure(result);
      return { text: JSON.stringify({ created: summarise(result.data) }) };
    }
    case "farm_update_task": {
      if (typeof args.taskId !== "string") return { isError: true, text: "taskId is required." };
      const existing = await findTask(clerkId, args.taskId);
      if (!existing) return { isError: true, text: "Task not found." };
      // Moving a timed task keeps its start time unless a new time is given.
      if (Array.isArray(args.dates) && args.dates.length && args.time === undefined && String(existing.calendarStart ?? "").includes("T")) {
        args.time = new Intl.DateTimeFormat("en-GB", { timeZone: "Pacific/Auckland", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(existing.calendarStart));
      }
      const body = await taskBody(args, existing.subtasks);
      if ("error" in body) return { isError: true, text: body.error as string };
      if (!Object.keys(body).length) return { isError: true, text: "Nothing to change." };
      body.task ??= existing.task;
      body.clientOperationId = `claude-${randomUUID()}`;
      const result = await api(clerkId, "PATCH", taskPath(args.taskId), body);
      if (result.status !== 200) return failure(result);
      return { text: JSON.stringify({ updated: summarise(result.data) }) };
    }
    case "farm_complete_task": {
      if (typeof args.taskId !== "string") return { isError: true, text: "taskId is required." };
      const existing = await findTask(clerkId, args.taskId);
      if (!existing) return { isError: true, text: "Task not found." };
      const result = await api(clerkId, "PATCH", taskPath(args.taskId), { task: existing.task, done: args.done !== false, clientOperationId: `claude-${randomUUID()}` });
      if (result.status !== 200) return failure(result);
      return { text: JSON.stringify({ updated: summarise(result.data) }) };
    }
    case "farm_delete_task": {
      if (typeof args.taskId !== "string") return { isError: true, text: "taskId is required." };
      const result = await api(clerkId, "DELETE", taskPath(args.taskId));
      if (result.status !== 204 && result.status !== 200) return failure(result);
      return { text: JSON.stringify({ deleted: args.taskId }) };
    }
    default:
      return { isError: true, text: `Unknown tool ${name}.` };
  }
}
