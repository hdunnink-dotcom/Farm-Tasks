import type { FarmTask } from '@workspace/api-client-react';
import { dayLabel, toPlanList } from '@/lib/plan-layout';

/** Jobs not on a day yet, soonest do-by first. Drag them onto a day, or tap to pick one. */
export function ToPlanList({ tasks, onOpen }: { tasks: FarmTask[]; onOpen: (task: FarmTask) => void }) {
  const list = toPlanList(tasks);
  return (
    <section className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-3" aria-label="To plan">
      <h2 className="mb-2 font-serif text-lg font-semibold">To plan <span className="text-sm font-normal text-[hsl(var(--muted-foreground))]">{list.length}</span></h2>
      {!list.length && <p className="text-sm text-[hsl(var(--muted-foreground))]">Everything is on a day.</p>}
      <div className="flex flex-col gap-1.5" data-day-list="to-plan">
        {list.map((task) => (
          <button
            key={task.id}
            type="button"
            data-testid={`to-plan-${task.id}`}
            data-task-id={task.id}
            data-from=""
            onClick={() => onOpen(task)}
            className="touch-manipulation select-none rounded-lg border border-[hsl(var(--border))] px-2 py-1.5 text-left text-sm hover:border-[hsl(var(--primary))]"
          >
            <span className="block leading-snug">{task.task}</span>
            <span className="flex gap-2 text-[11px] text-[hsl(var(--muted-foreground))]">
              {task.doBy && <span>Do by {dayLabel(task.doBy)}</span>}
              {task.estimatedHours != null && <span>{task.estimatedHours} h</span>}
              {(task.assigneeNames ?? []).length > 0 && <span>{task.assigneeNames?.join(', ')}</span>}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
