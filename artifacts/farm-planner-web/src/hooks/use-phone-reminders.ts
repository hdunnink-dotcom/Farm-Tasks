import { useCallback, useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getGetRemindersQueryKey, getReminders, removeReminderDevice, saveReminderDevice } from '@workspace/api-client-react';
import type { MeResponse } from '@/hooks/use-me';
import { serverMessage } from '@/hooks/use-plan-actions';
import { phoneState, turnOff, turnOn, type PhoneState } from '@/lib/phone-push';

/** Signed up again once in a while the app is open, because a phone can change its address, or its person. */
let signedUpFor = '';

/** Reminders on this phone: whether they are on, and turning them on and off. */
export function usePhoneReminders(me: MeResponse) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<PhoneState | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const setup = useQuery({ queryKey: getGetRemindersQueryKey(), queryFn: () => getReminders(), enabled: !me.viewing, staleTime: 5 * 60_000 }).data;
  const publicKey = setup?.publicKey ?? '';

  useEffect(() => { void phoneState().then(setState, () => setState('none')); }, []);
  useEffect(() => {
    if (state !== 'on' || !publicKey || signedUpFor === me.clerkId) return;
    signedUpFor = me.clerkId;
    void turnOn(publicKey).then((device) => device && saveReminderDevice(device)).catch(() => { signedUpFor = ''; });
  }, [state, publicKey, me.clerkId]);

  const work = useCallback(async (action: () => Promise<string>, fallback: string) => {
    setBusy(true);
    setMessage('');
    try {
      setMessage(await action());
      void queryClient.invalidateQueries({ queryKey: getGetRemindersQueryKey() });
    } catch (cause) {
      setMessage(serverMessage(cause, fallback));
    } finally {
      setState(await phoneState().catch(() => 'none' as const));
      setBusy(false);
    }
  }, [queryClient]);

  return {
    /** Nothing to offer in the practice copy, or when looking as someone else. */
    available: Boolean(publicKey) && !me.viewing, state, busy, message, people: setup?.people ?? [],
    on: () => work(async () => {
      const device = await turnOn(publicKey);
      if (!device) return 'Your phone said no. You can allow notifications for this app in the settings of your phone.';
      signedUpFor = me.clerkId;
      const { sent } = await saveReminderDevice({ ...device, first: true });
      return sent ? 'On. You should see a first message on this phone now.' : 'On, but the first message could not be sent. Try off and on again.';
    }, 'Could not turn reminders on.'),
    off: () => work(async () => {
      const endpoint = await turnOff();
      if (endpoint) await removeReminderDevice({ endpoint });
      return 'Off on this phone.';
    }, 'Could not turn reminders off.'),
  };
}
