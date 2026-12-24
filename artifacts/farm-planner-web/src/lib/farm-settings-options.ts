import { MAIN_CATEGORIES } from '@workspace/planner-rules';

export const DEFAULT_FARM_GROUPS: string[] = [...MAIN_CATEGORIES];

export function resolveDefaultLocation(locations: string[], requested: string): string {
  const value = requested.trim();
  if (!value) return '';
  return locations.includes(value) ? value : locations[0] ?? '';
}