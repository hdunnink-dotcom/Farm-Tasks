import { DAY_HOURS } from '@workspace/planner-rules';
import { loadText } from '@/lib/plan-layout';

/** One chip per person: hours planned that day out of 8. */
export function LoadLine({ loads, people }: { loads: Record<string, { hours: number; unknown: number }>; people: Record<string, string> }) {
  const ids = Object.keys(loads).sort((a, b) => (people[a] ?? a).localeCompare(people[b] ?? b));
  if (!ids.length) return <div className="h-5 text-[11px] text-[hsl(var(--muted-foreground))]" data-testid="plan-load">Free</div>;
  return (
    <div className="flex flex-wrap gap-1" data-testid="plan-load">
      {ids.map((id) => {
        const load = loads[id];
        const over = load.hours > DAY_HOURS;
        const full = load.hours >= DAY_HOURS;
        return (
          <span
            key={id}
            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${over ? 'bg-[hsl(8_70%_92%)] text-[hsl(8_60%_35%)]' : full ? 'bg-[hsl(42_74%_88%)] text-[hsl(30_50%_30%)]' : 'bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]'}`}
            title={`${people[id] ?? id}: ${load.hours} of ${DAY_HOURS} h planned${load.unknown ? `, ${load.unknown} job(s) with no estimate` : ''}`}
          >
            {loadText(people[id] ?? 'Someone', load)}
          </span>
        );
      })}
    </div>
  );
}
