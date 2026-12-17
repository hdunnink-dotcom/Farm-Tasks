import { describe, expect, it, vi } from 'vitest';
import { sendToDiary } from './spray-check';

describe('sendToDiary', () => {
  it('sends and says so', async () => {
    const send = vi.fn(async () => undefined);
    const notify = vi.fn();
    await sendToDiary(send, notify);
    expect(notify).toHaveBeenCalledWith('Sent to the BioGro diary.', false);
  });

  it('passes a refusal back as an error with the server message', async () => {
    const send = vi.fn(async () => { throw { status: 409, data: { error: 'This record is marked not applied.' } }; });
    const notify = vi.fn();
    await expect(sendToDiary(send, notify)).rejects.toThrow('This record is marked not applied.');
    expect(notify).not.toHaveBeenCalled();
  });

  it('treats a missing copper line as sent and warns Harnold', async () => {
    const message = 'The diary line is in, but the copper load line could not be written. Add it on the copper load tab by hand.';
    const send = vi.fn(async () => { throw { status: 502, data: { error: message } }; });
    const notify = vi.fn();
    await sendToDiary(send, notify);
    expect(notify).toHaveBeenCalledWith(message, true);
  });
});
