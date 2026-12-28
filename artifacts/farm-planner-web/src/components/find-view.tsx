import { useMemo, useState, type ReactNode } from 'react';
import type { FarmTask, Place } from '@workspace/api-client-react';
import { Printer, Search } from 'lucide-react';
import { FIND_KINDS, NOBODY, findJobs, type FindFilter, type FoundJob } from '@/lib/find-jobs';

const SHOWN = 50;
const day = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', year: '2-digit' });
const month = (value: string) => /^\d{4}-\d{2}$/.test(value) ? new Date(`${value}-01T12:00:00`).toLocaleDateString('en-NZ', { month: 'long' }) : '';
const hoursText = (hours: number) => `${Number(hours.toFixed(2))} h`;
export const FIELD = 'min-h-11 w-full rounded-lg border border-[hsl(var(--border))] bg-transparent px-2 text-base';

function Rows({ title, rows, all, showHours, onOpen }: { title: string; rows: FoundJob[]; all: boolean; showHours: boolean; onOpen: (job: FarmTask) => void }) {
  if (!rows.length) return null;
  const hasMix = rows.some((row) => row.job.mix?.length);
  const cell = 'block md:table-cell md:p-2 print:table-cell';
  return (
    <section className="mt-6" aria-label={title}>
      <h2 className="mb-1 font-serif text-xl font-semibold">{title}</h2>
      <table className="block w-full border-collapse text-left text-sm md:table print:table">
        <thead className="hidden md:table-header-group print:table-header-group">
          <tr className="border-b-2 border-[hsl(var(--border))] text-xs uppercase tracking-wide text-[hsl(var(--muted-foreground))]">
            <th className="w-40 p-2">Day</th><th className="p-2">Job</th><th className="p-2">Place</th><th className="p-2">Who</th>
            {hasMix && <th className="p-2">Mix (per 100 L)</th>}{showHours && <th className="p-2">Hours</th>}
          </tr>
        </thead>
        <tbody className="block md:table-row-group print:table-row-group">
          {rows.map(({ job, date, late, moreDays, hours, places, people }, index) => (
            <tr key={job.id} data-testid={`found-${job.id}`} onClick={() => onOpen(job)}
              className={`cursor-pointer border-b border-[hsl(var(--border))] py-3 align-top hover:bg-[hsl(var(--muted)/.5)] print:table-row ${!all && index >= SHOWN ? 'hidden' : 'block md:table-row'}`}>
              <td className={`${cell} text-[hsl(var(--muted-foreground))]`}>
                {date ? day(date) : month(job.month) ? `${month(job.month)}, no day yet` : 'No day yet'}
                {moreDays > 0 && ` +${moreDays} more`}
                {late && <span className="ml-1 font-semibold text-[hsl(20_75%_34%)]">Day passed</span>}
                {job.skippedReason && <span className="ml-1 font-semibold">Skipped</span>}
              </td>
              <td className={cell}>
                <button type="button" className="text-left text-base font-semibold md:text-sm">{job.task}</button>
                {job.reviewStatus === 'pending' && <span className="ml-1 text-xs">(waiting for approval)</span>}
              </td>
              <td className={cell}>{places}</td>
              <td className={cell}>{people.join(', ') || (job.done ? '' : 'Nobody yet')}</td>
              {hasMix && <td className={cell}>{(job.mix ?? []).map((item) => `${item.name} ${item.amount} ${item.unit}`).join('; ')}</td>}
              {showHours && <td className={cell}>{hours > 0 && hoursText(hours)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** Search through the farm's jobs: what is coming up, what is done, and when it was last done. */
export function FindView({ jobs, places, today, showHours, filter, onFilter, onOpen, onPrint, note, moreFilters, moreFiltersOn = 0, children }: {
  jobs: FarmTask[]; places: Place[]; today: string; showHours: boolean;
  filter: FindFilter; onFilter: (change: Partial<FindFilter>) => void;
  onOpen: (job: FarmTask) => void; onPrint: () => void;
  /** Says why the list may be short, such as no signal. */
  note?: string;
  /** Filters the page adds, and how many of them are on. */
  moreFilters?: ReactNode;
  moreFiltersOn?: number;
  /** What shows until something is searched for. */
  children?: ReactNode;
}) {
  const [all, setAll] = useState(false);
  const found = useMemo(() => findJobs(jobs, places, filter, today), [jobs, places, filter, today]);
  const { planned, done, skipped, hours, lastDone } = found.summary;
  const own = [filter.place, filter.person, filter.from, filter.to].filter(Boolean).length;
  const narrowed = own > 0;
  const on = own + moreFiltersOn;
  const nothing = found.asked && !found.coming.length && !found.done.length;
  const title = [filter.kind, found.corrected || filter.text.trim(), filter.place, filter.person].filter(Boolean).join(', ');
  const counts = [
    `${planned} planned`, `${done} done`, ...(skipped ? [`${skipped} skipped`] : []), ...(lastDone ? [`last done ${day(lastDone)}`] : []), ...(showHours && hours ? [`${hoursText(hours)} so far`] : []),
  ].join(', ');
  const select = (label: string, key: 'place' | 'person', values: string[], any: string) => (
    <label className="text-sm font-semibold"><span className="mb-1 block">{label}</span>
      <select value={filter[key]} onChange={(event) => onFilter({ [key]: event.target.value })} className={FIELD}>
        <option value="">{any}</option>
        {(filter[key] && !values.includes(filter[key]) ? [filter[key], ...values] : values).map((value) => <option key={value}>{value}</option>)}
      </select>
    </label>
  );
  const date = (label: string, key: 'from' | 'to') => (
    <label className="text-sm font-semibold"><span className="mb-1 block">{label}</span>
      <input type="date" value={filter[key]} onChange={(event) => onFilter({ [key]: event.target.value })} className={FIELD} />
    </label>
  );
  return (
    <div>
      <div className="print:hidden">
        <label className="relative block max-w-3xl">
          <span className="sr-only">Find jobs</span>
          <Search size={19} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[hsl(var(--muted-foreground))]" />
          <input type="search" value={filter.text} onChange={(event) => { setAll(false); onFilter({ text: event.target.value }); }} autoComplete="off" enterKeyHint="search"
            placeholder="A job, block, product or name" className="min-h-12 w-full rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] pl-10 pr-3 text-base" />
        </label>
        <div className="mt-3 flex flex-wrap gap-2">
          {FIND_KINDS.map((kind) => (
            <button key={kind} type="button" aria-pressed={filter.kind === kind} onClick={() => { setAll(false); onFilter({ kind: filter.kind === kind ? '' : kind }); }}
              className={`min-h-11 rounded-full border px-4 text-sm font-semibold ${filter.kind === kind ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]' : 'border-[hsl(var(--border))] bg-[hsl(var(--card))]'}`}>
              {kind}
            </button>
          ))}
        </div>
        <details className="mt-3 max-w-3xl" open={on > 0 || undefined}>
          <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold">{on ? `Filters (${on})` : 'Filters'}</summary>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {select('Place', 'place', found.places, 'Any place')}
            {select('Person', 'person', [NOBODY, ...found.people], 'Anyone')}
            {date('From', 'from')}
            {date('To', 'to')}
            {moreFilters}
          </div>
          {narrowed && <button type="button" onClick={() => onFilter({ place: '', person: '', from: '', to: '' })} className="mt-2 min-h-11 text-sm font-semibold underline">Clear place, person and dates</button>}
        </details>
        {note && <p role="status" className="mt-3 text-sm">{note}</p>}
      </div>

      {!found.asked && children}
      {found.asked && (
        <div className="print-spray-list mt-6">
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-base" data-testid="find-summary" aria-live="polite">{title && <strong>{title}: </strong>}{nothing ? 'nothing found.' : counts}</p>
            {!nothing && (
              <button type="button" onClick={onPrint} className="ml-auto inline-flex min-h-11 items-center gap-2 rounded-lg border border-[hsl(var(--border))] px-4 text-sm font-semibold print:hidden">
                <Printer size={16} aria-hidden="true" />Print
              </button>
            )}
          </div>
          {found.corrected && <p className="text-sm print:hidden">Showing jobs for &ldquo;{found.corrected}&rdquo;.</p>}
          <Rows title="Coming up" rows={found.coming} all={all} showHours={showHours} onOpen={onOpen} />
          <Rows title="Done" rows={found.done} all={all} showHours={showHours} onOpen={onOpen} />
          <Rows title="Also mentioned in" rows={found.mentions} all={all} showHours={showHours} onOpen={onOpen} />
          {!all && [found.coming, found.done, found.mentions].some((rows) => rows.length > SHOWN) && (
            <button type="button" onClick={() => setAll(true)} className="mt-4 min-h-11 rounded-lg border border-[hsl(var(--border))] px-4 text-sm font-semibold print:hidden">Show all</button>
          )}
        </div>
      )}
    </div>
  );
}
