import type { FarmTask } from '@workspace/api-client-react';
import type { ColumnSize } from '@/lib/plan-layout';
import { dayLabel } from '@/lib/plan-layout';
import { LoadLine } from './load-line';
import { PlanJobRow } from './plan-job-row';
import { DropGap } from './drop-gap';
import { HolidayName } from './holiday-name';

export function DayColumn({ date, size, jobs, loads, people, today, onOpen, liftedId, gap }: {
  date: string;
  size: ColumnSize;
  jobs: FarmTask[];
  loads: Record<string, { hours: number; unknown: number }>;
  people: Record<string, string>;
  today: string;
  onOpen: (task: FarmTask, date: string) => void;
  liftedId?: string | null;
  gap?: { beforeId: string | null; pos: number } | null;
}) {
  const past = date < today;
  return (
    <section
      data-testid={`plan-day-${date}`}
      data-day={date}
      data-drop-day={date}
      data-size={size}
      data-past={past ? 'true' : 'false'}
      className={`flex min-w-0 flex-col gap-2 rounded-xl border border-[hsl(var(--border))] p-2 ${past ? 'bg-[hsl(var(--muted)/.5)] opacity-70' : 'bg-[hsl(42_45%_97%)]'} ${date === today ? 'ring-2 ring-[hsl(var(--accent))]' : ''} ${gap ? 'bg-[hsl(210_80%_97%)]' : ''}`}
    >
      <header className="flex items-baseline justify-between">
        <h3 className="font-serif text-base font-semibold">{dayLabel(date)}</h3>
        {date === today && <span className="font-mono text-[10px] uppercase tracking-wider text-[hsl(var(--accent))]">Today</span>}
      </header>
      <HolidayName date={date} />
      <LoadLine loads={loads} people={people} />
      <div className="flex flex-col gap-1.5" data-day-list={date}>
        {jobs.map((task, index) => (
          <div key={task.id} className="contents">
            {gap && gap.beforeId === task.id && <DropGap pos={gap.pos} />}
            <PlanJobRow task={task} order={index + 1} from={date} lifted={task.id === liftedId} onOpen={() => onOpen(task, date)} />
          </div>
        ))}
        {gap && !gap.beforeId && <DropGap pos={gap.pos} />}
      </div>
    </section>
  );
}
