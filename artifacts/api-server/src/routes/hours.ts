import { Router, type IRouter } from "express";
import { ListHoursQueryParams, ListHoursResponse, SetMemberTaskHoursBody, SetMemberTaskHoursResponse, SetMyOtherHoursBody, SetMyOtherHoursResponse, SubmitMyDayBody, SubmitMyDayResponse } from "@workspace/api-zod";
import { aucklandDate, currentCategory } from "@workspace/planner-rules";
import { isMaster, requireMember } from "../lib/farm-access";
import { findSheetTask, listSheetTasks } from "../lib/farm-sheet";
import { listSubmittedDays, submitDay } from "../lib/work-days";
import { checkHours, findWorkEntry, isOtherHoursId, listHoursPeriod, otherHoursId, recordHours, saveOtherHours, workedHoursReply } from "../lib/work-entries";

const router: IRouter = Router();
const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** A pay period is at most a month; this leaves room for a two month check. */
const MAX_DAYS = 62;

function daysBetween(from: string, to: string): number {
  return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
}

/** A work type and activity make the title of hours not on a job. */
function otherHoursTitle(category: string, activity: string): string {
  return activity ? `${category}: ${activity}` : category;
}

const TAKEN = (title: string, who = "You already have") => `${who} hours for ${title} that day. Change that line instead.`;

type JobDetails = Map<string, { category: string; workType: string; location: string }>;

/** Each job's category, type of work and block. The hours still load when the job list can't be read. */
async function jobDetails(log: { warn: (data: unknown, message: string) => void }): Promise<JobDetails> {
  try {
    const tasks = await listSheetTasks();
    return new Map(tasks.map((task) => [task.id, { category: task.group ?? "", workType: task.workType ?? "", location: (task.location ?? "").trim() }]));
  } catch (err) {
    log.warn({ err }, "Could not read jobs for the hours");
    return new Map();
  }
}

/** Hours and their change history for a period. Crew only ever get their own. */
router.get("/hours", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  const query = ListHoursQueryParams.safeParse(req.query);
  if (!query.success || !DATE.test(query.data.from) || !DATE.test(query.data.to)
    || query.data.from > query.data.to || daysBetween(query.data.from, query.data.to) > MAX_DAYS) {
    res.status(400).json({ error: `Choose a period of up to ${MAX_DAYS} days.` });
    return;
  }
  const { from, to } = query.data;
  const memberId = isMaster(member) ? query.data.memberId || undefined : member.clerkId;
  try {
    const [period, jobs, days] = await Promise.all([listHoursPeriod(from, to, memberId), jobDetails(req.log), listSubmittedDays(from, to, memberId)]);
    const entries = period.entries.map((entry) => {
      if (isOtherHoursId(entry.taskId)) return { ...entry, location: "" };
      const job = jobs.get(entry.taskId);
      // Hours follow the job; what was saved with them is for a job that is gone.
      return { ...entry, category: job?.category || entry.category, activity: entry.activity || job?.workType || "", location: job?.location ?? "" };
    });
    res.set("Cache-Control", "no-store");
    res.json(ListHoursResponse.parse({ from, to, entries, history: period.history, days }));
  } catch (error) {
    req.log.error({ err: error }, "Could not list hours");
    res.status(502).json({ error: "Could not load the hours." });
  }
});

/** Submits my hours for a day. The total I saw must still be right, so nothing is submitted unseen. */
router.put("/hours/me/day", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  const body = SubmitMyDayBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Send the day and its hours." }); return; }
  // A day can add up to more than one entry may hold, so only the day itself is checked here.
  const checked = checkHours({ date: body.data.date, hours: 0 }, aucklandDate(new Date()), { anyDay: isMaster(member) });
  if ("error" in checked) { res.status(400).json({ error: checked.error }); return; }
  try {
    const day = await submitDay({ memberId: member.clerkId, memberName: member.displayName, date: body.data.date, hours: body.data.hours });
    if (!day) { res.status(409).json({ error: "Your hours for that day have changed. Check them and submit again." }); return; }
    res.json(SubmitMyDayResponse.parse(day));
  } catch (error) {
    req.log.error({ err: error }, "Could not submit the day");
    res.status(502).json({ error: "Could not submit your hours." });
  }
});

/**
 * My hours that are not on a job: a work type, an activity and a note. Harnold may save any day.
 * A change names the entry it changes (replacesTaskId), so a new activity moves it.
 */
router.put("/hours/me/other", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  const body = SetMyOtherHoursBody.safeParse(req.body);
  const category = body.success ? currentCategory(body.data.category) : "";
  if (!body.success || !category) { res.status(400).json({ error: "Send a day, the hours and a work type." }); return; }
  const replacesTaskId = body.data.replacesTaskId || undefined;
  if (replacesTaskId && !isOtherHoursId(replacesTaskId)) { res.status(400).json({ error: "Only hours not on a job can be changed here." }); return; }
  const checked = checkHours(body.data, aucklandDate(new Date()), { anyDay: isMaster(member) });
  if ("error" in checked) { res.status(400).json({ error: checked.error }); return; }
  const activity = body.data.activity?.trim() ?? "";
  const taskId = otherHoursId(category, activity);
  const taskTitle = otherHoursTitle(category, activity);
  const note = body.data.note?.trim() ?? "";
  try {
    const result = await saveOtherHours({
      memberId: member.clerkId, memberName: member.displayName, replacesTaskId, taskId, taskTitle, date: body.data.date, minutes: checked.minutes,
      note, activity, category, byId: member.clerkId, byName: member.displayName,
    });
    if ("error" in result) {
      if (result.error === "taken") res.status(409).json({ error: TAKEN(taskTitle) });
      else res.status(404).json({ error: "Hours not found." });
      return;
    }
    const reply = workedHoursReply(result.saved, member.clerkId, member.displayName, body.data.date);
    res.json(SetMyOtherHoursResponse.parse({ ...reply, taskId, taskTitle, note: result.saved?.note ?? note, category, location: "", activity }));
  } catch (error) {
    req.log.error({ err: error }, "Could not save other hours");
    res.status(502).json({ error: "Could not save the hours." });
  }
});

/** Harnold corrects someone's hours. The entry stays theirs; the history names him. */
router.put("/hours/:memberId/:taskId", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  if (!isMaster(member)) { res.status(403).json({ error: "Only Harnold can change someone else's hours." }); return; }
  const body = SetMemberTaskHoursBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Send a day and the hours worked." }); return; }
  const checked = checkHours(body.data, aucklandDate(new Date()), { anyDay: true });
  if ("error" in checked) { res.status(400).json({ error: checked.error }); return; }
  const { memberId, taskId } = req.params;
  try {
    if (isOtherHoursId(taskId)) {
      const entry = await findWorkEntry(memberId, taskId, body.data.date);
      if (!entry) { res.status(404).json({ error: "Hours not found." }); return; }
      // A new category or type of work moves the entry to the id it gives, so the person's own changes still find it.
      const activity = body.data.activity?.trim() ?? entry.activity;
      const category = body.data.category?.trim() || entry.category;
      const changed = activity !== entry.activity || category !== entry.category;
      const result = await saveOtherHours({
        memberId, memberName: entry.memberName, replacesTaskId: taskId,
        taskId: changed ? otherHoursId(category, activity) : taskId,
        taskTitle: changed ? otherHoursTitle(category, activity) : entry.taskTitle,
        date: body.data.date, minutes: checked.minutes, note: body.data.note?.trim() ?? entry.note, activity, category,
        byId: member.clerkId, byName: member.displayName,
      });
      if ("error" in result) {
        if (result.error === "taken") res.status(409).json({ error: TAKEN(otherHoursTitle(category, activity), `${entry.memberName} already has`) });
        else res.status(404).json({ error: "Hours not found." });
        return;
      }
      res.json(SetMemberTaskHoursResponse.parse(workedHoursReply(result.saved, memberId, entry.memberName, body.data.date)));
      return;
    }
    const task = await findSheetTask(taskId);
    if (!task) { res.status(404).json({ error: "Job not found." }); return; }
    const existing = await findWorkEntry(memberId, task.id, body.data.date);
    const index = (task.assigneeIds ?? []).indexOf(memberId);
    const memberName = existing?.memberName || (index >= 0 ? task.assigneeNames?.[index] : "") || (task.submittedById === memberId ? task.submittedByName ?? "" : "");
    const saved = await recordHours({
      memberId, memberName, taskId: task.id, taskTitle: task.task, date: body.data.date, minutes: checked.minutes,
      note: body.data.note?.trim() ?? existing?.note ?? "", activity: body.data.activity?.trim(), category: task.group, byId: member.clerkId, byName: member.displayName,
    });
    res.json(SetMemberTaskHoursResponse.parse(workedHoursReply(saved, memberId, memberName, body.data.date)));
  } catch (error) {
    req.log.error({ err: error }, "Could not change hours");
    res.status(502).json({ error: "Could not save the hours." });
  }
});

export default router;
