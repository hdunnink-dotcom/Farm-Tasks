import { useAuth } from '@clerk/react';
import { ChevronRight } from 'lucide-react';
import { Link } from 'wouter';
import { PageHeader, PlannerShell } from '@/components/farm-planner';
import { useMe } from '@/hooks/use-me';
import { useNeedsYouCount } from '@/hooks/use-moves';
import { AUTH_DISABLED } from '@/lib/auth-config';
import { moreItems } from '@/lib/menu';

/** On a phone: everything that has no tab of its own. */
export default function MorePage() {
  const { isLoaded, isSignedIn } = useAuth();
  const me = useMe(AUTH_DISABLED || Boolean(isLoaded && isSignedIn)).data;
  const needsYou = useNeedsYouCount(Boolean(me?.isHarnold), me?.role === 'master');
  return (
    <PlannerShell>
      <div className="page-enter mx-auto w-full max-w-2xl px-4 py-5 md:px-8 md:py-8">
        <PageHeader eyebrow="Everything else" title="More" />
        <ul className="space-y-2">
          {moreItems(me, needsYou).map(({ href, label, icon: Icon, badge }) => (
            <li key={href}>
              <Link href={href} className="flex min-h-14 items-center gap-4 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-4 text-base font-semibold hover:bg-[hsl(var(--muted))]">
                <Icon size={22} aria-hidden="true" className="text-[hsl(var(--primary))]" />
                <span>{label}</span>
                {badge ? <span className="rounded-full bg-[hsl(var(--accent))] px-2 text-sm font-bold leading-6 text-white">{badge}</span> : null}
                <ChevronRight size={18} aria-hidden="true" className="ml-auto text-[hsl(var(--muted-foreground))]" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </PlannerShell>
  );
}
