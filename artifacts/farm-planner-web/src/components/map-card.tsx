import { X } from 'lucide-react';
import { Link } from 'wouter';
import type { CardInfo } from '@/lib/shown-layers';

/** What was tapped on the map, with its details. It sits inside the map, so it also shows in full screen. */
export function MapCard({ cards, at, onPick, onClose, onOpen, onMove, workLinks }: {
  /** Everything on the tapped spot. */
  cards: CardInfo[];
  at: number;
  onPick: (at: number) => void;
  onClose: () => void;
  /** For a job's pin: opens the job. */
  onOpen?: () => void;
  /** For a pin that may be moved: starts moving it. */
  onMove?: () => void;
  /** Links a place to all the work there. */
  workLinks?: boolean;
}) {
  const card = cards[at];
  if (!card) return null;
  const action = 'inline-flex min-h-11 shrink-0 items-center text-sm font-semibold text-[hsl(var(--primary))] underline';
  return (
    <section aria-label={card.number ? `Task ${card.number}: ${card.title}` : card.title} data-testid="map-card" className="absolute bottom-9 left-2 right-2 flex max-h-[60%] flex-col rounded-lg bg-[hsl(var(--card))] p-3 shadow-lg sm:left-auto sm:right-14 sm:max-h-[75%] sm:w-96">
      <div className="flex items-start justify-between gap-2">
        {card.number !== undefined && <span data-testid="map-card-number" className="grid size-7 shrink-0 place-items-center rounded-full bg-[#2f6b4f] text-[13px] font-bold text-white">{card.number}</span>}
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold leading-tight">{card.title}</h3>
          {card.kind && <p className="text-xs text-[hsl(var(--muted-foreground))]">{card.kind}</p>}
        </div>
        <button type="button" aria-label="Close" onClick={onClose} className="-mr-2 -mt-2 grid size-11 shrink-0 place-items-center rounded-lg hover:bg-[hsl(var(--muted))]"><X size={18} /></button>
      </div>
      {cards.length > 1 && (
        <div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label="Also on this spot">
          {cards.map((item, index) => (
            <button
              key={index} type="button" aria-pressed={index === at} aria-label={[item.short ?? item.title, item.kind].filter(Boolean).join(', ')} onClick={() => onPick(index)}
              className={`min-h-9 max-w-full truncate rounded-lg border px-2.5 text-xs font-semibold ${index === at ? 'border-transparent bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]' : 'border-[hsl(var(--border))]'}`}
            >{item.short ?? item.title}</button>
          ))}
        </div>
      )}
      {card.rows.length > 0 && (
        <dl data-testid="map-card-details" tabIndex={0} aria-label="Details" className="mt-2 grid min-h-0 overflow-y-auto overscroll-contain grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
          {card.rows.map(([label, value]) => (
            <div key={label} className="contents"><dt className="text-[hsl(var(--muted-foreground))]">{label}</dt><dd className="min-w-0 whitespace-pre-line break-words font-medium">{value}</dd></div>
          ))}
        </dl>
      )}
      {(onOpen || onMove) && (
        <div className="flex flex-wrap gap-x-5">
          {onOpen && <button type="button" onClick={onOpen} className={action}>Open job</button>}
          {onMove && <button type="button" onClick={onMove} className={action}>Move this pin</button>}
        </div>
      )}
      {workLinks && card.place && <Link href={`/jobs?place=${encodeURIComponent(card.place)}`} className={action}>All work here</Link>}
    </section>
  );
}
