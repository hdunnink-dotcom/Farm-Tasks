import type { FarmTask } from '@workspace/api-client-react';
import type { ColumnSize } from '@/lib/plan-layout';
import { dayLabel } from '@/lib/plan-layout';
import { LoadLine } from './load-line';
import { PlanJobRow } from './plan-job-row';

export function DayColumn({ date, size, jobs, loads, people, today, onOpen }: {
  date: string;
  size: ColumnSize;
  jobs: FarmTask[];
  loads: Record<string, { hours: number; unknown: number }>;
  people: Record<string, string>;
  today: string;
  onOpen: (task: FarmTask, date: string) => void;
}) {
  const past = date < today;
  return (
    <section
      data-testid={`plan-day-${date}`}
      data-day={date}
      data-size={size}
      data-past={past ? 'true' : 'false'}
      className={`flex min-w-0 flex-col gap-2 rounded-xl border border-[hsl(var(--border))] p-2 ${past ? 'bg-[hsl(var(--muted)/.5)] opacity-70' : 'bg-[hsl(42_45%_97%)]'} ${date === today ? 'ring-2 ring-[hsl(var(--accent))]' : ''}`}
    >
      <header className="flex items-baseline justify-between">
        <h3 className="font-serif text-base font-semibold">{dayLabel(date)}</h3>
        {date === today && <span className="font-mono text-[10px] uppercase tracking-wider text-[hsl(var(--accent))]">Today</span>}
      </header>
      <LoadLine loads={loads} people={people} />
      <div className="flex flex-col gap-1.5" data-day-list={date}>
        {jobs.map((task, index) => <PlanJobRow key={task.id} task={task} order={index + 1} onOpen={() => onOpen(task, date)} />)}
      </div>
    </section>
  );
}
