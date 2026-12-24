import { getGetWorkTypesQueryKey, useGetWorkTypes, type WorkTypes } from '@workspace/api-client-react';
import { DEFAULT_CATEGORY, MAIN_CATEGORIES, workTypesFor } from '@workspace/planner-rules';

/** The standard lists, until the farm's own have loaded (or when the phone is offline). */
export const STANDARD_WORK_TYPES: WorkTypes = {
  categories: [...MAIN_CATEGORIES],
  workTypes: Object.fromEntries(MAIN_CATEGORIES.map((name) => [name, [...workTypesFor(name)]])),
  defaultCategory: DEFAULT_CATEGORY,
};

/** The farm's main categories and types of work, for every member. */
export function useWorkTypes(enabled = true): WorkTypes {
  const query = useGetWorkTypes({ query: { queryKey: getGetWorkTypesQueryKey(), enabled, staleTime: 5 * 60_000 } });
  return query.data?.categories?.length ? query.data : STANDARD_WORK_TYPES;
}
