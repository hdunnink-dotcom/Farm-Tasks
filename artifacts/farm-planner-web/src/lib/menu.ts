import { Bot, Boxes, CalendarRange, ClipboardList, Clock, Inbox, Map, MoreHorizontal, Settings2, Sunrise, type LucideIcon } from 'lucide-react';

export type MenuItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  badge?: number;
  /** Other pages that belong under this item. */
  also?: string[];
};

type Me = { role?: string; isHarnold?: boolean } | null | undefined;

/** What a phone keeps under More; a PC shows it in the menu itself. */
export function moreItems(me: Me, needsYou: number): MenuItem[] {
  return [
    ...(me?.role === 'master' || me?.isHarnold ? [{ href: '/needs-you', label: 'Needs you', icon: Inbox, badge: needsYou }] : []),
    { href: '/map', label: 'Farm map', icon: Map },
    { href: '/stock', label: 'Shopping and stock', icon: Boxes },
    { href: '/assistant', label: 'Assistant', icon: Bot },
    { href: '/settings', label: 'Settings', icon: Settings2, also: ['/spray-setup'] },
  ];
}

export function menuItems(me: Me, { phone, needsYou }: { phone: boolean; needsYou: number }): MenuItem[] {
  const more = moreItems(me, needsYou);
  const named = (label: string) => more.filter((item) => item.label === label);
  const today: MenuItem = { href: '/', label: 'Today', icon: Sunrise };
  const plan: MenuItem = { href: '/plan', label: 'Plan', icon: CalendarRange, also: ['/week', '/crew-plan'] };
  const jobs: MenuItem = { href: '/jobs', label: 'Jobs', icon: ClipboardList, also: ['/tasks', '/find', '/sprays'] };
  const hours: MenuItem = { href: '/hours', label: 'Hours', icon: Clock };
  if (phone) {
    return [today, plan, jobs, hours, { href: '/more', label: 'More', icon: MoreHorizontal, badge: needsYou, also: more.flatMap((item) => [item.href, ...(item.also ?? [])]) }];
  }
  return [today, plan, ...named('Needs you'), jobs, ...named('Farm map'), hours, ...named('Shopping and stock'), ...named('Assistant'), ...named('Settings')];
}

export function isMenuItemActive(item: MenuItem, path: string): boolean {
  if (item.href === '/') return path === '/';
  return [item.href, ...(item.also ?? [])].some((page) => path === page || path.startsWith(`${page}/`));
}
