import { and, asc, eq, gte, isNotNull, isNull, lte } from "drizzle-orm";
import { db, farmClockDays, farmLeaveDays, farmMembers, farmWorkDays, farmWorkEntries } from "@workspace/db";
import { aucklandDate, dayState, firstName, isCheckDay, isReminderTime, quarterHours, taskDays, workedMinutes, type ClockTimes } from "@workspace/planner-rules";
import { canSendMail, sendFarmMail } from "./farm-mail";
import { listSheetTasks } from "./farm-sheet";
import { logger } from "./logger";
import { configuredPublicOrigin } from "./public-origin";
import { deviceCounts, pushTo, type PushMessage } from "./push";
import type { Tx } from "./work-entries";

export type SubmittedDayRecord = { memberId: string; memberName: string; date: string; hours: number; submittedAt: string };

export const workDayId = (memberId: string, date: string) => `${memberId}|${date}`;

function toDay(row: typeof farmWorkDays.$inferSelect): SubmittedDayRecord {
  return { memberId: row.memberId, memberName: row.memberName, date: row.workDate, hours: (row.submittedMinutes ?? 0) / 60, submittedAt: row.submittedAt!.toISOString() };
}

/** Submitted days in a period, for one person or everyone. */
export async function listSubmittedDays(from: string, to: string, memberId?: string): Promise<SubmittedDayRecord[]> {
  const where = [gte(farmWorkDays.workDate, from), lte(farmWorkDays.workDate, to), isNotNull(farmWorkDays.submittedAt)];
  if (memberId) where.push(eq(farmWorkDays.memberId, memberId));
  return (await db.select().from(farmWorkDays).where(and(...where)).orderBy(asc(farmWorkDays.workDate), asc(farmWorkDays.memberName))).map(toDay);
}

async function minutesOn(tx: Tx | typeof db, memberId: string, date: string): Promise<number> {
  const rows = await tx.select({ minutes: farmWorkEntries.minutes }).from(farmWorkEntries)
    .where(and(eq(farmWorkEntries.memberId, memberId), eq(farmWorkEntries.workDate, date)));
  return rows.reduce((sum, row) => sum + row.minutes, 0);
}

type DayToSubmit = { memberId: string; memberName: string; date: string; hours: number };

/** Submits a day. Null when the saved hours are not the total the person saw. */
export const submitDay = (input: DayToSubmit): Promise<SubmittedDayRecord | null> => submitDayIn(db, input);

/** submitDay inside a transaction that is already open. */
export async function submitDayIn(tx: Tx | typeof db, input: DayToSubmit): Promise<SubmittedDayRecord | null> {
  const minutes = await minutesOn(tx, input.memberId, input.date);
  if (dayState(minutes / 60, input.hours) !== "submitted") return null;
  const values = { memberName: input.memberName, submittedAt: new Date(), submittedMinutes: minutes };
  const [row] = await tx.insert(farmWorkDays)
    .values({ id: workDayId(input.memberId, input.date), memberId: input.memberId, workDate: input.date, ...values })
    .onConflictDoUpdate({ target: farmWorkDays.id, set: values }).returning();
  return toDay(row!);
}

const longDay = new Intl.DateTimeFormat("en-NZ", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });

export function reminderMail(input: { name: string; date: string; hours: number; link: string }): { subject: string; text: string } {
  const day = longDay.format(new Date(`${input.date}T00:00:00Z`)).replace(",", "");
  const soFar = input.hours > 0
    ? `The planner has ${Math.round(input.hours * 100) / 100} ${input.hours === 1 ? "hour" : "hours"} for you so far.`
    : "The planner has no hours for you yet.";
  return {
    subject: `Your hours for ${day}`,
    text: `Hi ${input.name.trim().split(/\s+/)[0] || "there"},\n\nYou haven't submitted your hours for today. ${soFar}\n\nCheck them here and tap Submit my hours:\n${input.link}\n\nIf you didn't work today you can say so there too.\n`,
  };
}

type Person = { clerkId: string; displayName: string; email: string; workDays: number[]; oddJobs: boolean };

const hoursText = (hours: number) => `${Math.round(hours * 100) / 100} h`;

/** The evening message on the phone: what is still missing for the day. A tap opens the day to finish. */
export function eveningPush(input: { name: string; date: string; hours: number; clock: ClockTimes | null }): PushMessage {
  const name = firstName(input.name);
  const where = { url: `/?day=finish&date=${input.date}`, tag: "evening" };
  if (input.clock && !input.clock.finish) {
    return { title: `Still at work${name && `, ${name}`}?`, body: `You clocked in at ${input.clock.start.replace(/^0/, "")} and are not out yet. Tap to finish your day.`, ...where };
  }
  const worked = input.clock && workedMinutes(input.clock);
  const body = worked ? `You worked ${hoursText(quarterHours(worked))} and ${hoursText(input.hours)} is on jobs. Tap to check and submit.`
    : input.hours ? `${hoursText(input.hours)} filled in and not submitted yet. Tap to check and submit.`
    : "Your day is not filled in yet. Tap to do it in one go. If you didn't work you can say so there too.";
  return { title: name ? `${name}, your hours for today` : "Your hours for today", body, ...where };
}

/** Who still has to submit today: a check day for them or still clocked in, not submitted and not reminded yet. */
export function peopleToRemind<T extends Person>(input: {
  date: string;
  members: T[];
  tasks: Array<{ assigneeId?: string; assigneeIds?: string[]; scheduledDates?: string[]; calendarStart: string; skippedReason?: string; reviewStatus?: string }>;
  handled: Set<string>;
  stillIn?: Set<string>;
}): T[] {
  const withJob = new Set(input.tasks
    .filter((task) => !task.skippedReason && (task.reviewStatus ?? "approved") === "approved" && taskDays(task).includes(input.date))
    .flatMap((task) => task.assigneeIds?.length ? task.assigneeIds : task.assigneeId ? [task.assigneeId] : []));
  return input.members.filter((member) => !input.handled.has(member.clerkId)
    && (input.stillIn?.has(member.clerkId) || isCheckDay(member, input.date, withJob.has(member.clerkId))));
}

/** The evening reminder, run on every tick; each person gets at most one a day, on their phone or else by email. */
export async function remindAboutHours(now = new Date()): Promise<{ sent: number; failed: number } | "not now"> {
  if (!isReminderTime(now)) return "not now";
  const origin = configuredPublicOrigin();
  if (!origin) throw new Error("FARM_PUBLIC_ORIGIN is needed for the link in the reminder.");
  const date = aucklandDate(now);
  const [mail, devices, members, days, tasks, leave, clocks] = await Promise.all([
    canSendMail(),
    deviceCounts(),
    db.select().from(farmMembers).where(eq(farmMembers.status, "active")),
    db.select().from(farmWorkDays).where(eq(farmWorkDays.workDate, date)),
    listSheetTasks(),
    db.select({ memberId: farmLeaveDays.memberId }).from(farmLeaveDays).where(eq(farmLeaveDays.workDate, date)),
    db.select().from(farmClockDays).where(eq(farmClockDays.workDate, date)),
  ]);
  const handled = new Set([...days.filter((day) => day.submittedAt || day.remindedAt), ...leave].map((day) => day.memberId));
  const clockOf = new Map(clocks.map((row) => [row.memberId, { start: row.startTime, finish: row.finishTime, breakMinutes: row.breakMinutes }]));
  const stillIn = new Set(clocks.filter((row) => !row.finishTime).map((row) => row.memberId));
  let sent = 0;
  let failed = 0;
  for (const person of peopleToRemind({ date, members, tasks, handled, stillIn })) {
    const onPhone = devices.has(person.clerkId);
    if (!onPhone && !(mail && person.email)) continue;
    const id = workDayId(person.clerkId, date);
    // Claimed first, so two ticks at once can't both send.
    const [claimed] = await db.insert(farmWorkDays)
      .values({ id, memberId: person.clerkId, memberName: person.displayName, workDate: date, remindedAt: now })
      .onConflictDoUpdate({ target: farmWorkDays.id, set: { remindedAt: now }, setWhere: and(isNull(farmWorkDays.remindedAt), isNull(farmWorkDays.submittedAt)) })
      .returning();
    if (!claimed) continue;
    try {
      const about = { name: person.displayName, date, hours: await minutesOn(db, person.clerkId, date) / 60 };
      if (onPhone) {
        if (!await pushTo(person.clerkId, eveningPush({ ...about, clock: clockOf.get(person.clerkId) ?? null }))) throw new Error("No device took the reminder.");
      } else await sendFarmMail({ to: [person.email], ...reminderMail({ ...about, link: `${origin}/hours` }) });
      sent += 1;
    } catch (err) {
      failed += 1;
      logger.warn({ err, memberId: person.clerkId }, "Could not send the hours reminder");
      await db.update(farmWorkDays).set({ remindedAt: null }).where(eq(farmWorkDays.id, id));
    }
  }
  return { sent, failed };
}
