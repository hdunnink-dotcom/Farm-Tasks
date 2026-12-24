import { useState } from 'react';
import type { FarmTask } from '@workspace/api-client-react';
import { UserPlus } from 'lucide-react';
import { pickerWorkers, workerLabel } from '@/lib/odd-jobs';
import { assigneesOf } from '@/lib/plan-layout';

export interface CardWorker { clerkId: string; displayName: string; status?: string; oddJobs?: boolean }

/** Who does the job, changed without opening the whole form. Harnold only. */
export function JobCardPeople({ task, workers, onAssign }: {
  task: FarmTask;
  workers: CardWorker[];
  onAssign: (task: FarmTask, ids: string[], names: string[]) => void;
}) {
  const [picked, setPicked] = useState<string[] | null>(null);
  const current = assigneesOf(task);
  const names = task.assigneeNames?.length ? task.assigneeNames : task.assigneeName ? [task.assigneeName] : [];
  const team = pickerWorkers(workers.filter((worker) => !worker.status || worker.status === 'active' || worker.status === 'invited'));
  // Someone already on the job stays listed, even after leaving the crew.
  const gone = current.filter((id) => !team.some((worker) => worker.clerkId === id))
    .map((id): CardWorker => ({ clerkId: id, displayName: names[current.indexOf(id)] || 'Someone else' }));
  const people = [...team, ...gone];

  if (!picked) {
    return (
      <button type="button" onClick={() => setPicked(current)} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[hsl(var(--border))] px-3 text-sm font-semibold hover:bg-[hsl(var(--muted))]">
        <UserPlus size={15} aria-hidden="true" />{current.length ? 'Change people' : 'Give it to someone'}
      </button>
    );
  }
  const save = () => {
    const chosen = people.filter((worker) => picked.includes(worker.clerkId));
    setPicked(null);
    onAssign(task, chosen.map((worker) => worker.clerkId), chosen.map((worker) => worker.displayName));
  };
  return (
    <fieldset data-testid="job-card-people" className="rounded-xl border border-[hsl(var(--border))] p-3">
      <legend className="px-1 text-sm font-semibold">Who does this job?</legend>
      <div className="grid gap-x-4 sm:grid-cols-2">
        {people.map((worker) => (
          <label key={worker.clerkId} className="flex min-h-11 items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={picked.includes(worker.clerkId)}
              onChange={(event) => setPicked(event.target.checked ? [...picked, worker.clerkId] : picked.filter((id) => id !== worker.clerkId))}
              className="size-5 accent-[hsl(var(--primary))]"
            />
            {workerLabel(worker)}
          </label>
        ))}
      </div>
      {!picked.length && <p className="mt-1 text-xs text-[hsl(var(--muted-foreground))]">With nobody ticked, the crew can't see this job.</p>}
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={save} className="min-h-11 rounded-xl bg-[hsl(var(--primary))] px-4 text-sm font-semibold text-[hsl(var(--primary-foreground))]">Save people</button>
        <button type="button" onClick={() => setPicked(null)} className="min-h-11 rounded-xl border border-[hsl(var(--border))] px-4 text-sm font-semibold">Cancel</button>
      </div>
    </fieldset>
  );
}
