import { useEffect, useState } from 'react';

const DAYS: Array<[number, string]> = [
  [1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [0, 'Sun'],
];

export type WorkDaysChange = { workDays: number[]; oddJobs: boolean };

export function WorkDaysRow({ name, workDays, oddJobs, onChange, showOddJobs = true }: {
  name: string;
  workDays: number[];
  oddJobs: boolean;
  onChange: (next: WorkDaysChange) => Promise<void>;
  /** Harnold's own row has no odd jobs switch. */
  showOddJobs?: boolean;
}) {
  const [days, setDays] = useState<number[]>(workDays);
  const [odd, setOdd] = useState(oddJobs);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => setDays(workDays), [workDays.join(',')]);
  useEffect(() => setOdd(oddJobs), [oddJobs]);

  async function send(next: WorkDaysChange) {
    const before = { days, odd };
    setDays(next.workDays);
    setOdd(next.oddJobs);
    setMessage('');
    setSaving(true);
    try {
      await onChange(next);
    } catch (error) {
      setDays(before.days);
      setOdd(before.odd);
      setMessage(error instanceof Error && error.message ? error.message : 'Could not save the work days.');
    } finally {
      setSaving(false);
    }
  }

  function toggleDay(day: number) {
    const next = days.includes(day) ? days.filter((d) => d !== day) : [...days, day];
    if (next.length === 0) {
      setMessage('Pick at least one work day.');
      return;
    }
    void send({ workDays: [...next].sort((a, b) => a - b), oddJobs: odd });
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="text-muted-foreground">Work days</span>
      {DAYS.map(([day, label]) => (
        <label key={day} className="inline-flex items-center gap-1">
          <input
            type="checkbox"
            aria-label={`${name} ${label}`}
            checked={days.includes(day)}
            disabled={saving}
            onChange={() => toggleDay(day)}
          />
          {label}
        </label>
      ))}
      {showOddJobs && <label className="inline-flex items-center gap-1">
        <input
          type="checkbox"
          aria-label={`${name} odd jobs only`}
          checked={odd}
          disabled={saving}
          onChange={() => void send({ workDays: days, oddJobs: !odd })}
        />
        Odd jobs only
      </label>}
      {message && <p role="alert" className="w-full text-destructive">{message}</p>}
    </div>
  );
}
