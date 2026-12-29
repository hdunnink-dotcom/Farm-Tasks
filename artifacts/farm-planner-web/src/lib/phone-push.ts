/** Whether this phone or browser gets reminders. 'install': an iPhone that needs the app on its home screen first. */
export type PhoneState = 'on' | 'off' | 'blocked' | 'install' | 'none';
export type PhoneDevice = { endpoint: string; p256dh: string; auth: string };

export function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const text = atob(key.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index += 1) bytes[index] = text.charCodeAt(index);
  return bytes;
}

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const registration = () => navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL);

export async function phoneState(userAgent = navigator.userAgent): Promise<PhoneState> {
  if (!supported()) return /iPhone|iPad|iPod/.test(userAgent) ? 'install' : 'none';
  if (Notification.permission === 'denied') return 'blocked';
  const worker = await registration();
  if (!worker) return 'none';
  return Notification.permission === 'granted' && await worker.pushManager.getSubscription() ? 'on' : 'off';
}

function toDevice(subscription: PushSubscription): PhoneDevice {
  const { endpoint, keys } = subscription.toJSON();
  return { endpoint: endpoint!, p256dh: keys!.p256dh!, auth: keys!.auth! };
}

const sameKey = (subscription: PushSubscription, key: Uint8Array) => {
  const used = subscription.options.applicationServerKey;
  return Boolean(used) && [...new Uint8Array(used!)].join() === [...key].join();
};

/** Asks the person and signs the phone up. Null when they said no. */
export async function turnOn(publicKey: string): Promise<PhoneDevice | null> {
  if (await Notification.requestPermission() !== 'granted') return null;
  const worker = await registration();
  if (!worker) throw new Error('Open the app again and try once more.');
  const key = keyBytes(publicKey);
  const old = await worker.pushManager.getSubscription();
  if (old && sameKey(old, key)) return toDevice(old);
  await old?.unsubscribe();
  return toDevice(await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
}

/** The address that is off now, for the server to forget. */
export async function turnOff(): Promise<string | null> {
  const subscription = await (await registration())?.pushManager.getSubscription();
  if (!subscription) return null;
  const { endpoint } = subscription;
  await subscription.unsubscribe();
  return endpoint;
}
