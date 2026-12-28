import { useState } from 'react';
import { CalendarDays, ChevronRight, X } from 'lucide-react';
import type { TaskRecurrence } from '@workspace/api-client-react';
import { FormField } from './farm-planner';
import { ScheduledDatePicker } from './scheduled-date-picker';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { monthLabel } from '@/lib/task-month';
import { calendarStartDayKey, formatAucklandDateTimeInput, isValidAucklandDateKey } from '@/lib/task-calendar';
import { shownMonth, whenWarning, withDoBy, withMonth, withPlannedDay, withRepeat, type When } from '@/lib/when-rules';

const REPEATS: Array<[TaskRecurrence, string]> = [
  ['none', 'Does not repeat'], ['weekly', 'Every week'], ['biweekly', 'Every 2 weeks'], ['every4weeks', 'Every 4 weeks'],
  ['monthly', 'Every month'], ['quarterly', 'Every 3 months'], ['halfyearly', 'Every 6 months'], ['yearly', 'Every year'],
];

const dayText = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** "Tue, 22 Dec 2026, 14:00 and 2 more days" */
export function plannedText(when: When): string {
  const day = calendarStartDayKey(when.calendarStart);
  const others = when.scheduledDates.filter((date) => date !== day);
  const first = day ?? others[0];
  if (!first) return 'Not planned yet';
  const time = day && when.calendarStart.length > 10 ? formatAucklandDateTimeInput(when.calendarStart).slice(11, 16) : '';
  const more = others.length - (day ? 0 : 1);
  return `${dayText(first)}${time ? `, ${time}` : ''}${more > 0 ? ` and ${more} more day${more === 1 ? '' : 's'}` : ''}`;
}

/** When a job happens: its month and Do by, the day it is planned on, and how it repeats. They keep each other in step. */
export function WhenSection({ value, onChange, months, setsDoBy, fromCalendar = false, problem = '' }: {
  value: When;
  onChange: (next: When) => void;
  months: string[];
  /** Only Harnold sets Do by. */
  setsDoBy: boolean;
  /** Calendar jobs always keep a date and repeat from the calendar. */
  fromCalendar?: boolean;
  problem?: string;
}) {
  const [linkedDate, setLinkedDate] = useState('');
  const month = shownMonth(value);
  const day = calendarStartDayKey(value.calendarStart);
  const planned = Boolean(day);
  const moreDays = value.scheduledDates.filter((date) => date !== day);
  const warning = whenWarning(value);
  return (
    <fieldset className="space-y-4 rounded-xl border border-[hsl(var(--border))] p-4" data-testid="when-section">
      <legend className="px-1 text-xs font-semibold text-[hsl(var(--muted-foreground))]">When</legend>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Month" hint={planned ? 'Follows the planned day.' : undefined}>
          <select value={month} disabled={planned} onChange={(event) => onChange(withMonth(value, event.target.value, setsDoBy))} data-testid="input-task-month" className="field-input disabled:opacity-70">
            <option value="">No month yet</option>
            {months.map((key) => <option key={key} value={key}>{monthLabel(key)}</option>)}
            {month && !months.includes(month) && <option value={month}>{monthLabel(month)}</option>}
          </select>
        </FormField>
        {setsDoBy && (
          <FormField label="Do by" hint="The month fills this in. Change it if it is sooner.">
            <input type="date" value={value.doBy} onChange={(event) => onChange(withDoBy(value, event.target.value))} data-testid="input-task-do-by" className="field-input" />
          </FormField>
        )}
      </div>
      {warning && <p role="status" data-testid="when-warning" className="text-xs font-semibold text-[hsl(var(--destructive))]">{warning}</p>}
      <details data-testid="planned-day" className="rounded-xl border border-[hsl(var(--border))]">
        <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-3 text-sm [&::-webkit-details-marker]:hidden">
          <CalendarDays size={16} aria-hidden="true" className="shrink-0 text-[hsl(var(--primary))]" />
          <span className="min-w-0 flex-1"><span className="font-semibold">Day: </span><span data-testid="planned-day-text">{plannedText(value)}</span></span>
          <ChevronRight size={15} aria-hidden="true" className="shrink-0 transition-transform [details[open]>summary>&]:rotate-90" />
        </summary>
        <div className="space-y-3 p-3 pt-0">
          <ScheduledDatePicker value={value.calendarStart} onChange={(next) => onChange(withPlannedDay(value, next, setsDoBy))} requireDate={fromCalendar} />
          <div>
            <p className="text-xs font-semibold">More days</p>
            <p className="mt-1 text-[11px] leading-4 text-[hsl(var(--muted-foreground))]">For one job that takes several days.</p>
            <div className="mt-2 flex gap-2">
              <input type="date" value={linkedDate} onChange={(event) => setLinkedDate(event.target.value)} aria-label="Linked task date" className="field-input min-w-0 flex-1 py-2 text-sm" />
              <button type="button" onClick={() => {
                if (!isValidAucklandDateKey(linkedDate)) return;
                onChange({ ...value, scheduledDates: Array.from(new Set([...value.scheduledDates, linkedDate])).sort() });
                setLinkedDate('');
              }} className="rounded-lg border border-[hsl(var(--border))] px-3 text-xs font-semibold hover:bg-[hsl(var(--muted))]">Add day</button>
            </div>
            {moreDays.length > 0 && <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Linked scheduled days">
              {moreDays.map((date) => <li key={date} className="inline-flex items-center gap-1 rounded-md bg-[hsl(var(--primary)/.1)] px-2 py-1 text-[11px] text-[hsl(var(--primary))]">
                {dayText(date)}<button type="button" onClick={() => onChange({ ...value, scheduledDates: value.scheduledDates.filter((item) => item !== date) })} aria-label={`Remove ${date}`} className="rounded p-1 hover:bg-[hsl(var(--primary)/.16)]"><X size={12} /></button>
              </li>)}
            </ul>}
          </div>
        </div>
      </details>
      {problem && <p className="text-xs text-[hsl(var(--destructive))]">{problem}</p>}
      <FormField label="Repeat">
        <Select value={value.recurrence} disabled={fromCalendar} onValueChange={(next) => { if (REPEATS.some(([key]) => key === next)) onChange(withRepeat(value, next as TaskRecurrence)); }}>
          <SelectTrigger data-testid="select-task-recurrence" aria-label="Repeat" className="field-input h-auto min-h-[2.95rem]"><SelectValue /></SelectTrigger>
          <SelectContent position="popper">{REPEATS.map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent>
        </Select>
        {fromCalendar && <p className="mt-1 text-[11px] text-[hsl(var(--muted-foreground))]">Imported calendar tasks cannot become manual recurring routines.</p>}
      </FormField>
    </fieldset>
  );
}
