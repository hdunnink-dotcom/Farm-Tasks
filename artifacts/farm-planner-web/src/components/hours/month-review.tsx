import { useState } from 'react';
import { writeMonthReview, type MonthReview } from '@workspace/api-client-react';
import { serverMessage } from '@/hooks/use-plan-actions';

const outline = 'min-h-11 rounded-lg border border-[hsl(var(--border))] px-4 text-sm font-semibold disabled:opacity-50';

/** The review as plain text, to paste in an email. */
export function reviewText({ summary, lines, money, suggestions }: MonthReview, withMoney: boolean): string {
  return [
    summary.join('\n\n'), lines.join('\n'), withMoney ? money.join('\n') : '', suggestions.length ? `For next time:\n${suggestions.join('\n')}` : '',
  ].filter(Boolean).join('\n\n');
}

function List({ title, lines }: { title: string; lines: string[] }) {
  if (!lines.length) return null;
  return (
    <div>
      <h4 className="text-sm font-semibold">{title}</h4>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{lines.map((line) => <li key={line}>{line}</li>)}</ul>
    </div>
  );
}

/** Where the month's time and money went, written up when asked. */
export function MonthReviewPart({ month }: { month: string }) {
  const [review, setReview] = useState<MonthReview | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [copied, setCopied] = useState('');

  const write = async () => {
    setBusy(true);
    setProblem('');
    setCopied('');
    try {
      setReview(await writeMonthReview(month));
    } catch (error) {
      setProblem(serverMessage(error, 'Could not write the month up. Try again.'));
    } finally {
      setBusy(false);
    }
  };
  const copy = async (withMoney: boolean) => {
    if (!review) return;
    try {
      await navigator.clipboard.writeText(reviewText(review, withMoney));
      setCopied(withMoney ? 'Copied with the money.' : 'Copied.');
    } catch {
      setCopied('Could not copy. Select the text instead.');
    }
  };

  return (
    <div className="space-y-3" data-testid="month-review">
      <h3 className="text-sm font-semibold">The month in words</h3>
      {problem && <p role="alert" className="rounded-lg bg-[hsl(42_74%_88%)] p-3 text-sm">{problem}</p>}
      {review && (
        <div className="max-w-3xl space-y-3">
          {review.problem && <p role="status" className="rounded-lg bg-[hsl(42_74%_88%)] p-3 text-sm">{review.problem}</p>}
          {review.summary.map((paragraph) => <p key={paragraph} className="text-sm leading-6">{paragraph}</p>)}
          <List title="Hours" lines={review.lines} />
          <List title="Money" lines={review.money} />
          <List title="For next time" lines={review.suggestions} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy} onClick={() => void write()} className={outline}>{busy ? 'Writing it up…' : review ? 'Write it again' : 'Write the month up'}</button>
        {review && <button type="button" onClick={() => void copy(false)} className={outline}>Copy without money</button>}
        {review && review.money.length > 0 && <button type="button" onClick={() => void copy(true)} className={outline}>Copy with money</button>}
        {copied && <span role="status" className="text-sm text-[hsl(var(--muted-foreground))]">{copied}</span>}
      </div>
    </div>
  );
}
