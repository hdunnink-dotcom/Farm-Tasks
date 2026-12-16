import type { FarmTask, TaskPin } from '@workspace/api-client-react';
import { Pin, PinOff } from 'lucide-react';

/** "(step 3 of 5)" while steps are left, "(all 5 steps ticked)" when none are. */
function stepText(pin: TaskPin): string {
  if (!pin.stepsTotal) return '';
  if (pin.stepsDone >= pin.stepsTotal) return ` (all ${pin.stepsTotal} steps ticked)`;
  return ` (step ${pin.stepsDone + 1} of ${pin.stepsTotal})`;
}

/** The job I'm on, at the top of the plan, and for Harnold what everyone else is on. */
export function PinPanel({ pins, tasks, myId, isHarnold, onToggleStep, onUnpin, onOpen }: {
  pins: TaskPin[];
  tasks: FarmTask[];
  myId: string;
  isHarnold: boolean;
  onToggleStep: (task: FarmTask, stepId: string, done: boolean) => void;
  onUnpin: () => void;
  onOpen: (task: FarmTask) => void;
}) {
  const myPin = pins.find((pin) => pin.memberId === myId);
  const myTask = myPin ? tasks.find((task) => task.id === myPin.taskId) : undefined;
  const others = isHarnold ? pins.filter((pin) => pin.memberId !== myId) : [];
  if (!myTask && !others.length) return null;

  return (
    <section data-testid="pin-panel" aria-label="On it now" className="mb-4 space-y-2 rounded-2xl border border-[hsl(var(--primary)/.35)] bg-[hsl(var(--card))] p-3">
      {myTask && (
        <div>
          <div className="flex items-start justify-between gap-3">
            <button type="button" onClick={() => onOpen(myTask)} className="flex items-center gap-2 text-left font-semibold">
              <Pin size={16} aria-hidden="true" className="shrink-0 text-[hsl(var(--primary))]" />
              <span>On it: {myTask.task}</span>
            </button>
            <button type="button" onClick={onUnpin} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-[hsl(var(--border))] px-3 text-sm font-semibold">
              <PinOff size={15} aria-hidden="true" />Stop working on it
            </button>
          </div>
          {myTask.subtasks.length > 0 && (
            <ul className="mt-1">
              {myTask.subtasks.map((step) => (
                <li key={step.id}>
                  <label className="flex min-h-11 items-center gap-3 text-sm">
                    <input type="checkbox" checked={step.done} onChange={(event) => onToggleStep(myTask, step.id, event.target.checked)} className="size-5 accent-[hsl(var(--primary))]" />
                    <span className={step.done ? 'text-[hsl(var(--muted-foreground))] line-through' : ''}>{step.title}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {others.length > 0 && (
        <ul className="space-y-1 text-sm">
          {others.map((pin) => <li key={pin.memberId}>{pin.memberName} is on: {pin.taskTitle}{stepText(pin)}</li>)}
        </ul>
      )}
    </section>
  );
}
