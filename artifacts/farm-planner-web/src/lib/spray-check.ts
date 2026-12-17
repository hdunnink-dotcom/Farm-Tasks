import { apiErrorStatus } from '@/hooks/use-me';
import { serverMessage } from '@/hooks/use-plan-actions';

/**
 * Sends a checked BioGro record. A 502 means the diary line went in but the
 * copper load line did not: the record is sent, so Harnold gets a warning, not an error.
 */
export async function sendToDiary(send: () => Promise<unknown>, notify: (message: string, isWarning: boolean) => void): Promise<void> {
  try {
    await send();
  } catch (cause) {
    const message = serverMessage(cause, 'Could not send the record.');
    if (apiErrorStatus(cause) !== 502) throw new Error(message);
    notify(message, true);
    return;
  }
  notify('Sent to the BioGro diary.', false);
}
