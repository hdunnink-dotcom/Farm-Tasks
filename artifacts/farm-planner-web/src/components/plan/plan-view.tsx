import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import type { FarmTask } from '@workspace/api-client-react';
import { ChevronLeft, ChevronRight, Printer } from 'lucide-react';
import { moveWarnings, sortDay, taskDays } from '@workspace/planner-rules';
import { addDays, asPlanTask, assigneesOf, filterByPerson, planColumns, weekStartOf, workDaysLookup } from '@/lib/plan-layout';
import { usePlanDrag } from '@/hooks/use-plan-drag';
import { DragLabel } from './drag-label';
import { WeekGrid } from './week-grid';
import { ToPlanList } from './to-plan-list';
import { DayView } from './day-view';
import { MonthGrid } from './month-grid';
import { PlanPrint } from './plan-print';

export type PlanViewMode = 'week' | 'day' | 'month';
const MODES: Array<[PlanViewMode, string]> = [['week', 'Week'], ['day', 'Day'], ['month', 'Month']];

/** Names by member id, taken from the jobs themselves so it works for crew and Harnold alike. */
export function peopleFrom(tasks: FarmTask[]): Record<string, string> {
  const people: Record<string, string> = {};
  for (const task of tasks) {
    const ids = assigneesOf(task);
    const names = task.assigneeNames?.length ? task.assigneeNames : task.assigneeName ? [task.assigneeName] : [];
    ids.forEach((id, index) => { if (names[index]) people[id] = names[index]; });
  }
  return people;
}

export function PlanView({ tasks, isHarnold, myId, today, width, onOpen, aboveGrid, rainyDays = [], onMove, onReorder, onBlocked, initialView = 'week', pinnedTaskId, workDaysById }: {
  tasks: FarmTask[];
  isHarnold: boolean;
  myId: string;
  today: string;
  width: number;
  onOpen: (task: FarmTask, date?: string) => void;
  aboveGrid?: ReactNode;
  rainyDays?: string[];
  onMove?: (task: FarmTask, from: string | null, to: string, order: string[]) => void;
  onReorder?: (date: string, order: string[]) => void;
  onBlocked?: (reason: string) => void;
  initialView?: PlanViewMode;
  /** The job I am on, shown first in the Day view. */
  pinnedTaskId?: string;
  /** Each person's work days, for the Extra day warning. */
  workDaysById?: Record<string, number[]>;
}) {
  const thisWeek = weekStartOf(today);
  const [weekStart, setWeekStart] = useState(thisWeek);
  const [person, setPerson] = useState(isHarnold ? 'all' : myId);
  const [showWeekend, setShowWeekend] = useState(false);
  const [view, setView] = useState<PlanViewMode>(initialView);
  const [day, setDay] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const people = useMemo(() => peopleFrom(tasks), [tasks]);
  const shown = useMemo(() => filterByPerson(tasks, person), [tasks, person]);
  const columns = planColumns(width, showWeekend);
  const [printing, setPrinting] = useState(false);
  const printDate = view === 'week' ? weekStart : view === 'day' ? day : `${month}-01`;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const planTasks = useMemo(() => tasks.map(asPlanTask), [tasks]);
  const dayIds = useCallback(
    (date: string) => sortDay(date, shown.filter((task) => task.reviewStatus !== 'rejected' && taskDays(task).includes(date))).map((task) => task.id),
    [shown],
  );
  const warningsFor = useCallback(
    (task: FarmTask, date: string) => moveWarnings(asPlanTask(task), date, { today, tasks: planTasks, rainyDays, names: people, workDaysFor: workDaysLookup(workDaysById) }),
    [today, planTasks, rainyDays, people, workDaysById],
  );
  const { drag, labelRef } = usePlanDrag({
    containerRef,
    tasks,
    isHarnold,
    today,
    weekStart,
    setWeekStart,
    dayIds,
    warningsFor,
    onMove: (task, from, to, order) => onMove?.(task, from, to, order),
    onReorder: (date, order) => onReorder?.(date, order),
    onBlocked: (reason) => onBlocked?.(reason),
  });

  return (
    <div className="flex flex-col gap-4">
      <div role="tablist" aria-label="Plan view" className="flex w-fit rounded-xl border border-[hsl(var(--border))] p-0.5">
        {MODES.map(([mode, label]) => (
          <button key={mode} type="button" role="tab" aria-selected={view === mode} onClick={() => { setView(mode); if (mode === 'day') setDay(today); }} className={`min-h-10 rounded-lg px-4 text-sm font-semibold ${view === mode ? 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]' : ''}`}>{label}</button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {view === 'week' && <>
        <button type="button" aria-label="Last week" onClick={() => setWeekStart(addDays(weekStart, -7))} className="rounded-lg border border-[hsl(var(--border))] p-2"><ChevronLeft size={16} /></button>
        <button type="button" onClick={() => setWeekStart(thisWeek)} disabled={weekStart === thisWeek} className="rounded-lg border border-[hsl(var(--border))] px-3 py-1.5 text-sm disabled:opacity-50">This week</button>
        <button type="button" aria-label="Next week" onClick={() => setWeekStart(addDays(weekStart, 7))} className="rounded-lg border border-[hsl(var(--border))] p-2"><ChevronRight size={16} /></button>
        </>}
        {isHarnold && (
          <label className="ml-2 flex items-center gap-2 text-sm">
            <span>Person</span>
            <select aria-label="Person" value={person} onChange={(event) => setPerson(event.target.value)} className="rounded-lg border border-[hsl(var(--border))] bg-transparent px-2 py-1.5">
              <option value="all">Everyone</option>
              {Object.entries(people).sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
        )}
        <button type="button" onClick={() => setPrinting(true)} className="ml-auto inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[hsl(var(--border))] px-3 text-sm"><Printer size={15} aria-hidden="true" />{view === 'month' ? 'Print month' : 'Print week'}</button>
        {view === 'week' && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" aria-label="Show weekend" checked={showWeekend} onChange={(event) => setShowWeekend(event.target.checked)} />
            Weekend
          </label>
        )}
      </div>
      {view !== 'month' && aboveGrid}
      {view === 'day' && <DayView date={day} tasks={shown} pinnedTaskId={pinnedTaskId} today={today} onOpen={onOpen} onDate={setDay} />}
      {view === 'month' && <MonthGrid month={month} tasks={shown} today={today} onMonth={setMonth} onPickDay={(date) => { setDay(date); setView('day'); }} />}
      {/* Stays mounted in Day and Month so the drag listeners stay on it. */}
      <div ref={containerRef} hidden={view !== 'week'} className="flex flex-col gap-4">
        <WeekGrid weekStart={weekStart} columns={columns} tasks={shown} people={people} today={today} onOpen={onOpen} liftedId={drag?.taskId} spot={drag?.spot} />
        <ToPlanList tasks={shown} onOpen={(task) => onOpen(task)} />
      </div>
      {printing && (
        <PlanPrint
          tasks={shown}
          period={view === 'month' ? 'month' : 'week'}
          date={printDate}
          late={view === 'month' ? month === today.slice(0, 7) : weekStartOf(printDate) === thisWeek}
          who={person === 'all' ? '' : people[person] ?? ''}
          onDone={() => setPrinting(false)}
        />
      )}
      {drag && <DragLabel drag={drag} labelRef={labelRef} />}
    </div>
  );
}
