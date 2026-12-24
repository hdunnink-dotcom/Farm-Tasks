import { useEffect, useState } from 'react';
import type { MonthPay, MonthSent, SendMonthInput } from '@workspace/api-client-react';
import { aucklandDate } from '@workspace/planner-rules';
import { dayLabel } from '@/lib/month-check';

type Item = { key: string; label: string; to: string; sentAt?: string; disabled: boolean };

/** What can be emailed, who gets it, and what already went. */
export function MonthSend({ pay, sent, onSend }: {
  pay: MonthPay;
  sent: MonthSent[];
  onSend: (input: SendMonthInput) => Promise<{ sent: string[]; problems: string[] }>;
}) {
  const last = (kind: MonthSent['kind'], name?: string) => sent.filter((item) => item.kind === kind && (!name || item.name === name)).at(-1)?.at;
  const list = (people: Array<{ name: string; email: string }>) => people.map((person) => `${person.name} (${person.email})`).join(', ');
  const items: Item[] = [
    ...pay.people.map((person) => ({ key: person.memberId, label: `${person.name}'s timesheet`, to: person.email || 'No email address', sentAt: last('timesheet', person.name), disabled: !person.email })),
    { key: ':summary', label: 'Payroll summary with invoices', to: list(pay.summaryTo) || 'Nobody yet', sentAt: last('summary'), disabled: !pay.summaryTo.length },
    ...(pay.smartly.length ? [{ key: ':smartly', label: 'Smartly file', to: list(pay.smartlyTo) || 'Nobody yet', sentAt: last('smartly'), disabled: !pay.smartlyTo.length }] : []),
  ];
  const fresh = () => new Set(items.filter((item) => !item.disabled && !item.sentAt).map((item) => item.key));
  const [chosen, setChosen] = useState<Set<string>>(fresh);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ sent: string[]; problems: string[] } | null>(null);
  const [problem, setProblem] = useState('');

  // What just went is unticked, so a second tap can't send it twice.
  useEffect(() => setChosen(fresh()), [sent.length, pay]);

  const toggle = (key: string) => setChosen((current) => {
    const next = new Set(current);
    if (!next.delete(key)) next.add(key);
    return next;
  });

  const send = () => {
    setSending(true);
    setProblem('');
    setResult(null);
    onSend({ timesheets: pay.people.map((person) => person.memberId).filter((id) => chosen.has(id)), summary: chosen.has(':summary'), smartly: chosen.has(':smartly'), sentBefore: sent.length })
      .then(setResult, (cause: unknown) => setProblem(cause instanceof Error ? cause.message : 'Could not send.'))
      .finally(() => setSending(false));
  };

  return (
    <div data-testid="month-send" className="space-y-3">
      {!pay.canSend && (
        <p className="rounded-lg bg-[hsl(42_74%_88%)] p-3 text-sm">The app may not send email yet. <a href="/api/google/connect" className="font-semibold underline">Reconnect Google</a> once.</p>
      )}
      <ul className="space-y-1">
        {items.map((item) => (
          <li key={item.key}>
            <label className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-0 text-sm">
              <input type="checkbox" checked={chosen.has(item.key)} disabled={item.disabled || sending} onChange={() => toggle(item.key)} />
              <span className="font-semibold">{item.label}</span>
              <span className="text-[hsl(var(--muted-foreground))]">{item.to}</span>
              {item.sentAt && <span className="text-[hsl(var(--primary))]">Sent {dayLabel(aucklandDate(new Date(item.sentAt)))}</span>}
            </label>
          </li>
        ))}
      </ul>
      {problem && <p role="alert" className="rounded-lg bg-[hsl(42_74%_88%)] p-3 text-sm">{problem}</p>}
      {result && (
        <div role="status" className="space-y-1 text-sm">
          {result.sent.length > 0 && <p>Sent: {result.sent.join(', ')}.</p>}
          {result.problems.map((text) => <p key={text} className="rounded-lg bg-[hsl(42_74%_88%)] p-2">{text}</p>)}
        </div>
      )}
      <button type="button" disabled={!chosen.size || sending || !pay.canSend} onClick={send} className="min-h-11 rounded-lg bg-[hsl(var(--primary))] px-4 text-sm font-semibold text-[hsl(var(--primary-foreground))] disabled:opacity-50">
        {sending ? 'Sending…' : `Send ${chosen.size} ${chosen.size === 1 ? 'email' : 'emails'}`}
      </button>
    </div>
  );
}
