/** The labelled gap that opens between jobs where a dragged job will land. */
export function DropGap({ pos }: { pos: number }) {
  return (
    <div className="grid h-11 place-items-center rounded-xl border-2 border-dashed border-[hsl(210_70%_45%)] bg-[hsl(210_80%_95%)] text-[13px] font-extrabold text-[hsl(210_70%_35%)]" data-testid="drop-gap">
      Drop here, no. {pos}
    </div>
  );
}
