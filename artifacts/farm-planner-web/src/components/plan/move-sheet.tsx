import type { FarmTask } from '@workspace/api-client-react';
import { isCalendarLinked, moveWarnings, taskDays, type MoveWarning } from '@workspace/planner-rules';
import { X } from 'lucide-react';
import { asPlanTask, dayLabel, workDaysLookup } from '@/lib/plan-layout';
import { sheetDays } from '@/lib/plan-moves';

/** Warnings that stop a move. Harnold is only stopped by days in the past. */
function blocks(warning: MoveWarning, isHarnold: boolean): boolean {
  if (warning.kind === 'past') return true;
  return !isHarnold && (warning.kind === 'afterDoBy' || warning.kind === 'fixed' || warning.kind === 'pending');
}

/** Tap a job, pick a day. Each day shows its warnings before you choose. */
export function MoveSheet({ task, fromDate, tasks, today, rainyDays, names, isHarnold, onPick, onClose, onOpenCard, mode = 'move', workDaysById }: {
  task: FarmTask;
  fromDate: string | null;
  tasks: FarmTask[];
  today: string;
  rainyDays: string[];
  names: Record<string, string>;
  isHarnold: boolean;
  onPick: (date: string) => void;
  onClose: () => void;
  onOpenCard?: () => void;
  /** Copy makes a new job, so the fixed-date and waiting locks do not apply. */
  mode?: 'move' | 'copy';
  /** Each person's work days, for the Extra day warning. */
  workDaysById?: Record<string, number[]>;
}) {
  const job = asPlanTask(task);
  const planTasks = tasks.map(asPlanTask);
  const current = taskDays(task);
  const copying = mode === 'copy';
  const freeOfLocks = isHarnold || copying;
  const lock = copying ? '' : !isHarnold && (task.fixedDate || isCalendarLinked(task))
    ? 'This job has a fixed date. Ask Harnold to move it.'
    : !isHarnold && task.reviewStatus === 'pending'
      ? 'Harnold has to check this job before it can move.'
      : '';

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 md:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-label={copying ? `Copy ${task.task} to another day` : `Move ${task.task}`}
        className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-[hsl(var(--card))] p-4 shadow-xl md:rounded-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[.15em] text-[hsl(var(--muted-foreground))]">{copying ? 'Copy to another day' : `Move${fromDate ? ` from ${dayLabel(fromDate)}` : ''}`}</p>
            <h2 className="font-serif text-lg font-semibold leading-tight">{task.task}</h2>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-lg bg-[hsl(var(--muted))] p-2"><X size={16} /></button>
        </div>
        {onOpenCard && (
          <button type="button" onClick={onOpenCard} className="mb-3 w-full rounded-lg border border-[hsl(var(--border))] px-3 py-2 text-sm font-semibold">Open job card</button>
        )}
        {lock && <p role="alert" className="mb-3 rounded-lg bg-[hsl(42_74%_88%)] p-2 text-sm">{lock}</p>}
        <div className="grid grid-cols-2 gap-1.5">
          {sheetDays(today).map((date) => {
            const isNow = current.includes(date);
            const warnings = moveWarnings(job, date, { today, tasks: planTasks, rainyDays, names, workDaysFor: workDaysLookup(workDaysById) })
              .filter((warning) => !(freeOfLocks && (warning.kind === 'fixed' || warning.kind === 'pending')));
            const disabled = Boolean(lock) || isNow || warnings.some((warning) => blocks(warning, isHarnold));
            return (
              <button
                key={date}
                type="button"
                data-testid={`move-day-${date}`}
                disabled={disabled}
                onClick={() => onPick(date)}
                className="flex min-h-12 flex-col items-start rounded-lg border border-[hsl(var(--border))] px-2 py-1.5 text-left text-sm enabled:hover:border-[hsl(var(--primary))] disabled:opacity-50"
              >
                <span className="font-semibold">{dayLabel(date)}{isNow ? ' · Now' : ''}</span>
                {warnings.map((warning) => (
                  <span key={warning.kind} className={`text-[11px] leading-tight ${blocks(warning, isHarnold) ? 'text-[hsl(var(--muted-foreground))]' : 'text-[hsl(26_60%_35%)]'}`}>{warning.text}</span>
                ))}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
