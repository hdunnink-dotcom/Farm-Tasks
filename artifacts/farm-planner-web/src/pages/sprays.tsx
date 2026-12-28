import { useAuth } from '@clerk/react';
import { aucklandDate } from '@workspace/planner-rules';
import { PageHeader, PlannerShell } from '@/components/farm-planner';
import { SprayListView } from '@/components/spray/spray-list';
import { useMe } from '@/hooks/use-me';
import { usePlaces } from '@/hooks/use-places';
import { useSprayPlan } from '@/hooks/use-spray-plan';
import { withOwnJobs } from '@/lib/spray-plan';
import { AUTH_DISABLED } from '@/lib/auth-config';
import { activeIdentity } from '@/lib/view-as';
import { useOfflineFieldbook } from '@/lib/offline-fieldbook';

/** Every planned spray for the whole crew, to read or print. */
export default function SpraysPage() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const member = useMe(AUTH_DISABLED || Boolean(isLoaded && isSignedIn)).data;
  const identity = activeIdentity(userId);
  const scope = member && member.clerkId === identity ? member.clerkId : null;
  const offline = useOfflineFieldbook(true, scope);
  const places = usePlaces(Boolean(scope)).data ?? [];
  const mine = scope && offline.readyForScope ? offline.tasks : [];
  // The crew's sprays from the server, with this phone's copy of your own jobs; your own still show offline.
  const crew = useSprayPlan(Boolean(scope)).data ?? [];
  const tasks = withOwnJobs(crew, mine);

  return (
    <PlannerShell>
      <div className="page-enter mx-auto w-full max-w-[1600px] px-4 py-5 md:px-8 md:py-8">
        <div className="print:hidden"><PageHeader eyebrow="Sprays" title="Spray list" /></div>
        <SprayListView tasks={tasks} places={places} today={aucklandDate(new Date())} onPrint={() => window.print()} />
      </div>
    </PlannerShell>
  );
}
