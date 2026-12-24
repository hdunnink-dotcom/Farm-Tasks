import type { TaskCategory } from '@workspace/api-client-react';

export const TASK_CATEGORIES = [
  'Farm management',
  'Gullies & Natives',
  'Orchards',
  'Property & Grounds',
  'Firewood',
  'Projects',
  'Others',
  'Yurts',
] as const satisfies readonly TaskCategory[];
