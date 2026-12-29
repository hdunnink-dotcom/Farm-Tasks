import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getFarmSettings, getGetFarmSettingsQueryKey, updateFarmSettings } from '@workspace/api-client-react';
import type { MeResponse } from '@/hooks/use-me';
import { usePhoneReminders } from '@/hooks/use-phone-reminders';
import { serverMessage } from '@/hooks/use-plan-actions';

const button = 'min-h-11 rounded-xl px-4 text-sm font-semibold disabled:opacity-50';
const primary = `${button} bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]`;
const outline = `${button} border border-[hsl(var(--border))]`;
const INSTALL = 'On an iPhone, add the app to your home screen first: tap Share, then Add to Home Screen. Open it from there and turn reminders on.';
const HIDDEN_KEY = 'farm-reminders-not-now';
const TIMES = Array.from({ length: 11 }, (_, half) => `${String(5 + Math.floor(half / 2)).padStart(2, '0')}:${half % 2 ? '30' : '00'}`);

/** Asks once on Today, until it is on or put away. */
export function RemindersAsk({ me }: { me: MeResponse }) {
  const reminders = usePhoneReminders(me);
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(HIDDEN_KEY) === '1'; } catch { return false; } });
  const { state, message } = reminders;
  if (!reminders.available || hidden || (state !== 'off' && state !== 'install' && !message)) return null;
  const hide = () => { setHidden(true); try { localStorage.setItem(HIDDEN_KEY, '1'); } catch { /* It asks again next time. */ } };
  return (
    <section data-testid="reminders-ask" className="mb-3 max-w-md rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-3 text-sm md:hidden">
      <p>{message || (state === 'install' ? `Get your jobs on your phone each morning. ${INSTALL}` : 'Get your jobs on this phone each morning, and a nudge if your day is not finished.')}</p>
      <div className="mt-2 flex gap-2">
        {state === 'off' && <button type="button" disabled={reminders.busy} onClick={() => void reminders.on()} className={primary}>Turn on reminders</button>}
        <button type="button" onClick={hide} className={outline}>{state === 'on' ? 'Close' : 'Not now'}</button>
      </div>
    </section>
  );
}

function MorningTime() {
  const queryClient = useQueryClient();
  const settings = useQuery({ queryKey: getGetFarmSettingsQueryKey(), queryFn: () => getFarmSettings() }).data;
  const [message, setMessage] = useState('');
  if (!settings) return null;
  const change = async (morningReminderAt: string) => {
    try {
      queryClient.setQueryData(getGetFarmSettingsQueryKey(), await updateFarmSettings({ morningReminderAt }));
      setMessage('Saved.');
    } catch (cause) {
      setMessage(serverMessage(cause, 'Could not save the time.'));
    }
  };
  return (
    <div className="mt-4">
      <label className="text-sm font-semibold">Morning message for everyone
        <select value={settings.morningReminderAt} onChange={(event) => void change(event.target.value)} className="mt-1 block min-h-11 rounded-lg border border-[hsl(var(--border))] bg-transparent px-3 text-base">
          <option value="">Off</option>
          {TIMES.map((time) => <option key={time} value={time}>{time.replace(/^0/, '')} am</option>)}
        </select>
      </label>
      {message && <p role="status" className="mt-1 text-sm">{message}</p>}
    </div>
  );
}

/** Settings: reminders on this phone, and for a manager the time and who has them on. */
export function RemindersPanel({ me }: { me: MeResponse }) {
  const reminders = usePhoneReminders(me);
  if (!reminders.available) return null;
  const { state, people, message, busy } = reminders;
  const words = {
    on: 'On for this phone.', off: 'Off for this phone.', install: INSTALL,
    blocked: 'Notifications are blocked. Allow them for this app in the settings of your phone or browser, then open the app again.',
    none: "This browser can't get reminders. Use the app on your phone.",
  };
  return (
    <section data-testid="reminders-panel" className="mb-6 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-5 md:p-7">
      <h2 className="font-serif text-2xl">Reminders</h2>
      <p className="mt-1 text-sm text-[hsl(var(--muted-foreground))]">Your jobs in the morning, and a nudge at 6 pm if your day is not finished. Only on days that you work.</p>
      {state && <p className="mt-3 text-sm font-semibold">{words[state]}</p>}
      <div className="mt-2">
        {state === 'off' && <button type="button" disabled={busy} onClick={() => void reminders.on()} className={primary}>Turn on for this phone</button>}
        {state === 'on' && <button type="button" disabled={busy} onClick={() => void reminders.off()} className={outline}>Turn off for this phone</button>}
      </div>
      {message && <p role="status" className="mt-2 text-sm">{message}</p>}
      {me.isManager && <MorningTime />}
      {people.length > 0 && (
        <ul className="mt-4 space-y-1 text-sm">{people.map((person) => <li key={person.memberId}>{person.name}: {person.devices ? `on, ${person.devices} ${person.devices === 1 ? 'device' : 'devices'}` : 'not on yet'}</li>)}</ul>
      )}
    </section>
  );
}
