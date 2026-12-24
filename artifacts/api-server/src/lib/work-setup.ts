import { eq, sql } from "drizzle-orm";
import { db, farmSettings, farmTaskCompletionEvents, farmTasks, farmTaskStorageState, farmWorkEntries } from "@workspace/db";
import { currentCategory, DEFAULT_CATEGORY, MAIN_CATEGORIES, sortOldJob, suggestWork } from "@workspace/planner-rules";
import { getFarmSettings } from "./farm-settings";
import { logger } from "./logger";
import { normalizeConfiguredTaskCategory } from "./task-categories";

type NewJob = { task: string; location?: string; group?: string; workType?: string };

/** Fills in the main category and type of work of a new job when they were not given. */
export async function fillWork<T extends NewJob>(job: T): Promise<T & { group: string; workType: string }> {
  if (job.group && job.workType !== undefined) return { ...job, group: normalizeConfiguredTaskCategory(job.group), workType: job.workType };
  let farm: { categories?: string[]; workTypes?: Record<string, string[]>; defaultCategory: string } = { defaultCategory: DEFAULT_CATEGORY };
  try {
    const settings = await getFarmSettings();
    farm = { categories: settings.groups, workTypes: settings.workTypes, defaultCategory: settings.defaultGroup };
  } catch (err) {
    // The job must still save; the standard lists are good enough.
    logger.warn({ err }, "Could not read the farm's types of work");
  }
  const found = suggestWork({ title: job.task, location: job.location, category: job.group }, farm);
  return { ...job, group: found.category || farm.defaultCategory, workType: job.workType ?? found.workType };
}

/** The farm's category list after the change of names: standard ones first, then any others. */
export function sortedCategories(groups: string[]): string[] {
  const extra = groups.map(currentCategory).filter((name) => name && !MAIN_CATEGORIES.includes(name));
  return [...new Set([...MAIN_CATEGORIES, ...extra])];
}

const STATE_KEY = "work-types";

/**
 * Once: gives every job, completion and hour the new category names, and each
 * job a type of work where its words show one. "Last changed" times stay as they
 * were, so edits waiting on a phone still save.
 */
export async function sortOldWork(): Promise<{ jobs: number; typed: number; hours: number } | null> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('farm-work-types'))`);
    const [state] = await tx.select().from(farmTaskStorageState).where(eq(farmTaskStorageState.key, STATE_KEY)).limit(1);
    if (state?.version === "1") return null;

    const [settings] = await tx.select().from(farmSettings).where(eq(farmSettings.id, 1));
    if (settings) {
      const groups = sortedCategories(settings.groups);
      const defaultGroup = currentCategory(settings.defaultGroup);
      await tx.update(farmSettings).set({ groups, defaultGroup: groups.includes(defaultGroup) ? defaultGroup : DEFAULT_CATEGORY }).where(eq(farmSettings.id, 1));
    }

    const jobs = await tx.select({ id: farmTasks.id, group: farmTasks.group, task: farmTasks.task, location: farmTasks.location, workType: farmTasks.workType }).from(farmTasks);
    const categories = new Map<string, string>();
    const batches = new Map<string, { category: string; workType: string; ids: string[] }>();
    let typed = 0;
    for (const job of jobs) {
      const sorted = sortOldJob({ title: job.task, location: job.location, category: job.group });
      const next = { category: sorted.category || DEFAULT_CATEGORY, workType: job.workType || sorted.workType };
      categories.set(job.id, next.category);
      if (next.workType) typed += 1;
      const key = JSON.stringify([next.category, next.workType]);
      const batch = batches.get(key) ?? { ...next, ids: [] };
      batch.ids.push(job.id);
      batches.set(key, batch);
    }
    for (const { category, workType, ids } of batches.values()) {
      await tx.execute(sql`update farm_tasks set "group" = ${category}, work_type = ${workType} where id in ${ids}`);
    }

    for (const { group } of await tx.selectDistinct({ group: farmTaskCompletionEvents.group }).from(farmTaskCompletionEvents)) {
      const next = currentCategory(group);
      if (next !== group) await tx.execute(sql`update farm_task_completion_events set "group" = ${next} where "group" = ${group}`);
    }

    const entries = await tx.select().from(farmWorkEntries);
    for (const entry of entries) {
      const other = entry.taskId.startsWith("other-");
      const category = other ? currentCategory(entry.category) : categories.get(entry.taskId) ?? currentCategory(entry.category);
      const taskTitle = other && category ? (entry.activity ? `${category}: ${entry.activity}` : category) : entry.taskTitle;
      if (category === entry.category && taskTitle === entry.taskTitle) continue;
      // Written as SQL so the entry does not look changed by hand.
      await tx.execute(sql`update farm_work_entries set category = ${category}, task_title = ${taskTitle} where id = ${entry.id}`);
    }

    await tx.insert(farmTaskStorageState).values({ key: STATE_KEY, version: "1", completedAt: new Date() })
      .onConflictDoUpdate({ target: farmTaskStorageState.key, set: { version: "1", completedAt: new Date() } });
    return { jobs: jobs.length, typed, hours: entries.length };
  });
}
