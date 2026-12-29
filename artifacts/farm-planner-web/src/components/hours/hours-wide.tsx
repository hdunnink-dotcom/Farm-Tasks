import { useState, type ReactNode } from 'react';
import type { ClockDay, HoursEntry, HoursEvent, JobTimeEntry, SubmittedDay, WorkTypes } from '@workspace/api-client-react';
import { ChevronLeft, ChevronRight, Printer } from 'lucide-react';
import { canEditHours, historyLine, hoursText, teamWeek, type TeamPerson } from '@/lib/hours-week';
import { dayTotals, periodLabel, periodRange, personSummaries, workBreakdown, type HoursMode } from '@/lib/hours-summary';
import { shortDay } from '@/lib/my-hours';
import { dayKey, submittedStates } from '@/lib/day-check';
import { DayCell, PersonDays, type EditHours, type PickDay } from './hours-view';

const button = 'min-h-11 rounded-lg px-3 text-sm font-semibold';
const outline = `${button} border border-[hsl(var(--border))]`;
const muted = 'text-[hsl(var(--muted-foreground))]';
const card = 'rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))]';

function isWeekend(date: string): boolean {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 || day === 6;
}

function cell(hours: number | undefined): string {
  return hours ? hoursText(hours) : '';
}

/** Harnold's Hours page on a PC: a week or a month by person, day, work type and job. */
export function HoursWide({ meId, today, mode, start, entries, history, onMode, onPeriod, onEdit, onPrint, workTypes, submitted = [], loading = false, monthPanel, team, onPickDay, clocks = [], jobTimes = [] }: {
  meId: string;
  today: string;
  mode: HoursMode;
  start: string;
  entries: HoursEntry[];
  history: HoursEvent[];
  onMode: (mode: HoursMode) => void;
  onPeriod: (by: -1 | 1) => void;
  onEdit: EditHours;
  workTypes?: WorkTypes;
  submitted?: SubmittedDay[];
  onPrint: (memberId: string | null) => void;
  /** The period is still loading, so there is nothing to print yet. */
  loading?: boolean;
  /** The month check, shown under the month's own buttons. */
  monthPanel?: ReactNode;
  /** Everyone on the team, so people without hours have a row too. */
  team?: TeamPerson[];
  onPickDay?: PickDay;
  clocks?: ClockDay[];
  jobTimes?: JobTimeEntry[];
}) {
  const [person, setPerson] = useState<string | null>(null);
  const { from, days } = periodRange(mode, start);
  const unit = mode === 'week' ? 'week' : 'month';
  const shown = entries.filter((entry) => days.includes(entry.date));
  const rows = teamWeek(shown, days, team);
  const people = personSummaries(shown);
  const groups = workBreakdown(shown);
  const perDay = dayTotals(shown, days);
  const states = submittedStates(shown, submitted);
  const total = shown.reduce((sum, entry) => sum + entry.hours, 0);
  const selected = rows.find((row) => row.memberId === person);
  const lines = [...history].sort((a, b) => b.at.localeCompare(a.at));
  const atLatest = from >= periodRange(mode, today).from;
  const highlight = (memberId: string) => (memberId === person ? 'bg-[hsl(var(--muted))]' : '');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-[hsl(var(--border))] p-0.5">
          {(['week', 'month'] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => onMode(value)}
              className={`${button} ${mode === value ? 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]' : ''}`}
            >
              {value === 'week' ? 'Week' : 'Month'}
            </button>
          ))}
        </div>
        <button type="button" aria-label={`Previous ${unit}`} onClick={() => onPeriod(-1)} className={outline}><ChevronLeft size={16} /></button>
        <p className="min-w-48 text-center text-sm font-semibold">{periodLabel(mode, start)}</p>
        <button type="button" aria-label={`Next ${unit}`} disabled={atLatest} onClick={() => onPeriod(1)} className={`${outline} disabled:opacity-40`}><ChevronRight size={16} /></button>
        {mode === 'month' && (
          <button type="button" disabled={loading} onClick={() => onPrint(null)} className={`${outline} ml-auto disabled:opacity-40 inline-flex items-center gap-2`}>
            <Printer size={16} aria-hidden /> Print timesheets
          </button>
        )}
      </div>

      {mode === 'month' && monthPanel}

      {loading || !rows.length ? (
        <p className={`text-sm ${muted}`}>{loading ? 'Loading the hours…' : `No hours this ${unit}.`}</p>
      ) : (
        <>
          <div data-testid="hours-summary" className="flex flex-wrap gap-3">
            <div data-testid="summary-total" className={`${card} min-w-36 px-4 py-3`}>
              <p className={`text-xs ${muted}`}>Team total</p>
              <p className="text-2xl font-semibold">{hoursText(total)} h</p>
            </div>
            {people.map((row) => (
              <div key={row.memberId} data-testid={`summary-person-${row.memberId}`} className={`${card} min-w-36 px-4 py-3`}>
                <p className={`text-xs ${muted}`}>{row.memberName}</p>
                <p className="text-xl font-semibold">{hoursText(row.total)} h</p>
                <p className={`text-xs ${muted}`}>{row.days} {row.days === 1 ? 'day' : 'days'}</p>
              </div>
            ))}
            {groups.map((group) => (
              <div key={group.category} data-testid={`summary-type-${group.category}`} className={`${card} min-w-36 bg-[hsl(var(--muted))] px-4 py-3`}>
                <p className={`text-xs ${muted}`}>{group.category}</p>
                <p className="text-xl font-semibold">{hoursText(group.total)} h</p>
              </div>
            ))}
          </div>

          <div className={`${card} overflow-x-auto`}>
            <table data-testid="wide-grid" className="w-full text-sm">
              <thead>
                <tr className={`text-xs ${muted}`}>
                  <th className="px-2 py-2 text-left font-medium">Person</th>
                  {days.map((day) => (
                    <th key={day} data-day={day} className={`whitespace-nowrap px-1 py-2 text-center font-medium ${isWeekend(day) ? 'bg-[hsl(var(--muted))]' : ''}`}>{shortDay(day)}</th>
                  ))}
                  <th className="px-2 py-2 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.memberId} data-testid={`wide-row-${row.memberId}`} className={`border-t border-[hsl(var(--border))] ${highlight(row.memberId)}`}>
                    <td className="px-2 py-1">
                      <button type="button" onClick={() => setPerson(row.memberId === person ? null : row.memberId)} className="min-h-11 text-left font-semibold underline-offset-2 hover:underline">{row.memberName}</button>
                    </td>
                    {days.map((day) => (
                      <td key={day} data-testid={`wide-cell-${row.memberId}-${day}`} className={`whitespace-nowrap px-1 py-1 text-center ${isWeekend(day) ? 'bg-[hsl(var(--muted))]' : ''}`}>
                        <DayCell row={row} day={day} today={today} state={states.get(dayKey(row.memberId, day))} clocks={clocks} onPickDay={onPickDay} />
                      </td>
                    ))}
                    <td data-testid={`wide-row-total-${row.memberId}`} className="px-2 py-1 text-right font-semibold">{hoursText(row.total)}</td>
                  </tr>
                ))}
                <tr className="border-t-2 border-[hsl(var(--border))] font-semibold">
                  <td className="px-2 py-2">All</td>
                  {days.map((day) => (
                    <td key={day} data-testid={`wide-day-total-${day}`} className={`whitespace-nowrap px-1 py-2 text-center ${isWeekend(day) ? 'bg-[hsl(var(--muted))]' : ''}`}>{cell(perDay[day])}</td>
                  ))}
                  <td className="px-2 py-2 text-right">{hoursText(total)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          {!person && <p className={`text-xs ${muted}`}>{onPickDay ? 'Click a day to add or change hours. ' : ''}A tick marks a submitted day, a dot hours added or changed later, a clock that the clock and the job hours differ.</p>}
        </>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section>
          {shown.length > 0 && (
            <>
              <h2 className="detail-label mb-2">Work by job</h2>
              <div className={`${card} overflow-x-auto`}>
                <table data-testid="work-breakdown" className="w-full text-sm">
                  <thead>
                    <tr className={`text-xs ${muted}`}>
                      <th className="px-2 py-2 text-left font-medium">Work type and job</th>
                      {people.map((row) => <th key={row.memberId} className={`px-2 py-2 text-right font-medium ${highlight(row.memberId)}`}>{row.memberName}</th>)}
                      <th className="px-2 py-2 text-right font-medium">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {groups.flatMap((group) => [
                      <tr key={`type-${group.category}`} data-testid={`type-row-${group.category}`} className="border-t-2 border-[hsl(var(--border))] font-semibold">
                        <td className="px-2 py-2">{group.category}</td>
                        {people.map((row) => <td key={row.memberId} className={`px-2 py-2 text-right ${highlight(row.memberId)}`}>{cell(group.perMember[row.memberId])}</td>)}
                        <td className="px-2 py-2 text-right">{hoursText(group.total)}</td>
                      </tr>,
                      ...group.jobs.map((job) => (
                        <tr key={`job-${group.category}-${job.taskId}`} data-testid={`job-row-${job.taskId}`} className="border-t border-[hsl(var(--border))]">
                          <td className="py-1 pl-5 pr-2">
                            {job.title}
                            {job.location && <span className={`ml-2 text-xs ${muted}`}>{job.location}</span>}
                          </td>
                          {people.map((row) => (
                            <td key={row.memberId} data-testid={`job-cell-${job.taskId}-${row.memberId}`} className={`px-2 py-1 text-right ${highlight(row.memberId)}`}>{cell(job.perMember[row.memberId])}</td>
                          ))}
                          <td className="px-2 py-1 text-right">{hoursText(job.total)}</td>
                        </tr>
                      )),
                    ])}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>

        <aside className="space-y-5">
          {selected ? (
            <section>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="detail-label">{selected.memberName}</h2>
                {mode === 'month' && (
                  <button type="button" onClick={() => onPrint(selected.memberId)} className={`${outline} inline-flex items-center gap-2`}>
                    <Printer size={16} aria-hidden /> Print {selected.memberName}&apos;s timesheet
                  </button>
                )}
              </div>
              <PersonDays
                entries={shown.filter((entry) => entry.memberId === selected.memberId)}
                days={days}
                editable={(entry) => canEditHours(entry, { meId, isHarnold: true, today })}
                onEdit={onEdit}
                workTypes={workTypes}
                totalLabel={mode === 'week' ? 'Week total' : 'Month total'}
                emptyText={`No hours this ${unit}.`}
                clocks={clocks.filter((clock) => clock.memberId === selected.memberId)}
                jobTimes={jobTimes.filter((time) => time.memberId === selected.memberId)}
              />
            </section>
          ) : (
            shown.length > 0 && <p className={`text-sm ${muted}`}>Click a name to see their days and change hours.</p>
          )}
          <section>
            <h2 className="detail-label mb-2">Changes this {unit}</h2>
            {!lines.length ? <p className={`text-sm ${muted}`}>No changes this {unit}.</p> : (
              <ul data-testid="hours-history" className="space-y-1 text-sm">
                {lines.map((event) => <li key={event.id}>{historyLine(event)}</li>)}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
