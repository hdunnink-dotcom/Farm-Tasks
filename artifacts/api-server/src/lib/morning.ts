import { eq, inArray, isNull } from "drizzle-orm";
import { db, farmLeaveDays, farmMembers, farmWorkDays } from "@workspace/db";
import { aucklandDate, crewMorning, dayOfWeek, isMorningTime, publicHoliday, teamMorning } from "@workspace/planner-rules";
import { isHarnold } from "./farm-access";
import { getFarmSettings } from "./farm-settings";
import { listSheetTasks } from "./farm-sheet";
import { deviceCounts, pushTo } from "./push";
import { workDayId } from "./work-days";

/** Each person's jobs for the day on their phone, run on every tick; at most one a day. The farm manager also gets a line for each person. */
export async function sendMorning(now = new Date()): Promise<{ sent: number; failed: number } | "not now"> {
  const { morningReminderAt } = await getFarmSettings();
  if (!isMorningTime(now, morningReminderAt)) return "not now";
  const date = aucklandDate(now);
  const [members, devices, leave, tasks] = await Promise.all([
    db.select().from(farmMembers).where(inArray(farmMembers.status, ["active", "invited"])),
    deviceCounts(),
    db.select({ memberId: farmLeaveDays.memberId }).from(farmLeaveDays).where(eq(farmLeaveDays.workDate, date)),
    listSheetTasks(),
  ]);
  const away = new Set(leave.map((day) => day.memberId));
  const people = members.map((member) => ({
    id: member.clerkId, name: member.displayName,
    working: member.status === "active" && !member.oddJobs && !away.has(member.clerkId) && !publicHoliday(date) && member.workDays.includes(dayOfWeek(date)),
  })).sort((a, b) => a.name.localeCompare(b.name));
  let sent = 0;
  let failed = 0;
  for (const member of members) {
    if (member.status !== "active" || !devices.has(member.clerkId) || away.has(member.clerkId)) continue;
    const me = { id: member.clerkId, name: member.displayName };
    const message = isHarnold(member) ? teamMorning(tasks, me, people, date) : crewMorning(tasks, me, date);
    if (!message) continue;
    const id = workDayId(member.clerkId, date);
    // Claimed first, so two ticks at once can't both send.
    const [claimed] = await db.insert(farmWorkDays)
      .values({ id, memberId: member.clerkId, memberName: member.displayName, workDate: date, morningAt: now })
      .onConflictDoUpdate({ target: farmWorkDays.id, set: { morningAt: now }, setWhere: isNull(farmWorkDays.morningAt) })
      .returning();
    if (!claimed) continue;
    if (await pushTo(member.clerkId, { ...message, url: "/?day=today", tag: "morning" }).catch(() => 0)) sent += 1;
    else {
      failed += 1;
      await db.update(farmWorkDays).set({ morningAt: null }).where(eq(farmWorkDays.id, id));
    }
  }
  return { sent, failed };
}
