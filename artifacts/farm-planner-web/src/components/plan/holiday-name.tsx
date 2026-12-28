import { publicHoliday } from '@workspace/planner-rules';

/** The public holiday on this day, if there is one. */
export function HolidayName({ date, className = '' }: { date: string; className?: string }) {
  const name = publicHoliday(date);
  return name ? <p data-testid="public-holiday" className={`w-fit rounded bg-[hsl(42_74%_88%)] px-2 py-0.5 text-xs font-semibold text-[hsl(var(--foreground))] ${className}`}>{name}</p> : null;
}
