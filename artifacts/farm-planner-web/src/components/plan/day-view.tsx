import type { FarmTask } from '@workspace/api-client-react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { sortDay, taskDays } from '@workspace/planner-rules';
import { addDays, dayLabel } from '@/lib/plan-layout';
import { HolidayName } from './holiday-name';
import { PlanJobRow } from './plan-job-row';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** One day in its order, with the job I'm on at the top. */
export function DayView({ date, tasks, pinnedTaskId, today, onOpen, onDate }: {
  date: string;
  tasks: FarmTask[];
  pinnedTaskId?: string;
  today: string;
  onOpen: (task: FarmTask, date: string) => void;
  onDate: (date: string) => void;
}) {
  const sorted = sortDay(date, tasks.filter((task) => task.reviewStatus !== 'rejected' && taskDays(task).includes(date)));
  const pinned = sorted.find((task) => task.id === pinnedTaskId);
  const rows = pinned ? [pinned, ...sorted.filter((task) => task !== pinned)] : sorted;
  return (
    <section data-testid="day-view" className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-3">
      <div className="mb-3 flex items-center gap-2">
        <button type="button" aria-label="Previous day" onClick={() => onDate(addDays(date, -1))} className="rounded-lg border border-[hsl(var(--border))] p-2"><ChevronLeft size={16} /></button>
        <h2 className="flex-1 text-center font-serif text-lg font-semibold">{dayLabel(date)} {MONTHS[Number(date.slice(5, 7)) - 1]}</h2>
        <button type="button" aria-label="Next day" onClick={() => onDate(addDays(date, 1))} className="rounded-lg border border-[hsl(var(--border))] p-2"><ChevronRight size={16} /></button>
        <button type="button" onClick={() => onDate(today)} disabled={date === today} className="rounded-lg border border-[hsl(var(--border))] px-3 py-1.5 text-sm disabled:opacity-50">Today</button>
      </div>
      <HolidayName date={date} className="mx-auto mb-3" />
      {rows.length ? (
        <ol className="space-y-1.5">
          {rows.map((task) => (
            <li key={task.id}>
              <PlanJobRow task={task} order={sorted.indexOf(task) + 1} from={date} pinned={task === pinned} onOpen={() => onOpen(task, date)} />
            </li>
          ))}
        </ol>
      ) : <p className="py-6 text-center text-sm text-[hsl(var(--muted-foreground))]">Nothing on this day.</p>}
    </section>
  );
}
