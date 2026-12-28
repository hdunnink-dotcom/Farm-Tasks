import { useEffect } from 'react';
import { ShoppingCart } from 'lucide-react';
import { Link } from 'wouter';
import { useShopping } from '@/hooks/use-shopping';
import { dueShopping } from '@/lib/shopping-groups';

const NAMES_SHOWN = 4;

/** On Today, for the people who shop: what is needed within a week. */
export function ShoppingDue({ scope, today }: { scope: string; today: string }) {
  const { list } = useShopping(scope);
  // Fetched while there is signal, so the list opens in the shop without it.
  useEffect(() => { if (list.canShop) void import('@/pages/stock').catch(() => undefined); }, [list.canShop]);
  const due = list.canShop ? dueShopping(list.items, today) : [];
  if (!due.length) return null;
  const names = due.slice(0, NAMES_SHOWN).map((item) => item.name).join(', ');
  return (
    <Link href="/stock" data-testid="shopping-due" className="mb-6 flex min-h-14 items-center gap-3 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-4 py-2 text-sm hover:bg-[hsl(var(--muted))]">
      <ShoppingCart size={20} aria-hidden="true" className="shrink-0 text-[hsl(var(--primary))]" />
      <span><span className="font-semibold">To buy this week: </span>{names}{due.length > NAMES_SHOWN && ` and ${due.length - NAMES_SHOWN} more`}</span>
    </Link>
  );
}
