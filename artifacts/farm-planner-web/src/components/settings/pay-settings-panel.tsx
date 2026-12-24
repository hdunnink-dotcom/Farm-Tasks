import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getGetPaySettingsQueryKey, getPaySettings, updatePaySettings } from '@workspace/api-client-react';
import { NOT_IN_BUDGET } from '@workspace/planner-rules';
import { serverMessage } from '@/hooks/use-plan-actions';

const field = 'field-input text-sm';

/** Harnold only: where approved hours go, and the codes in the Smartly file. */
export function PaySettingsPanel({ people, categories }: { people: Array<{ clerkId: string; displayName: string }>; categories: string[] }) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: getGetPaySettingsQueryKey(), queryFn: () => getPaySettings() });
  const [sheet, setSheet] = useState('');
  const [writes, setWrites] = useState(false);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [departments, setDepartments] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!query.data) return;
    setSheet(query.data.budgetSheetId);
    setWrites(query.data.writesToSheet);
    setCodes(query.data.employeeCodes);
    setDepartments(query.data.departments);
  }, [query.data]);

  const save = async () => {
    setSaving(true);
    setMessage('');
    try {
      const saved = await updatePaySettings({ budgetSheet: sheet, writesToSheet: writes, employeeCodes: codes, departments });
      queryClient.setQueryData(getGetPaySettingsQueryKey(), saved);
      void queryClient.invalidateQueries({ predicate: ({ queryKey }) => String(queryKey[0]).startsWith('/api/hours/months') });
      setMessage('Saved.');
    } catch (cause) {
      setMessage(serverMessage(cause, 'Could not save the pay settings.'));
    } finally {
      setSaving(false);
    }
  };

  const rows: Array<[string, string]> = [...categories.filter((name) => !NOT_IN_BUDGET.includes(name)).map((name): [string, string] => [name, name]), ['', 'Any other category']];
  const text = 'text-sm text-[hsl(var(--muted-foreground))]';
  return (
    <section className="mb-6 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-5 md:p-7" data-testid="panel-pay-settings">
      <p className="font-mono text-[10px] uppercase tracking-[.15em] text-[hsl(var(--primary))]">Only you see this</p>
      <h2 className="mt-2 font-serif text-3xl text-[hsl(var(--foreground))]">Hours and pay</h2>
      <p className={`mt-2 ${text}`}>Rates and email addresses stay in the Assumptions tab of the budget sheet. The app reads them when needed and never keeps them.</p>
      {query.isError ? <p role="alert" className="mt-4 text-sm">{serverMessage(query.error, 'Could not load the pay settings.')}</p> : !query.data ? <p className={`mt-4 ${text}`}>Loading…</p> : (
        <div className="mt-5 space-y-5">
          <label className="block text-xs font-semibold">Link to the budget sheet
            <input value={sheet} onChange={(event) => setSheet(event.target.value)} placeholder="Paste the link" className={`${field} mt-1`} />
          </label>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" checked={writes} onChange={(event) => setWrites(event.target.checked)} className="mt-1" />
            <span><span className="font-semibold">The app fills the budget sheet and sends the emails</span><br /><span className={text}>Leave this off while Jibble still runs. Turn it on once the Jibble import in the sheet is off, or the hours are replaced twice.</span></span>
          </label>
          <div>
            <p className="text-xs font-semibold">Smartly employee codes</p>
            <p className={`mt-1 ${text}`}>Only for people on the payroll. Leave contractors empty.</p>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              {people.map((person) => (
                <label key={person.clerkId} className="text-sm">{person.displayName}
                  <input aria-label={`Smartly code for ${person.displayName}`} value={codes[person.clerkId] ?? ''} onChange={(event) => setCodes({ ...codes, [person.clerkId]: event.target.value })} className={field} />
                </label>
              ))}
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold">Smartly departments</p>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              {rows.map(([key, label]) => (
                <label key={label} className="text-sm">{label}
                  <input aria-label={`Smartly department for ${label}`} value={departments[key] ?? ''} onChange={(event) => setDepartments({ ...departments, [key]: event.target.value })} className={field} />
                </label>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" disabled={saving} onClick={() => void save()} className="min-h-11 rounded-xl bg-[hsl(var(--primary))] px-4 text-sm font-semibold text-[hsl(var(--primary-foreground))] disabled:opacity-50">{saving ? 'Saving…' : 'Save'}</button>
            {message && <p role="status" className="text-sm">{message}</p>}
          </div>
        </div>
      )}
    </section>
  );
}
