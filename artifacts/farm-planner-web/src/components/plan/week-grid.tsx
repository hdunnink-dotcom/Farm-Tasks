import { useMemo } from 'react';
import type { FarmTask } from '@workspace/api-client-react';
import { dayLoads, sortDay, taskDays } from '@workspace/planner-rules';
import { addDays, asPlanTask, dateInWeek, type PlanColumns } from '@/lib/plan-layout';
import { DayColumn } from './day-column';

/** The plan for one or two weeks: a column per day with its hours line and ordered jobs. */
export function WeekGrid({ weekStart, columns, tasks, people, today, onOpen, liftedId, spot }: {
  weekStart: string;
  columns: PlanColumns;
  tasks: FarmTask[];
  people: Record<string, string>;
  today: string;
  onOpen: (task: FarmTask, date: string) => void;
  liftedId?: string | null;
  spot?: { date: string; beforeId: string | null; pos: number } | null;
}) {
  const weeks = useMemo(() => Array.from({ length: columns.weeks }, (_, index) => addDays(weekStart, index * 7)), [columns.weeks, weekStart]);
  const live = useMemo(() => tasks.filter((task) => task.reviewStatus !== 'rejected'), [tasks]);
  const planTasks = useMemo(() => live.map(asPlanTask), [live]);
  const template = columns.days.map((day) => (day.size === 'wide' ? 'minmax(0,1.6fr)' : 'minmax(0,1fr)')).join(' ');
  return (
    <div className="flex flex-col gap-4">
      {weeks.map((start) => (
        <div
          key={start}
          data-testid={`plan-week-${start}`}
          data-layout={columns.stacked ? 'stacked' : 'columns'}
          className="plan-week grid gap-2"
          style={{ gridTemplateColumns: columns.stacked ? 'minmax(0,1fr)' : template }}
        >
          {columns.days.map(({ dow, size }) => {
            const date = dateInWeek(start, dow);
            const jobs = sortDay(date, live.filter((task) => taskDays(task).includes(date)));
            return (
              <DayColumn key={date} date={date} size={size} jobs={jobs} loads={dayLoads(date, planTasks)} people={people} today={today} onOpen={onOpen} liftedId={liftedId} gap={spot?.date === date ? spot : null} />
            );
          })}
        </div>
      ))}
    </div>
  );
}
