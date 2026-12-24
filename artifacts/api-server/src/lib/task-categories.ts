import { currentCategory, DEFAULT_CATEGORY, isKnownCategory, MAIN_CATEGORIES } from "@workspace/planner-rules";

export type TaskCategory = string;

/** The standard main categories, as a list zod can use. */
export const CANONICAL_TASK_CATEGORIES = MAIN_CATEGORIES as unknown as readonly [string, ...string[]];

/** The main category for a name or an old name; null for anything else. */
export function canonicalTaskCategory(value: unknown): TaskCategory | null {
  return typeof value === "string" && isKnownCategory(value) ? currentCategory(value) : null;
}

/** For the assistant, which only uses the standard categories. */
export function normalizeTaskCategory(value: unknown): TaskCategory {
  return canonicalTaskCategory(value) ?? DEFAULT_CATEGORY;
}

/** For jobs: old names are changed and a category added in Settings is kept. */
export function normalizeConfiguredTaskCategory(value: unknown): TaskCategory {
  return (typeof value === "string" && currentCategory(value)) || DEFAULT_CATEGORY;
}
