import { ChevronDown } from 'lucide-react';
import { useTickLists } from '@/hooks/use-tick-lists';

const when = (at: string | null) => at ? new Date(at).toLocaleDateString('en-NZ', { timeZone: 'Pacific/Auckland', weekday: 'short', day: 'numeric', month: 'short' }) : '';

/** The weekly and monthly lists on Today. A tick counts for the whole crew. */
export function TickLists({ scope, myName, today }: { scope: string; myName: string; today: string }) {
  const { lists, tick, isWaiting } = useTickLists(scope, myName, today);
  if (!lists.length) return null;
  return (
    <section aria-label="Lists to tick off" data-testid="tick-lists" className="mb-6 max-w-2xl space-y-2">
      {lists.map((list) => {
        const done = list.lines.filter((line) => line.tickedBy).length;
        const all = done === list.lines.length;
        const last = list.every === 'week' ? 'last week' : 'last month';
        return (
          <details key={list.id} data-testid={`tick-list-${list.id}`} className="group rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))]">
            <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{list.name}</span>
                <span className="block text-sm text-[hsl(var(--muted-foreground))]">
                  {list.every === 'week' ? 'This week' : 'This month'}, {all ? 'all done' : `${done} of ${list.lines.length} done`}
                </span>
                {list.missed.length > 0 && <span className="block text-sm font-semibold text-[hsl(20_75%_34%)]">{list.missed.length} left open {last}</span>}
              </span>
              <ChevronDown size={20} aria-hidden="true" className="shrink-0 transition-transform group-open:rotate-180" />
            </summary>
            <ul className="border-t border-[hsl(var(--border))] px-4 py-2">
              {list.lines.map((line) => (
                <li key={line.id}>
                  <label className="flex min-h-12 cursor-pointer items-center gap-3 py-1">
                    <input type="checkbox" checked={Boolean(line.tickedBy)} onChange={(event) => tick(list, line, event.target.checked)} className="size-6 shrink-0 accent-[hsl(var(--primary))]" />
                    <span className="min-w-0">
                      <span className="block">{line.text}</span>
                      {line.tickedBy && <span className="block text-xs text-[hsl(var(--muted-foreground))]">{line.tickedBy}, {when(line.tickedAt)}{isWaiting(list.id, line.id) ? ', waiting for signal' : ''}</span>}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            {list.missed.length > 0 && <p className="border-t border-[hsl(var(--border))] px-4 py-3 text-sm">Left open {last}: {list.missed.join(', ')}.</p>}
          </details>
        );
      })}
    </section>
  );
}
