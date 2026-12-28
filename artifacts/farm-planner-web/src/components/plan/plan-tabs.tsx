import { Link, useLocation } from 'wouter';

/** The three ways to look at the plan. */
export function PlanTabs({ isHarnold }: { isHarnold: boolean }) {
  const [location] = useLocation();
  const tabs = [
    { href: '/plan', label: 'Calendar' },
    // On a PC the board is for the farm manager only; on a phone everyone has their own list there.
    { href: '/crew-plan', label: 'Per person', className: isHarnold ? '' : 'lg:hidden' },
    { href: '/week', label: 'Week map' },
  ];
  return (
    <nav aria-label="Ways to see the plan" className="mb-4 inline-flex max-w-full rounded-xl bg-[hsl(var(--muted))] p-1 print:hidden">
      {tabs.map(({ href, label, className = '' }) => {
        const current = location === href;
        return (
          <Link key={href} href={href} aria-current={current ? 'page' : undefined}
            className={`inline-flex min-h-11 items-center whitespace-nowrap rounded-lg px-4 text-sm font-semibold ${current ? 'bg-[hsl(var(--card))] text-[hsl(var(--foreground))] shadow-sm' : 'text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]'} ${className}`}>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
