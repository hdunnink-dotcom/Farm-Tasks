import type { Ref } from 'react';
import type { DragView } from '@/hooks/use-plan-drag';

/** A slim one-line label that floats above the finger while dragging. */
export function DragLabel({ drag, labelRef }: { drag: DragView; labelRef: Ref<HTMLDivElement> }) {
  return (
    <>
      <div
        ref={labelRef}
        role="status"
        className="pointer-events-none fixed z-[80] max-w-[90vw] truncate rounded-lg border-2 border-[hsl(var(--primary))] bg-[hsl(var(--card))] px-3 py-1.5 text-sm shadow-lg"
        style={{ left: -9999, top: -9999 }}
      >
        <b>{drag.title}</b>
        {drag.sub && <span className="ml-2 text-[12px] text-[hsl(var(--muted-foreground))]">{drag.sub}</span>}
      </div>
      {drag.band && (
        <div className="pointer-events-none fixed left-0 right-0 top-0 z-[79] bg-[hsl(210_70%_45%)] p-3 text-center font-extrabold text-white">{drag.band}</div>
      )}
    </>
  );
}
