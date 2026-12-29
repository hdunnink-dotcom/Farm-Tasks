import { Router, type IRouter, type Request, type Response } from "express";
import {
  ApproveMonthResponse, GetMonthCheckResponse, GetMonthCompareResponse, GetMonthPayResponse, GetPaySettingsResponse, ListLeaveQueryParams, ListLeaveResponse, ReopenMonthResponse,
  SendMonthBody, SendMonthResponse, SetLeaveBody, SetLeaveResponse, UpdatePaySettingsBody, UpdatePaySettingsResponse, WriteMonthReviewResponse, WriteMonthToSheetResponse,
} from "@workspace/api-zod";
import { eq } from "drizzle-orm";
import { db, farmMembers, type FarmMember } from "@workspace/db";
import { aucklandDate, NOT_IN_BUDGET } from "@workspace/planner-rules";
import { BudgetSheetError } from "../lib/budget-sheet";
import { isHarnold, requireMember } from "../lib/farm-access";
import { GoogleNotConnectedError } from "../lib/google-connectors";
import { checkMonth, monthDates } from "../lib/month-check";
import { MonthApprovedError } from "../lib/month-lock";
import { MonthProblem, monthCompare, monthFile, monthPay, sendMonth, writeMonthToSheet } from "../lib/month-pay";
import { monthReview } from "../lib/month-review";
import { approveMonth, getMonth, getPaySettings, listLeave, monthEntries, reopenMonth, setLeave, updatePaySettings } from "../lib/months";
import { updateRoutinesTab } from "../lib/routines";
import { listClock } from "../lib/clock";
import { listSubmittedDays } from "../lib/work-days";
import { MAX_HOURS_A_DAY } from "../lib/work-entries";

const router: IRouter = Router();
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_LEAVE_DAYS = 100;

async function requireHarnold(req: Request, res: Response): Promise<FarmMember | null> {
  const member = await requireMember(req, res);
  if (!member) return null;
  if (isHarnold(member)) return member;
  res.status(403).json({ error: "Only Harnold can do this." });
  return null;
}

/** Harnold, and a month written as 2026-12. */
async function monthRequest(req: Request, res: Response): Promise<{ member: FarmMember; month: string; range: { from: string; to: string } } | null> {
  const member = await requireHarnold(req, res);
  if (!member) return null;
  const month = String(req.params.month);
  const range = monthDates(month);
  if (!range) { res.status(400).json({ error: "Choose a month." }); return null; }
  res.set("Cache-Control", "no-store");
  return { member, month, range };
}

/** Problems Harnold can solve keep their text; anything else gets the fallback. */
function fail(req: Request, res: Response, error: unknown, fallback: string): void {
  if (error instanceof MonthProblem || error instanceof MonthApprovedError) { res.status(409).json({ error: error.message }); return; }
  req.log.error({ err: error }, fallback);
  res.status(502).json({ error: error instanceof BudgetSheetError || error instanceof GoogleNotConnectedError ? error.message : fallback });
}

router.get("/hours/months/:month", async (req, res): Promise<void> => {
  const asked = await monthRequest(req, res);
  if (!asked) return;
  const { month, range: { from, to } } = asked;
  try {
    const today = aucklandDate(new Date());
    const [{ entries, history }, days, clocks, leave, state, settings, members] = await Promise.all([
      monthEntries(from, to), listSubmittedDays(from, to), listClock(from, to), listLeave(from, to), getMonth(month), getPaySettings(),
      db.select().from(farmMembers).where(eq(farmMembers.status, "active")),
    ]);
    res.json(GetMonthCheckResponse.parse({
      month, canApprove: today >= to,
      approvedAt: state?.approvedAt?.toISOString() ?? null, approvedByName: state?.approvedByName ?? "",
      sheetWrittenAt: state?.sheetWrittenAt?.toISOString() ?? null, sent: state?.sent ?? [],
      flags: checkMonth({ month, today, members, entries, history, days, leave, clocks, employees: new Set(Object.keys(settings.employeeCodes)) }),
      leftOutHours: entries.filter((entry) => NOT_IN_BUDGET.includes(entry.category)).reduce((sum, entry) => sum + entry.hours, 0),
      leave, writesToSheet: settings.writesToSheet, sheetLinked: Boolean(settings.budgetSheetId),
    }));
  } catch (error) {
    fail(req, res, error, "Could not check the month.");
  }
});

router.get("/hours/months/:month/compare", async (req, res): Promise<void> => {
  const asked = await monthRequest(req, res);
  if (!asked) return;
  try {
    res.json(GetMonthCompareResponse.parse(await monthCompare(asked.month)));
  } catch (error) {
    fail(req, res, error, "Could not read the budget sheet.");
  }
});

router.get("/hours/months/:month/pay", async (req, res): Promise<void> => {
  const asked = await monthRequest(req, res);
  if (!asked) return;
  try {
    res.json(GetMonthPayResponse.parse(await monthPay(asked.month)));
  } catch (error) {
    fail(req, res, error, "Could not read the pay details.");
  }
});

router.post("/hours/months/:month/review", async (req, res): Promise<void> => {
  const asked = await monthRequest(req, res);
  if (!asked) return;
  try {
    res.json(WriteMonthReviewResponse.parse(await monthReview(asked.month)));
  } catch (error) {
    fail(req, res, error, "Could not write the month up.");
  }
});

/** Fixes the hours, then writes them to the sheet. A sheet that fails doesn't undo the approval. */
router.post("/hours/months/:month/approve", async (req, res): Promise<void> => {
  const asked = await monthRequest(req, res);
  if (!asked) return;
  const { member, month, range } = asked;
  if (aucklandDate(new Date()) < range.to) { res.status(400).json({ error: "The month isn't finished yet." }); return; }
  try {
    await approveMonth(month, member.displayName);
    const settings = await getPaySettings();
    let messages: string[] = [];
    if (settings.writesToSheet && settings.budgetSheetId) {
      try {
        messages = await writeMonthToSheet(month);
      } catch (error) {
        req.log.error({ err: error, month }, "Could not write the approved month to the sheet");
        messages = ["The month is approved, but its hours could not be written to the budget sheet. Try Write to the sheet again."];
      }
    }
    try {
      await updateRoutinesTab(aucklandDate(new Date()));
    } catch (error) {
      req.log.error({ err: error, month }, "Could not fill the Routines tab");
      messages.push(error instanceof Error && error.message.includes("Routines tab") ? error.message : "The Routines tab in the Master sheet could not be filled in this time.");
    }
    res.json(ApproveMonthResponse.parse({ messages }));
  } catch (error) {
    fail(req, res, error, "Could not approve the month.");
  }
});

router.delete("/hours/months/:month/approve", async (req, res): Promise<void> => {
  const asked = await monthRequest(req, res);
  if (!asked) return;
  try {
    await reopenMonth(asked.month);
    res.json(ReopenMonthResponse.parse({ messages: [] }));
  } catch (error) {
    fail(req, res, error, "Could not open the month again.");
  }
});

router.post("/hours/months/:month/sheet", async (req, res): Promise<void> => {
  const asked = await monthRequest(req, res);
  if (!asked) return;
  try {
    res.json(WriteMonthToSheetResponse.parse({ messages: await writeMonthToSheet(asked.month) }));
  } catch (error) {
    fail(req, res, error, "Could not write the hours to the budget sheet.");
  }
});

router.post("/hours/months/:month/send", async (req, res): Promise<void> => {
  const asked = await monthRequest(req, res);
  if (!asked) return;
  const body = SendMonthBody.safeParse(req.body);
  if (!body.success || !(body.data.timesheets.length || body.data.summary || body.data.smartly)) { res.status(400).json({ error: "Choose what to send." }); return; }
  try {
    res.json(SendMonthResponse.parse(await sendMonth(asked.month, body.data, aucklandDate(new Date()))));
  } catch (error) {
    fail(req, res, error, "Could not send the month.");
  }
});

router.get("/hours/months/:month/files/:file", async (req, res): Promise<void> => {
  const asked = await monthRequest(req, res);
  if (!asked) return;
  try {
    const file = await monthFile(asked.month, String(req.params.file), aucklandDate(new Date()));
    if (!file) { res.status(404).json({ error: "There are no hours for that file." }); return; }
    res.set("Content-Type", file.type);
    res.set("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`);
    res.send(Buffer.from(file.content));
  } catch (error) {
    fail(req, res, error, "Could not make the preview.");
  }
});

router.get("/hours/leave", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  const query = ListLeaveQueryParams.safeParse(req.query);
  if (!query.success || !DATE.test(query.data.from) || !DATE.test(query.data.to)) { res.status(400).json({ error: "Choose a period." }); return; }
  try {
    res.set("Cache-Control", "no-store");
    res.json(ListLeaveResponse.parse({ days: await listLeave(query.data.from, query.data.to, isHarnold(member) ? undefined : member.clerkId) }));
  } catch (error) {
    fail(req, res, error, "Could not load the leave.");
  }
});

const LEAVE_ERRORS = {
  member: "That person is not on the team.",
  kind: "Choose the kind of leave.",
  "no-days": "There are no work days to put this on. Pick one day at a time for a day outside their work days.",
} as const;

router.put("/hours/leave", async (req, res): Promise<void> => {
  const member = await requireHarnold(req, res);
  if (!member) return;
  const body = SetLeaveBody.safeParse(req.body);
  const valid = body.success && [body.data.from, body.data.to].every((date) => DATE.test(date) && new Date(`${date}T00:00:00Z`).toJSON()?.startsWith(date));
  if (!valid || body.data.from > body.data.to) { res.status(400).json({ error: "Choose the first and last day." }); return; }
  const { from, to, kind, hours, memberId } = body.data;
  if (Date.parse(to) - Date.parse(from) > MAX_LEAVE_DAYS * 86_400_000) { res.status(400).json({ error: `Enter at most ${MAX_LEAVE_DAYS} days at a time.` }); return; }
  if (kind && !(hours > 0 && hours <= MAX_HOURS_A_DAY && Number.isInteger(hours * 4))) { res.status(400).json({ error: "Give the hours a day in quarter hours." }); return; }
  try {
    const result = await setLeave({ memberId, from, to, kind, hours, byName: member.displayName });
    if ("error" in result) { res.status(400).json({ error: LEAVE_ERRORS[result.error] }); return; }
    res.json(SetLeaveResponse.parse(result));
  } catch (error) {
    fail(req, res, error, "Could not save the leave.");
  }
});

router.get("/pay-settings", async (req, res): Promise<void> => {
  if (!await requireHarnold(req, res)) return;
  try {
    res.set("Cache-Control", "no-store");
    res.json(GetPaySettingsResponse.parse(await getPaySettings()));
  } catch (error) {
    fail(req, res, error, "Could not load the pay settings.");
  }
});

router.put("/pay-settings", async (req, res): Promise<void> => {
  if (!await requireHarnold(req, res)) return;
  const body = UpdatePaySettingsBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Check the pay settings." }); return; }
  try {
    const saved = await updatePaySettings(body.data);
    if (!saved) { res.status(400).json({ error: "That isn't a link to a Google sheet." }); return; }
    res.json(UpdatePaySettingsResponse.parse(saved));
  } catch (error) {
    fail(req, res, error, "Could not save the pay settings.");
  }
});

export default router;
