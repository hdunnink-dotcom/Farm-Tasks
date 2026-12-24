import { and, asc, eq, gte, isNotNull, isNull, lte } from "drizzle-orm";
import { db, farmLeaveDays, farmMembers, farmWorkDays, farmWorkEntries } from "@workspace/db";
import { aucklandDate, dayState, isCheckDay, isReminderTime, taskDays } from "@workspace/planner-rules";
import { canSendMail, sendFarmMail } from "./farm-mail";
import { listSheetTasks } from "./farm-sheet";
import { logger } from "./logger";
import { configuredPublicOrigin } from "./public-origin";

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

async function minutesOn(memberId: string, date: string): Promise<number> {
  const rows = await db.select({ minutes: farmWorkEntries.minutes }).from(farmWorkEntries)
    .where(and(eq(farmWorkEntries.memberId, memberId), eq(farmWorkEntries.workDate, date)));
  return rows.reduce((sum, row) => sum + row.minutes, 0);
}

/** Submits a day. Null when the saved hours are not the total the person saw. */
export async function submitDay(input: { memberId: string; memberName: string; date: string; hours: number }): Promise<SubmittedDayRecord | null> {
  const minutes = await minutesOn(input.memberId, input.date);
  if (dayState(minutes / 60, input.hours) !== "submitted") return null;
  const values = { memberName: input.memberName, submittedAt: new Date(), submittedMinutes: minutes };
  const [row] = await db.insert(farmWorkDays)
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

/** Who still has to submit today: a check day for them, not submitted and not reminded yet. */
export function peopleToRemind(input: {
  date: string;
  members: Person[];
  tasks: Array<{ assigneeId?: string; assigneeIds?: string[]; scheduledDates?: string[]; calendarStart: string; skippedReason?: string; reviewStatus?: string }>;
  handled: Set<string>;
}): Person[] {
  const withJob = new Set(input.tasks
    .filter((task) => !task.skippedReason && (task.reviewStatus ?? "approved") === "approved" && taskDays(task).includes(input.date))
    .flatMap((task) => task.assigneeIds?.length ? task.assigneeIds : task.assigneeId ? [task.assigneeId] : []));
  return input.members.filter((member) => member.email && !input.handled.has(member.clerkId) && isCheckDay(member, input.date, withJob.has(member.clerkId)));
}

/** The evening reminder, run on every tick; each person gets at most one a day. */
export async function remindAboutHours(now = new Date()): Promise<{ sent: number; failed: number } | "not now" | "no permission"> {
  if (!isReminderTime(now)) return "not now";
  if (!await canSendMail()) return "no permission";
  const origin = configuredPublicOrigin();
  if (!origin) throw new Error("FARM_PUBLIC_ORIGIN is needed for the link in the reminder.");
  const date = aucklandDate(now);
  const [members, days, tasks, leave] = await Promise.all([
    db.select().from(farmMembers).where(eq(farmMembers.status, "active")),
    db.select().from(farmWorkDays).where(eq(farmWorkDays.workDate, date)),
    listSheetTasks(),
    db.select({ memberId: farmLeaveDays.memberId }).from(farmLeaveDays).where(eq(farmLeaveDays.workDate, date)),
  ]);
  const handled = new Set([...days.filter((day) => day.submittedAt || day.remindedAt), ...leave].map((day) => day.memberId));
  let sent = 0;
  let failed = 0;
  for (const person of peopleToRemind({ date, members, tasks, handled })) {
    const id = workDayId(person.clerkId, date);
    // Claimed first, so two ticks at once can't both send.
    const [claimed] = await db.insert(farmWorkDays)
      .values({ id, memberId: person.clerkId, memberName: person.displayName, workDate: date, remindedAt: now })
      .onConflictDoUpdate({ target: farmWorkDays.id, set: { remindedAt: now }, setWhere: and(isNull(farmWorkDays.remindedAt), isNull(farmWorkDays.submittedAt)) })
      .returning();
    if (!claimed) continue;
    try {
      const hours = await minutesOn(person.clerkId, date) / 60;
      await sendFarmMail({ to: [person.email], ...reminderMail({ name: person.displayName, date, hours, link: `${origin}/hours` }) });
      sent += 1;
    } catch (err) {
      failed += 1;
      logger.warn({ err, memberId: person.clerkId }, "Could not send the hours reminder");
      await db.update(farmWorkDays).set({ remindedAt: null }).where(eq(farmWorkDays.id, id));
    }
  }
  return { sent, failed };
}
