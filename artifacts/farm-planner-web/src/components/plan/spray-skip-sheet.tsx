import { useMemo, useState } from 'react';
import type { FarmTask, Place, SpraySetup } from '@workspace/api-client-react';
import { checkWorkerMove, taskDays } from '@workspace/planner-rules';
import { Sheet } from './finish-sheets';
import { WarningLines } from '@/components/spray/warning-lines';
import { daysBetween, laterSprays, moveWarnings, shiftDates, sprayRows } from '@/lib/spray-plan';

const button = 'min-h-11 rounded-lg px-4 text-sm font-semibold';
const primary = `${button} bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]`;
const plain = `${button} border border-[hsl(var(--border))]`;

const shortDay = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short' });

/**
 * Skip on a spray job: the sprays for the next 4 weeks, then move it to
 * another day (with the later sprays on the same blocks if wanted) or skip it.
 */
export function SpraySkipSheet({ task, tasks, planned = tasks, places, setup, today, isHarnold = false, onMove, onSkip, onClose }: {
  task: FarmTask;
  /** Jobs this person can move: the later sprays offered come from here. */
  tasks: FarmTask[];
  /** Every planned spray for the crew, for the overview and the warnings. */
  planned?: FarmTask[];
  places: Place[];
  setup: SpraySetup;
  today: string;
  /** Harnold moves any job; crew follow the move rules (fixed date, waiting for Harnold, do-by). */
  isHarnold?: boolean;
  onMove: (task: FarmTask, date: string, also: FarmTask[]) => void;
  onSkip: (task: FarmTask, reason: string) => void;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<'move' | 'skip' | null>(null);
  const [date, setDate] = useState('');
  const [reason, setReason] = useState('');
  const [unticked, setUnticked] = useState<string[]>([]);
  const [problem, setProblem] = useState('');
  const fromDate = taskDays(task)[0] ?? today;
  const rows = useMemo(() => sprayRows(planned, today, shiftDates([today], 27)[0], places), [planned, today, places]);
  const later = useMemo(() => laterSprays(tasks, task, fromDate), [tasks, task, fromDate]);
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const shift = validDate ? daysBetween(fromDate, date) : 0;
  const warnings = validDate ? moveWarnings(task, date, planned, setup, places) : [];
  /** Why crew may not move a job by this shift, or '' when they may. */
  const refusal = (job: FarmTask, toDates: string[]) => {
    if (isHarnold) return '';
    const check = checkWorkerMove(job, taskDays(job), toDates, today);
    return check.ok ? '' : check.error;
  };
  const ownRule = validDate && date >= today ? refusal(task, taskDays(task).length ? shiftDates(taskDays(task), shift) : [date]) : '';
  const blocked = new Map(later.map((other) => [other.id, refusal(other, shiftDates(taskDays(other), shift))]));

  const move = () => {
    if (!validDate || date < today) { setProblem('Pick today or a later day.'); return; }
    if (ownRule) return;
    onMove(task, date, shift ? later.filter((other) => !unticked.includes(other.id) && !blocked.get(other.id)) : []);
  };
  const skip = () => {
    if (!reason.trim()) { setProblem('Say why the spray is skipped.'); return; }
    onSkip(task, reason.trim());
  };

  return (
    <Sheet label={`Skip or move ${task.task}`} eyebrow="Skip or move spray" title={task.task} onClose={onClose}>
      <section data-testid="spray-overview" className="mb-3 rounded-xl border border-[hsl(var(--border))] p-2">
        <h3 className="mb-1 text-sm font-semibold">Sprays in the next 4 weeks</h3>
        {rows.length ? (
          <ul className="space-y-1 text-sm">
            {rows.map((row) => {
              const current = row.taskId === task.id;
              return (
                <li key={`${row.taskId}-${row.date}`} data-testid={`overview-row-${row.taskId}-${row.date}`} data-current={current || undefined}
                  className={`flex gap-2 rounded-lg px-2 py-1 ${current ? 'bg-[hsl(var(--primary)/.12)] font-semibold' : ''}`}>
                  <span className="w-20 shrink-0 text-[hsl(var(--muted-foreground))]">{shortDay(row.date)}</span>
                  <span className="min-w-0 flex-1">{row.title}{row.blocks && <span className="text-[hsl(var(--muted-foreground))]"> · {row.blocks}</span>}{row.done && ' (done)'}</span>
                  {current && <span className="shrink-0 text-xs text-[hsl(var(--primary))]">This spray</span>}
                </li>
              );
            })}
          </ul>
        ) : <p className="text-sm text-[hsl(var(--muted-foreground))]">No sprays planned.</p>}
      </section>

      <div className="mb-3 flex gap-2">
        <button type="button" aria-pressed={mode === 'move'} onClick={() => { setMode('move'); setProblem(''); }} className={mode === 'move' ? primary : plain}>Move to another day</button>
        <button type="button" aria-pressed={mode === 'skip'} onClick={() => { setMode('skip'); setProblem(''); }} className={mode === 'skip' ? primary : plain}>Skip this spray</button>
      </div>

      {mode === 'move' && (
        <div className="space-y-2">
          <label htmlFor="spray-new-day" className="block text-sm font-semibold">New day</label>
          <input id="spray-new-day" type="date" min={today} value={date} onChange={(event) => { setDate(event.target.value); setProblem(''); }}
            className="w-full rounded-lg border border-[hsl(var(--border))] bg-transparent p-2 text-base" />
          {ownRule && <p data-testid="move-rule" className="rounded-lg bg-[hsl(42_74%_88%)] p-2 text-sm font-semibold">{ownRule}</p>}
          <WarningLines warnings={warnings} testId="move-warnings" />
          {shift !== 0 && later.length > 0 && (
            <fieldset data-testid="later-sprays" className="rounded-xl border border-[hsl(var(--border))] p-2">
              <legend className="px-1 text-sm font-semibold">Also move these by {Math.abs(shift)} {Math.abs(shift) === 1 ? 'day' : 'days'}{shift < 0 ? ' earlier' : ''}</legend>
              {later.map((other) => {
                const days = taskDays(other).filter((day) => day > fromDate);
                const reason = blocked.get(other.id) ?? '';
                return (
                  <label key={other.id} className={`flex items-center gap-2 py-1 text-sm ${reason ? 'text-[hsl(var(--muted-foreground))]' : ''}`}>
                    <input type="checkbox" disabled={Boolean(reason)} checked={!reason && !unticked.includes(other.id)}
                      onChange={(event) => setUnticked((current) => event.target.checked ? current.filter((id) => id !== other.id) : [...current, other.id])} />
                    {other.task} ({days.map(shortDay).join(', ')} to {shiftDates(days, shift).map(shortDay).join(', ')}){reason && `. ${reason}`}
                  </label>
                );
              })}
            </fieldset>
          )}
          {!isHarnold && <p className="text-xs text-[hsl(var(--muted-foreground))]">Crew moves go to Harnold to check.</p>}
        </div>
      )}

      {mode === 'skip' && (
        <div>
          <label htmlFor="spray-skip-reason" className="mb-1 block text-sm font-semibold">Why skip this spray?</label>
          <textarea id="spray-skip-reason" value={reason} maxLength={200} rows={3}
            onChange={(event) => { setReason(event.target.value); setProblem(''); }}
            className="mb-2 w-full rounded-lg border border-[hsl(var(--border))] bg-transparent p-2 text-base" />
          <p className="mb-2 text-xs text-[hsl(var(--muted-foreground))]">Harnold sees this and can put the spray back.</p>
        </div>
      )}

      {problem && <p role="alert" className="my-2 rounded-lg bg-[hsl(42_74%_88%)] p-2 text-sm">{problem}</p>}
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" onClick={onClose} className={plain}>Cancel</button>
        {mode === 'move' && <button type="button" onClick={move} disabled={Boolean(ownRule)} className={`${primary} disabled:opacity-50`}>Move spray</button>}
        {mode === 'skip' && <button type="button" onClick={skip} className={primary}>Skip spray</button>}
      </div>
    </Sheet>
  );
}
