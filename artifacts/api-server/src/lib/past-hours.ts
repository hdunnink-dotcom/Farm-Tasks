import { eq } from "drizzle-orm";
import { db, farmWorkEntries } from "@workspace/db";
import { pastJobs, type PastJob } from "@workspace/planner-rules";

/** Finished jobs with the hours written down for them. Crew only get what they worked themselves. */
export async function loadPastJobs(tasks: Parameters<typeof pastJobs>[1], onlyMemberId?: string): Promise<PastJob[]> {
  const columns = { taskId: farmWorkEntries.taskId, minutes: farmWorkEntries.minutes, workDate: farmWorkEntries.workDate };
  const query = db.select(columns).from(farmWorkEntries);
  return pastJobs(onlyMemberId ? await query.where(eq(farmWorkEntries.memberId, onlyMemberId)) : await query, tasks);
}
