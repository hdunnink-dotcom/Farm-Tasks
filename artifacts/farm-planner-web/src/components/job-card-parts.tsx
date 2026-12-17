import type { FarmTask } from '@workspace/api-client-react';
import { Ban, CalendarRange, Clock, Copy, CheckCircle2, Pin, PinOff, Trash2 } from 'lucide-react';
import { dayLabel } from '@/lib/plan-layout';
import { biogroLine } from '@/lib/biogro-line';

export interface PlaceName { id: string; name: string }

export interface JobCardActions {
  pinned?: boolean;
  onPin?: (task: FarmTask) => void;
  onUnpin?: (task: FarmTask) => void;
  onDone?: (task: FarmTask) => void;
  onMove?: (task: FarmTask) => void;
  onCopy?: (task: FarmTask) => void;
  onDelete?: (task: FarmTask) => void;
  onSkip?: (task: FarmTask) => void;
  /** Only passed when I may still add my hours to this job. */
  onAddHours?: (task: FarmTask) => void;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEATHER: Record<string, string> = { dry: 'Needs dry weather', calm: 'Needs calm weather', evening: 'Evening job' };

function longDay(date: string): string {
  return `${dayLabel(date)} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;
}

function hours(value: number): string {
  return `${Number.isInteger(value) ? value : Number(value.toFixed(2))} h a person a day`;
}

/** Badges for moves and Harnold's check. */
export function JobCardBadges({ task }: { task: FarmTask }) {
  const movedBy = task.pendingMove?.movedByName;
  const waiting = task.reviewStatus === 'pending';
  const checked = task.reviewStatus === 'approved' && Boolean(task.submittedById);
  return (
    <>
      {task.fixedDate && <span data-testid="job-card-fixed" className="rounded-full bg-[hsl(var(--secondary))] px-3 py-1.5 text-xs font-semibold">Fixed date</span>}
      {movedBy && <span className="rounded-full bg-[hsl(42_74%_88%)] px-3 py-1.5 text-xs font-semibold text-[hsl(30_50%_30%)]">Moved by {movedBy}</span>}
      {waiting && <span className="rounded-full bg-[hsl(var(--muted))] px-3 py-1.5 text-xs font-semibold">Waiting for Harnold</span>}
      {checked && <span className="rounded-full bg-[hsl(140_35%_90%)] px-3 py-1.5 text-xs font-semibold text-[hsl(140_40%_25%)]">Checked by Harnold</span>}
    </>
  );
}

/** Do-by, hours, weather and places, each only when the job has it. */
export function JobCardFacts({ task, places = [] }: { task: FarmTask; places?: PlaceName[] }) {
  const placeNames = (task.placeIds ?? []).map((id) => places.find((place) => place.id === id)?.name).filter(Boolean);
  const facts: Array<[string, string, string]> = [];
  if (task.doBy) facts.push(['job-card-do-by', 'Do by', longDay(task.doBy)]);
  if (task.estimatedHours) facts.push(['job-card-hours', 'Hours', hours(task.estimatedHours)]);
  if (task.weatherNeed && WEATHER[task.weatherNeed]) facts.push(['job-card-weather', 'Weather', WEATHER[task.weatherNeed]]);
  if (placeNames.length) facts.push(['job-card-places', 'Places', placeNames.join(', ')]);
  if (!facts.length) return null;
  return (
    <div className="grid gap-4 text-sm sm:grid-cols-2">
      {facts.map(([testId, label, value]) => <div key={testId} data-testid={testId}><p className="detail-label">{label}</p><p className="mt-1 text-sm">{value}</p></div>)}
    </div>
  );
}

function shortHours(value: number): string {
  return `${Number(value.toFixed(2))} h`;
}

/** "Hours worked: Kit 2 h, Lou 1.5 h", added up per person over all days. */
export function JobCardWorked({ task }: { task: FarmTask }) {
  const totals = new Map<string, { name: string; hours: number }>();
  for (const entry of task.workedHours ?? []) {
    const total = totals.get(entry.memberId) ?? { name: entry.memberName, hours: 0 };
    total.hours += entry.hours;
    totals.set(entry.memberId, total);
  }
  if (!totals.size) return null;
  const line = [...totals.values()].map((total) => `${total.name} ${shortHours(total.hours)}`).join(', ');
  return <p data-testid="job-card-worked" className="text-sm">Hours worked: {line}</p>;
}

/** "Skipped by Lou: reason" on a job marked no longer needed. */
export function JobCardSkipped({ task }: { task: FarmTask }) {
  if (!task.skippedReason) return null;
  const who = task.skippedByName ? ` by ${task.skippedByName}` : '';
  return <p data-testid="job-card-skipped" className="rounded-xl bg-[hsl(var(--muted))] px-3 py-2 text-sm">Skipped{who}: {task.skippedReason}</p>;
}

export function JobCardBiogro({ task }: { task: FarmTask }) {
  const line = biogroLine(task);
  if (!line) return null;
  return <p data-testid="job-card-biogro" className="rounded-xl border border-dashed border-[hsl(var(--primary))] px-3 py-2 text-sm font-medium">{line}</p>;
}

const actionClass = 'inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[hsl(var(--border))] px-3 text-sm font-semibold hover:bg-[hsl(var(--muted))]';

/** The job card's buttons. Delete is Harnold's only. */
export function JobCardActionBar({ task, isHarnold, actions }: { task: FarmTask; isHarnold: boolean; actions: JobCardActions }) {
  const open = !task.done && task.reviewStatus !== 'pending' && task.reviewStatus !== 'rejected';
  const buttons = [
    open && !actions.pinned && actions.onPin && <button key="pin" type="button" className={actionClass} onClick={() => actions.onPin?.(task)}><Pin size={15} aria-hidden="true" />I'm on it</button>,
    actions.pinned && actions.onUnpin && <button key="unpin" type="button" className={actionClass} onClick={() => actions.onUnpin?.(task)}><PinOff size={15} aria-hidden="true" />Stop working on it</button>,
    !task.done && actions.onDone && <button key="done" type="button" className={actionClass} onClick={() => actions.onDone?.(task)}><CheckCircle2 size={15} aria-hidden="true" />Done</button>,
    !task.done && actions.onMove && <button key="move" type="button" className={actionClass} onClick={() => actions.onMove?.(task)}><CalendarRange size={15} aria-hidden="true" />Change date</button>,
    !task.done && actions.onSkip && <button key="skip" type="button" className={actionClass} onClick={() => actions.onSkip?.(task)}><Ban size={15} aria-hidden="true" />Skip job</button>,
    task.done && actions.onAddHours && <button key="hours" type="button" className={actionClass} onClick={() => actions.onAddHours?.(task)}><Clock size={15} aria-hidden="true" />Add my hours</button>,
    actions.onCopy && <button key="copy" type="button" className={actionClass} onClick={() => actions.onCopy?.(task)}><Copy size={15} aria-hidden="true" />Copy to another day</button>,
    isHarnold && actions.onDelete && <button key="delete" type="button" className={`${actionClass} text-[hsl(var(--destructive))]`} onClick={() => actions.onDelete?.(task)}><Trash2 size={15} aria-hidden="true" />Delete</button>,
  ].filter(Boolean);
  if (!buttons.length) return null;
  return <div data-testid="job-card-actions" className="flex flex-wrap gap-2">{buttons}</div>;
}
