import type { FarmTask } from '@workspace/api-client-react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { publicHoliday, taskDays } from '@workspace/planner-rules';
import { addDays, dayLabel, weekStartOf } from '@/lib/plan-layout';

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function shiftMonth(month: string, by: number): string {
  const [year, number] = month.split('-').map(Number);
  const index = year * 12 + number - 1 + by;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** Open and done jobs on each day, counted the same way the week view places them. */
function countsByDay(tasks: FarmTask[]): Map<string, { open: number; done: number }> {
  const counts = new Map<string, { open: number; done: number }>();
  for (const task of tasks) {
    // Rejected and skipped jobs are neither open nor work done.
    if (task.reviewStatus === 'rejected' || task.skippedReason) continue;
    for (const day of taskDays(task)) {
      const count = counts.get(day) ?? { open: 0, done: 0 };
      if (task.done) count.done += 1; else count.open += 1;
      counts.set(day, count);
    }
  }
  return counts;
}

/** A calendar month, Monday first; tap a day to open it. */
export function MonthGrid({ month, tasks, today, onPickDay, onMonth }: {
  month: string;
  tasks: FarmTask[];
  today: string;
  onPickDay: (date: string) => void;
  onMonth: (month: string) => void;
}) {
  const counts = countsByDay(tasks);
  const first = `${month}-01`;
  const last = addDays(`${shiftMonth(month, 1)}-01`, -1);
  const days: string[] = [];
  for (let day = weekStartOf(first); day <= last || days.length % 7; day = addDays(day, 1)) days.push(day);
  const [year, number] = month.split('-').map(Number);
  const holidays = days.filter((day) => day.startsWith(month) && publicHoliday(day));

  return (
    <section className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-3">
      <div className="mb-3 flex items-center gap-2">
        <button type="button" aria-label="Last month" onClick={() => onMonth(shiftMonth(month, -1))} className="rounded-lg border border-[hsl(var(--border))] p-2"><ChevronLeft size={16} /></button>
        <h2 className="flex-1 text-center font-serif text-lg font-semibold">{MONTH_NAMES[number - 1]} {year}</h2>
        <button type="button" aria-label="Next month" onClick={() => onMonth(shiftMonth(month, 1))} className="rounded-lg border border-[hsl(var(--border))] p-2"><ChevronRight size={16} /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center font-mono text-[10px] uppercase text-[hsl(var(--muted-foreground))]">
        {WEEKDAYS.map((name) => <span key={name}>{name}</span>)}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {days.map((day) => {
          const count = counts.get(day);
          const inMonth = day.startsWith(month);
          const holiday = publicHoliday(day);
          return (
            <button
              key={day}
              type="button"
              data-testid={`month-day-${day}`}
              aria-current={day === today ? 'date' : undefined}
              onClick={() => onPickDay(day)}
              className={`flex min-h-16 flex-col items-start rounded-lg border p-1.5 text-left text-xs ${day === today ? 'border-[hsl(var(--accent))]' : 'border-[hsl(var(--border))]'} ${inMonth ? '' : 'opacity-40'} ${holiday ? 'bg-[hsl(42_74%_88%)]' : ''}`}
            >
              <span className="font-semibold">{Number(day.slice(8))}</span>
              {/* Too narrow for the name on a phone; it is in the list below. */}
              {holiday && <span className="sr-only font-semibold sm:not-sr-only">{holiday}</span>}
              {count?.open ? <span>{count.open} job{count.open === 1 ? '' : 's'}</span> : null}
              {count?.done ? <span className="text-[hsl(var(--muted-foreground))]">{count.done} done</span> : null}
            </button>
          );
        })}
      </div>
      {holidays.length > 0 && (
        <dl data-testid="month-holidays" className="mt-3 space-y-1 text-sm sm:hidden">
          {holidays.map((day) => <div key={day} className="flex gap-3"><dt className="w-14 shrink-0 font-semibold">{dayLabel(day)}</dt><dd>{publicHoliday(day)}</dd></div>)}
        </dl>
      )}
    </section>
  );
}
