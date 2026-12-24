import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getGetMonthCompareQueryKey, getMonthCompare } from '@workspace/api-client-react';
import { serverMessage } from '@/hooks/use-plan-actions';
import { hoursText } from '@/lib/hours-week';
import { dayLabel } from '@/lib/month-check';

const outline = 'min-h-11 rounded-lg border border-[hsl(var(--border))] px-4 text-sm font-semibold disabled:opacity-50';
const muted = 'text-[hsl(var(--muted-foreground))]';
const warning = 'rounded-lg bg-[hsl(42_74%_88%)] p-3 text-sm';
const more = (app: number, sheet: number) => `${hoursText(Math.abs(app - sheet))} h ${app > sheet ? 'more in the app' : 'more in Jibble'}`;

/** The month in the app beside what Jibble put in the budget sheet, for the months both run. */
export function JibbleCompare({ month }: { month: string }) {
  const [open, setOpen] = useState(false);
  const compare = useQuery({ queryKey: getGetMonthCompareQueryKey(month), queryFn: () => getMonthCompare(month), enabled: open, retry: false });
  const { people = [], sheetRows = 0 } = compare.data ?? {};
  const apart = people.filter((person) => person.days.length);
  const cell = 'px-2 py-1 text-right';
  return (
    <div className="space-y-3" data-testid="jibble-compare">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={outline}>{open ? 'Hide the comparison' : 'Compare with Jibble'}</button>
      {open && (compare.isError
        ? <p role="alert" className={warning}>{serverMessage(compare.error, 'Could not read the budget sheet.')} <button type="button" onClick={() => void compare.refetch()} className="font-semibold underline">Try again</button></p>
        : !compare.data ? <p className={`text-sm ${muted}`}>Reading the budget sheet…</p>
          : !sheetRows ? <p className="text-sm">The budget sheet has no hours for this month yet. Jibble's hours arrive after the month ends.</p>
            : (
              <>
                <table className="w-full max-w-2xl text-sm">
                  <thead><tr className={`text-xs ${muted}`}><th className="px-2 py-1 text-left font-medium">Person</th><th className={`${cell} font-medium`}>App</th><th className={`${cell} font-medium`}>Jibble</th><th className={`${cell} font-medium`}>Difference</th></tr></thead>
                  <tbody>
                    {people.map(({ name, appHours, sheetHours }) => (
                      <tr key={name} data-testid={`compare-${name}`} className="border-t border-[hsl(var(--border))]">
                        <td className="px-2 py-1 font-semibold">{name}</td><td className={cell}>{hoursText(appHours)}</td><td className={cell}>{hoursText(sheetHours)}</td>
                        <td className={cell}>{Math.abs(appHours - sheetHours) < 0.01 ? 'Same' : more(appHours, sheetHours)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!apart.length ? <p className="text-sm">Every day matches to within a quarter of an hour.</p> : (
                  <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
                    {apart.map(({ name, days }) => (
                      <div key={name}>
                        <p className="text-sm font-semibold">{name}, {days.length} {days.length === 1 ? 'day' : 'days'} apart</p>
                        <ul className="space-y-1 text-sm">
                          {days.map((day) => (
                            <li key={day.date}>
                              <span className={muted}>{dayLabel(day.date)}</span> App {hoursText(day.appHours)} h, Jibble {hoursText(day.sheetHours)} h
                              {day.repeatedHours > 0 && <span className="font-semibold">, {hoursText(day.repeatedHours)} h is in the sheet twice</span>}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}
                <p className={`text-xs ${muted}`}>Yurts hours are left out.</p>
              </>
            ))}
    </div>
  );
}
