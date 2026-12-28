import { useEffect, useRef, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

export const button = 'min-h-11 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-3 text-sm font-semibold disabled:opacity-50';
export const mainButton = 'min-h-11 rounded-lg bg-[hsl(var(--primary))] px-4 text-sm font-semibold text-[hsl(var(--primary-foreground))] disabled:opacity-50';
export const chip = (on: boolean) => `min-h-11 rounded-lg border px-3 text-sm font-semibold ${on ? 'border-transparent bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]' : 'border-[hsl(var(--border))] bg-[hsl(var(--card))]'}`;
export const muted = 'text-xs text-[hsl(var(--muted-foreground))]';
export const label = 'block text-xs font-semibold text-[hsl(var(--muted-foreground))]';
export const input = 'field-input mt-1 min-h-11 text-base';

export const Dot = ({ color }: { color: string }) => <span aria-hidden="true" className="size-3.5 shrink-0 rounded-full" style={{ background: color }} />;

/** The map with its list: beside it on a PC, under it on a phone. Both fit the window, so the map never scrolls away. */
export function FieldLayout({ height, map, children }: { height: number; map: ReactNode; children: ReactNode }) {
  const phoneMap = Math.max(200, Math.round(height * 0.46));
  return (
    <div className="flex flex-col lg:flex-row-reverse" style={{ height }} data-testid="field-layout">
      <div className="min-w-0 shrink-0 lg:h-full lg:flex-1 max-lg:h-[var(--phone-map)]" style={{ ['--phone-map' as string]: `${phoneMap}px` }}>{map}</div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-4 lg:w-[26rem] lg:flex-none 2xl:w-[32rem]">{children}</div>
    </div>
  );
}

/** One line of the list. Open, it shows its details and scrolls into view. */
export function FieldRow({ testId, open, onToggle, color, title, state, side, children }: {
  testId: string; open: boolean; onToggle: () => void; color: string; title: string; state: string; side?: string; children: ReactNode;
}) {
  const box = useRef<HTMLLIElement>(null);
  useEffect(() => { if (open) box.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' }); }, [open]);
  return (
    <li ref={box} data-testid={testId} className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))]">
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left">
        <Dot color={color} />
        <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{title}</span><span className={muted}>{state}</span></span>
        {side && <span className={`${muted} shrink-0 text-right`}>{side}</span>}
        <ChevronDown size={16} aria-hidden="true" className={`shrink-0 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="border-t border-[hsl(var(--border))] p-3">{children}</div>}
    </li>
  );
}

/** What was done before, newest first, each with a way to take a mistake off. */
export function History({ lines }: { lines: Array<{ id: string; what: string; by: string; note: string; waiting: boolean; onRemove?: () => void }> }) {
  if (!lines.length) return null;
  return (
    <ul className="mt-3 divide-y divide-[hsl(var(--border))] border-t border-[hsl(var(--border))]">
      {lines.map(({ id, what, by, note, waiting, onRemove }) => (
        <li key={id} className="flex items-center gap-2 py-1 text-sm">
          <span className="min-w-0 flex-1">{what}{note && <span className="block">{note}</span>}<span className={`block ${muted}`}>{[by, waiting && 'Not sent yet'].filter(Boolean).join(', ')}</span></span>
          {onRemove && <button type="button" onClick={onRemove} className="min-h-11 px-2 text-xs font-semibold underline">Take off</button>}
        </li>
      ))}
    </ul>
  );
}

/** The plantings on the map, or all of them in a table. */
export function MapOrTable({ table, onView }: { table: boolean; onView: (view: 'planting' | 'table') => void }) {
  return (
    <div role="group" aria-label="Map or table" className="mb-2 flex gap-1.5">
      {([['planting', 'Map'], ['table', 'Table']] as const).map(([key, name]) => <button key={key} type="button" aria-pressed={table === (key === 'table')} onClick={() => onView(key)} className={chip(table === (key === 'table'))}>{name}</button>)}
    </div>
  );
}
