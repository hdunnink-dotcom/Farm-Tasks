import { useContext, useState } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import type { FarmTask } from '@workspace/api-client-react';
import { useShopping } from '@/hooks/use-shopping';

function Box({ task, scope }: { task: FarmTask; scope: string }) {
  const { list, add } = useShopping(scope);
  const [name, setName] = useState('');
  const lines = list.items.filter((item) => item.taskId === task.id && item.status !== 'bought');
  if (task.done && !lines.length) return null;
  return (
    <div data-testid="job-shopping">
      <p className="detail-label">To buy</p>
      {lines.length > 0 && (
        <ul className="mt-2 space-y-1 text-sm">
          {lines.map((item) => <li key={item.id}><span className="font-semibold">{item.name}</span>{[item.amount, item.shop, item.status === 'ordered' && 'Ordered'].filter(Boolean).map((text) => `, ${text}`).join('')}</li>)}
        </ul>
      )}
      {!task.done && (
        <form className="mt-2 flex gap-2" onSubmit={(event) => { event.preventDefault(); if (name.trim()) { add({ name: name.trim(), taskId: task.id }, task.task); setName(''); } }}>
          <input aria-label="Something to buy for this job" placeholder="Something to buy, and how much" maxLength={120} value={name} onChange={(event) => setName(event.target.value)} className="field-input min-h-11 min-w-0 flex-1 text-sm" />
          <button type="submit" disabled={!name.trim()} className="min-h-11 rounded-xl border border-[hsl(var(--border))] px-3 text-sm font-semibold disabled:opacity-50">Add to shopping</button>
        </form>
      )}
    </div>
  );
}

/** What a job still needs from the shop, on its card. */
export function JobShopping({ task, scope }: { task: FarmTask; scope: string | null }) {
  const client = useContext(QueryClientContext);
  return client && scope ? <Box task={task} scope={scope} /> : null;
}
