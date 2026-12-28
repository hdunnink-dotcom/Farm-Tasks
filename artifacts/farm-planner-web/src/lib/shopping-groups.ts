import type { ShoppingItem } from '@workspace/api-client-react';
import { addDays } from '@/lib/plan-layout';

export const ANYWHERE = 'Anywhere';
const DUE_DAYS = 7;
const soonest = (a: ShoppingItem, b: ShoppingItem) => (a.by || '9999').localeCompare(b.by || '9999') || a.name.localeCompare(b.name);

/** What to buy per shop, then what is on its way, then what was bought. */
export function groupShopping(items: ShoppingItem[]) {
  const needed = items.filter((item) => item.status === 'needed').sort(soonest);
  const names = [...new Set(needed.map((item) => item.shop))].sort((a, b) => Number(!a) - Number(!b) || a.localeCompare(b));
  return {
    shops: names.map((shop) => ({ shop: shop || ANYWHERE, items: needed.filter((item) => item.shop === shop) })),
    ordered: items.filter((item) => item.status === 'ordered').sort(soonest),
    bought: items.filter((item) => item.status === 'bought'),
  };
}

/** Still to buy, and needed within a week or already late. */
export const dueShopping = (items: ShoppingItem[], today: string) =>
  items.filter((item) => item.status === 'needed' && item.by && item.by <= addDays(today, DUE_DAYS)).sort(soonest);

/** How many things each job still waits for. */
export function toBuyByJob(items: ShoppingItem[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) if (item.taskId && item.status !== 'bought') counts.set(item.taskId, (counts.get(item.taskId) ?? 0) + 1);
  return counts;
}
