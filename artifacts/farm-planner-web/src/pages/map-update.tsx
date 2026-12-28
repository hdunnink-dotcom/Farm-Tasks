import { useAuth } from '@clerk/react';
import { Link } from 'wouter';
import { PageHeader, PlannerShell } from '@/components/farm-planner';
import { MapShapesPanel } from '@/components/settings/map-shapes-panel';
import { useMe } from '@/hooks/use-me';
import { AUTH_DISABLED } from '@/lib/auth-config';

/** Where the button in Atlas brings you. */
export default function MapUpdatePage() {
  const { isLoaded, isSignedIn } = useAuth();
  const me = useMe(AUTH_DISABLED || Boolean(isLoaded && isSignedIn)).data;
  return (
    <PlannerShell>
      <div className="page-enter mx-auto w-full max-w-3xl px-4 py-5 md:px-8 md:py-8">
        <PageHeader eyebrow="From Atlas" title="Update the farm map" />
        {me && (me.isHarnold ? <MapShapesPanel /> : <p>Only Harnold can change the map.</p>)}
        <Link href="/map" className="text-sm font-semibold text-[hsl(var(--primary))] hover:underline">Open the map</Link>
      </div>
    </PlannerShell>
  );
}
