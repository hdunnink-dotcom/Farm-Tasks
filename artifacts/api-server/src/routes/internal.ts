import { timingSafeEqual } from "node:crypto";
import { Router, type IRouter } from "express";
import { CALENDAR_LINK_ON } from "@workspace/planner-rules";
import { scanTaskSourcesIfDue } from "../lib/claude-task-planner";
import { runScheduledDailyPlanCheck } from "../lib/daily-plan";
import { logger } from "../lib/logger";
import { sendMorning } from "../lib/morning";
import { syncOrchardCalendar } from "../lib/orchard-calendar";
import { isPracticeCopy } from "../lib/practice";
import { processTaskOutbox } from "../lib/task-outbox";
import { remindAboutHours } from "../lib/work-days";

/**
 * Background work for hosts that scale to zero (Google Cloud Run). Cloud
 * Scheduler calls POST /api/internal/tick every 30 minutes with the shared
 * secret; each job runs inside the request so it gets CPU time.
 */
const router: IRouter = Router();

function authorised(header: string | undefined): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || !header) return false;
  const expected = Buffer.from(secret);
  const actual = Buffer.from(header);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

async function step<T>(name: string, run: () => Promise<T>): Promise<{ ok: boolean; result?: T; error?: string }> {
  try {
    return { ok: true, result: await run() };
  } catch (error) {
    logger.warn({ err: error, job: name }, "Scheduled job failed");
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

router.post("/internal/tick", async (req, res) => {
  if (!authorised(req.header("x-farm-cron-secret"))) {
    res.status(401).json({ error: "Unauthorised" });
    return;
  }
  if (isPracticeCopy()) { res.json({ practice: true }); return; }
  const outbox = await step("sheet-outbox", processTaskOutbox);
  // The calendar link is off: the app is the plan and the calendar is kept as a backup.
  const calendar = await step("calendar-sync", async () => {
    if (!CALENDAR_LINK_ON) return "off" as const;
    const result = await syncOrchardCalendar();
    return { created: result.created, updated: result.updated, cancelled: result.cancelled, errors: result.errors };
  });
  const planner = await step("claude-scan", () => scanTaskSourcesIfDue());
  const dailyPlan = await step("daily-plan", () => runScheduledDailyPlanCheck());
  const morning = await step("morning-reminder", () => sendMorning());
  const hoursReminder = await step("hours-reminder", () => remindAboutHours());
  const summary = { outbox, calendar, planner, dailyPlan, morning, hoursReminder };
  logger.info(summary, "Scheduled tick finished");
  res.json(summary);
});

export default router;
