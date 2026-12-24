import type { TaskInput, WorkTypes } from '@workspace/api-client-react';
import { suggestWork } from '@workspace/planner-rules';

export type WorkPicked = { category: boolean; workType: boolean };

/** The options for a select: the list, plus the current value when it is not in it. */
export function withCurrent(options: readonly string[], current: string | undefined): string[] {
  return current && !options.includes(current) ? [current, ...options] : [...options];
}

/** A new job's category and type of work, suggested from its words. A choice made by hand stays. */
export function suggestDraftWork(
  draft: Pick<TaskInput, 'task' | 'location' | 'group' | 'workType'>,
  picked: WorkPicked,
  farm: WorkTypes,
): { group: string; workType: string } {
  const found = suggestWork(
    { title: draft.task, location: draft.location, category: picked.category ? draft.group : undefined },
    { categories: farm.categories, workTypes: farm.workTypes },
  );
  return {
    group: picked.category ? draft.group ?? farm.defaultCategory : found.category || farm.defaultCategory,
    workType: picked.workType ? draft.workType ?? '' : found.workType,
  };
}
