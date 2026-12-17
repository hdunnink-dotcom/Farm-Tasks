import { useMemo, useState } from 'react';
import type { FarmTask, Place } from '@workspace/api-client-react';
import { Printer } from 'lucide-react';
import { shiftDates, sprayRows } from '@/lib/spray-plan';

export type SprayRange = 'next4' | 'month0' | 'month1' | 'month2';

function monthStart(today: string, ahead: number): string {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7)) - 1 + ahead;
  return new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
}

/** The dates a choice covers: the next 4 weeks from today, or a whole month. */
export function rangeFor(range: SprayRange, today: string): { from: string; to: string } {
  if (range === 'next4') return { from: today, to: shiftDates([today], 27)[0] };
  const ahead = Number(range.slice(5));
  const from = monthStart(today, ahead);
  return { from, to: shiftDates([monthStart(today, ahead + 1)], -1)[0] };
}

const monthName = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('en-NZ', { month: 'long', year: 'numeric' });
const shortDay = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short' });

function heading(range: SprayRange, today: string): string {
  const { from, to } = rangeFor(range, today);
  return range === 'next4' ? `Sprays, next 4 weeks (${shortDay(from)} to ${shortDay(to)})` : `Sprays, ${monthName(from)}`;
}

/** The planned sprays as a list to read or print, like the Master's Month calendar. */
export function SprayListView({ tasks, places, today, onPrint }: { tasks: FarmTask[]; places: Place[]; today: string; onPrint: () => void }) {
  const [range, setRange] = useState<SprayRange>('next4');
  const [showDone, setShowDone] = useState(false);
  const rows = useMemo(() => {
    const { from, to } = rangeFor(range, today);
    return sprayRows(tasks, from, to, places).filter((row) => showDone || !row.done);
  }, [tasks, places, range, today, showDone]);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end gap-3 print:hidden">
        <label className="text-sm font-semibold">
          <span className="mb-1 block">Show</span>
          <select value={range} onChange={(event) => setRange(event.target.value as SprayRange)}
            className="min-h-11 rounded-lg border border-[hsl(var(--border))] bg-transparent px-2 text-base">
            <option value="next4">Next 4 weeks</option>
            {(['month0', 'month1', 'month2'] as const).map((value) => <option key={value} value={value}>{monthName(rangeFor(value, today).from)}</option>)}
          </select>
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={showDone} onChange={(event) => setShowDone(event.target.checked)} />
          Show done sprays
        </label>
        <button type="button" onClick={onPrint}
          className="ml-auto inline-flex min-h-11 items-center gap-2 rounded-lg bg-[hsl(var(--primary))] px-4 text-sm font-semibold text-[hsl(var(--primary-foreground))]">
          <Printer size={16} aria-hidden="true" />Print
        </button>
      </div>

      <section className="print-spray-list">
        <h2 className="mb-2 font-serif text-xl font-semibold">{heading(range, today)}</h2>
        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b-2 border-[hsl(var(--border))] text-xs uppercase tracking-wide text-[hsl(var(--muted-foreground))]">
                  <th className="p-2">Date</th>
                  <th className="p-2">Block</th>
                  <th className="p-2">Job</th>
                  <th className="p-2">Key rates (per 100 L)</th>
                  <th className="p-2">Volume</th>
                  <th className="p-2 text-center">Done</th>
                  <th className="p-2">Done by</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={`${row.taskId}-${row.date}`} data-testid={`spray-row-${row.taskId}-${row.date}`} className="border-b border-[hsl(var(--border))] align-top">
                    <td className="whitespace-nowrap p-2">{shortDay(row.date)}</td>
                    <td className="p-2">{row.blocks}</td>
                    <td className="p-2 font-semibold">{row.title}</td>
                    <td className="p-2">{row.rates}</td>
                    <td className="whitespace-nowrap p-2">{row.volume}</td>
                    <td className="p-2 text-center text-lg leading-none">{row.skipped ? <span className="text-sm">Skipped</span> : row.done ? '☑' : '☐'}</td>
                    <td className="p-2">{row.doneBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="text-sm text-[hsl(var(--muted-foreground))]">No sprays planned for these dates.</p>}
      </section>
    </div>
  );
}
