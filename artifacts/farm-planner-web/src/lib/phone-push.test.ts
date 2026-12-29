import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keyBytes, phoneState, turnOff, turnOn } from './phone-push';

const subscription = { endpoint: 'https://fcm.googleapis.com/fcm/send/x', toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh: 'p', auth: 'a' } }), options: { applicationServerKey: keyBytes('AQID').buffer }, unsubscribe: vi.fn().mockResolvedValue(true) };
let current: typeof subscription | null;
const subscribe = vi.fn(async () => (current = subscription));

beforeEach(() => {
  current = null;
  subscribe.mockClear();
  subscription.unsubscribe.mockClear();
  vi.stubGlobal('PushManager', class {});
  vi.stubGlobal('Notification', { permission: 'default', requestPermission: vi.fn().mockResolvedValue('granted') });
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration: async () => ({ pushManager: { getSubscription: async () => current, subscribe } }) } });
});
afterEach(() => { vi.unstubAllGlobals(); Reflect.deleteProperty(navigator, 'serviceWorker'); });

describe('phoneState', () => {
  it('knows on, off and blocked', async () => {
    expect(await phoneState()).toBe('off');
    current = subscription;
    vi.stubGlobal('Notification', { permission: 'granted' });
    expect(await phoneState()).toBe('on');
    vi.stubGlobal('Notification', { permission: 'denied' });
    expect(await phoneState()).toBe('blocked');
  });
  it('asks an iPhone to add the app to the home screen first', async () => {
    vi.unstubAllGlobals();
    expect(await phoneState('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe('install');
    expect(await phoneState('Mozilla/5.0 (X11; Linux)')).toBe('none');
  });
});

it('turns on after a yes, and gives what the server needs', async () => {
  expect(await turnOn('AQID')).toEqual({ endpoint: subscription.endpoint, p256dh: 'p', auth: 'a' });
  expect(subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: new Uint8Array([1, 2, 3]) });
});

it('starts again when the farm has another key', async () => {
  current = subscription;
  await turnOn('BAUG');
  expect(subscription.unsubscribe).toHaveBeenCalled();
  expect(subscribe).toHaveBeenCalled();
});

it('gives nothing after a no', async () => {
  vi.stubGlobal('Notification', { permission: 'default', requestPermission: vi.fn().mockResolvedValue('denied') });
  expect(await turnOn('AQID')).toBeNull();
  expect(subscribe).not.toHaveBeenCalled();
});

it('turns off', async () => {
  current = subscription;
  expect(await turnOff()).toBe(subscription.endpoint);
  expect(subscription.unsubscribe).toHaveBeenCalled();
});
