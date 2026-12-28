import { useEffect } from 'react';
import type { MeResponse } from '@/hooks/use-me';
import { stopViewAs, viewAsId } from '@/lib/view-as';

type Props = { me: Pick<MeResponse, 'clerkId' | 'displayName' | 'practice' | 'viewing'>; go?: (path: string) => void };

/** On every page while a manager sees the app the way one of the crew does. */
export function ViewAsBar({ me, go }: Props) {
  // That person left the farm or became a manager: the server showed the own view.
  const ended = !me.viewing && viewAsId() !== null;
  useEffect(() => { if (ended) stopViewAs(go); }, [ended]);
  if (!me.viewing) return null;
  return (
    <div role="status" data-testid="view-as-bar" className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-[hsl(var(--primary))] px-4 py-2 text-center text-sm font-semibold text-[hsl(var(--primary-foreground))]">
      <span>You see the app as {me.displayName || 'this person'}. {me.practice ? 'You can try things here.' : 'You can only look, nothing is saved.'}</span>
      <button type="button" onClick={() => stopViewAs(go)} className="min-h-11 underline underline-offset-4">Back to my view</button>
    </div>
  );
}
