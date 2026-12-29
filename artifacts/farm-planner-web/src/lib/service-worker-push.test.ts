import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it, vi } from 'vitest';

const source = readFileSync(resolve(import.meta.dirname, '../../public/sw.js'), 'utf8');

function worker(windows: unknown[] = []) {
  const listeners = new Map<string, (event: unknown) => void>();
  const scope = {
    location: { origin: 'https://farm.test' },
    addEventListener: (type: string, listener: (event: unknown) => void) => listeners.set(type, listener),
    registration: { scope: 'https://farm.test/', showNotification: vi.fn().mockResolvedValue(undefined) },
    clients: { matchAll: vi.fn().mockResolvedValue(windows), openWindow: vi.fn().mockResolvedValue(undefined) },
  };
  new Function('self', 'caches', 'fetch', 'Response', source)(scope, {}, vi.fn(), {});
  const fire = async (type: string, event: object) => {
    let work: Promise<unknown> = Promise.resolve();
    listeners.get(type)!({ ...event, waitUntil: (promise: Promise<unknown>) => { work = promise; } });
    await work;
  };
  return { scope, fire };
}
const message = { title: 'Kit, 2 jobs today', body: '1. Mow', url: '/?day=today', tag: 'morning' };

it('shows the message on the phone', async () => {
  const { scope, fire } = worker();
  await fire('push', { data: { json: () => message } });
  expect(scope.registration.showNotification).toHaveBeenCalledWith('Kit, 2 jobs today', expect.objectContaining({ body: '1. Mow', tag: 'morning', data: { url: '/?day=today' } }));
});

it('still shows something when the message can not be read, as the phone demands', async () => {
  const { scope, fire } = worker();
  await fire('push', { data: { json: () => { throw new Error('bad'); } } });
  expect(scope.registration.showNotification).toHaveBeenCalledWith('Farm Planner', expect.anything());
});

it('opens the page in the app that is open already, or else a new one', async () => {
  const close = vi.fn();
  const open = { url: 'https://farm.test/map', focus: vi.fn().mockResolvedValue(undefined), navigate: vi.fn().mockResolvedValue(undefined) };
  const running = worker([open]);
  await running.fire('notificationclick', { notification: { close, data: { url: '/?day=today' } } });
  expect(close).toHaveBeenCalled();
  expect(open.navigate).toHaveBeenCalledWith('https://farm.test/?day=today');
  expect(running.scope.clients.openWindow).not.toHaveBeenCalled();
  const shut = worker();
  await shut.fire('notificationclick', { notification: { close, data: { url: 'https://evil.example/' } } });
  expect(shut.scope.clients.openWindow).toHaveBeenCalledWith('https://farm.test/');
});
