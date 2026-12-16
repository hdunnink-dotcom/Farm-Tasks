import type { FailedMutation, RefusedMove } from '@/lib/offline-fieldbook';
import { failedMutationReason } from '@/lib/failed-mutation';

/** Changes the server refused, for example a move made offline after the do-by passed. */
export function FailedChanges({ failed, onDiscard }: { failed: FailedMutation[]; onDiscard: (id: string) => void }) {
  if (!failed.length) return null;
  return (
    <div role="alert" className="flex flex-col gap-2 rounded-xl border border-[hsl(8_60%_80%)] bg-[hsl(8_70%_96%)] p-3 text-sm">
      {failed.map((mutation) => (
        <div key={mutation.id} className="flex flex-wrap items-center justify-between gap-2">
          <span><strong>{mutation.task?.task ?? 'A job'}</strong>: {failedMutationReason(mutation)}</span>
          <button type="button" onClick={() => onDiscard(mutation.id)} className="rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-3 py-1">Put it back</button>
        </div>
      ))}
    </div>
  );
}

/** Moves the server refused. The job is already back on its day; this says why. */
export function RefusedMoves({ moves, onDismiss }: { moves: RefusedMove[]; onDismiss: (id: string) => void }) {
  if (!moves.length) return null;
  return (
    <div role="alert" className="flex flex-col gap-2 rounded-xl border border-[hsl(42_60%_75%)] bg-[hsl(42_74%_94%)] p-3 text-sm">
      {moves.map((move) => (
        <div key={move.id} className="flex flex-wrap items-center justify-between gap-2">
          <span><strong>{move.taskTitle}</strong> went back to its day. {move.message}</span>
          <button type="button" onClick={() => onDismiss(move.id)} className="rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-3 py-1">OK</button>
        </div>
      ))}
    </div>
  );
}
