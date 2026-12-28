import type { FarmTask } from '@workspace/api-client-react';
import { useContext } from 'react';
import { CloudSun, Lock, ShoppingCart } from 'lucide-react';
import { ToBuyCounts } from './to-buy';

const WEATHER: Record<string, string> = { dry: 'Dry', calm: 'Calm', evening: 'Evening' };

/** One job on a day: its number in the day's order, title, hours and any flags. */
export function PlanJobRow({ task, order, from, lifted = false, pinned = false, onOpen }: { task: FarmTask; order: number; from: string; lifted?: boolean; /** The job I am working on now. */ pinned?: boolean; onOpen: () => void }) {
  const waiting = task.reviewStatus === 'pending';
  const movedBy = task.pendingMove?.movedByName;
  const toBuy = useContext(ToBuyCounts).get(task.id);
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid={`plan-job-${task.id}`}
      data-task-id={task.id}
      data-from={from}
      className={`flex w-full touch-manipulation select-none items-start gap-2 rounded-lg border bg-[hsl(var(--card))] px-2 py-1.5 text-left text-sm shadow-sm hover:border-[hsl(var(--primary))] ${lifted ? 'border-dashed border-[hsl(var(--primary))] opacity-40' : 'border-[hsl(var(--border))]'} ${task.done ? 'opacity-60' : ''}`}
    >
      <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-[hsl(var(--muted))] font-mono text-[11px] font-semibold" data-testid="plan-order">{order}</span>
      <span className="min-w-0 flex-1">
        <span className={`block leading-snug ${task.done ? 'line-through' : ''}`}>{task.task}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[hsl(var(--muted-foreground))]">
          {task.estimatedHours != null && <span>{task.estimatedHours} h</span>}
          {task.weatherNeed && WEATHER[task.weatherNeed] && <span className="inline-flex items-center gap-0.5"><CloudSun size={11} aria-hidden="true" />{WEATHER[task.weatherNeed]}</span>}
          {task.fixedDate && <span className="inline-flex items-center gap-0.5"><Lock size={11} aria-hidden="true" />Fixed</span>}
          {task.doBy && <span>by {Number(task.doBy.slice(8, 10))}/{Number(task.doBy.slice(5, 7))}</span>}
          {toBuy ? <span className="inline-flex items-center gap-0.5"><ShoppingCart size={11} aria-hidden="true" />{toBuy} to buy</span> : null}
          {movedBy && <span className="rounded bg-[hsl(42_74%_88%)] px-1 text-[hsl(30_50%_30%)]">Moved by {movedBy}</span>}
          {waiting && <span className="rounded bg-[hsl(var(--muted))] px-1">Waiting for Harnold</span>}
          {pinned && <span className="rounded bg-[hsl(var(--primary))] px-1 font-semibold text-[hsl(var(--primary-foreground))]">On it</span>}
        </span>
      </span>
    </button>
  );
}
