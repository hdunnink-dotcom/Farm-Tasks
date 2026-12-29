import { BREAK_CHOICES, breakFor, clockSpan, type ClockTimes } from '@workspace/planner-rules';

const field = 'mt-1 min-h-12 w-full rounded-lg border border-[hsl(var(--border))] bg-transparent px-3 text-base';

/** Start, finish and unpaid break. The break follows the length of the day until it is picked. */
export function TimesFields({ day, onChange }: { day: ClockTimes; onChange: (day: ClockTimes) => void }) {
  const times = (change: Partial<ClockTimes>) => {
    const next = { ...day, ...change };
    const usual = (value: ClockTimes) => breakFor(clockSpan(value.start, value.finish) ?? 0);
    onChange(day.breakMinutes === usual(day) ? { ...next, breakMinutes: usual(next) } : next);
  };
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm font-semibold">Start<input type="time" value={day.start} onChange={(event) => times({ start: event.target.value })} className={field} /></label>
        <label className="text-sm font-semibold">Finish<input type="time" value={day.finish ?? ''} onChange={(event) => times({ finish: event.target.value })} className={field} /></label>
      </div>
      <fieldset className="mt-3">
        <legend className="text-sm font-semibold">Break, not paid</legend>
        <div className="mt-1 flex gap-1.5">
          {BREAK_CHOICES.map((minutes) => (
            <button key={minutes} type="button" aria-pressed={day.breakMinutes === minutes} onClick={() => onChange({ ...day, breakMinutes: minutes })}
              className={`min-h-11 flex-1 rounded-lg border text-sm font-semibold ${day.breakMinutes === minutes ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]' : 'border-[hsl(var(--border))]'}`}>
              {minutes ? `${minutes} min` : 'None'}
            </button>
          ))}
        </div>
      </fieldset>
    </>
  );
}
