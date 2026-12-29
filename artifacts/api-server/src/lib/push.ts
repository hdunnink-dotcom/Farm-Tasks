import { eq } from "drizzle-orm";
import { generateVAPIDKeys, sendNotification } from "web-push";
import { db, farmPushDevices, farmPushKeys } from "@workspace/db";
import { logger } from "./logger";
import { configuredPublicOrigin } from "./public-origin";

export type PushMessage = { title: string; body: string; /** The page a tap opens. */ url: string; /** A new message with the same tag takes the old one's place. */ tag: string };
export type PushDevice = { endpoint: string; p256dh: string; auth: string };

const SERVICES = ["fcm.googleapis.com", "push.apple.com", "push.services.mozilla.com", "notify.windows.com"];

/** Whether an address belongs to a real push service, so the server never calls anything else. */
export function knownPushService(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && !url.port && !url.username && !url.password
      && SERVICES.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
  } catch {
    return false;
  }
}

/** Push services take 4 kB with the encryption around it. */
const MAX_BODY_CHARS = 900;

export function pushBody(message: PushMessage): string {
  const body = message.body.length > MAX_BODY_CHARS ? `${message.body.slice(0, MAX_BODY_CHARS)}...` : message.body;
  return JSON.stringify({ ...message, title: message.title.slice(0, 120), body });
}

/** The app's own key pair, made the first time it is needed. */
async function pushKeys(): Promise<{ publicKey: string; privateKey: string }> {
  const read = async () => (await db.select().from(farmPushKeys).where(eq(farmPushKeys.id, 1)))[0];
  const existing = await read();
  if (existing) return existing;
  await db.insert(farmPushKeys).values({ id: 1, ...generateVAPIDKeys() }).onConflictDoNothing();
  return (await read())!;
}

export const pushPublicKey = async (): Promise<string> => (await pushKeys()).publicKey;

/** A phone belongs to whoever is signed in on it now. */
export async function saveDevice(memberId: string, device: PushDevice): Promise<void> {
  const values = { memberId, p256dh: device.p256dh, auth: device.auth };
  await db.insert(farmPushDevices).values({ endpoint: device.endpoint, ...values }).onConflictDoUpdate({ target: farmPushDevices.endpoint, set: values });
}

export async function removeDevice(endpoint: string): Promise<void> {
  await db.delete(farmPushDevices).where(eq(farmPushDevices.endpoint, endpoint));
}

/** How many phones and PCs get each person's reminders. */
export async function deviceCounts(): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  for (const { memberId } of await db.select({ memberId: farmPushDevices.memberId }).from(farmPushDevices)) counts.set(memberId, (counts.get(memberId) ?? 0) + 1);
  return counts;
}

/** A reminder a few hours late is no use any more. */
const KEEP_SECONDS = 3 * 60 * 60;

/** Sends a message to all of a person's devices and gives how many took it. Devices that are gone are forgotten. */
export async function pushTo(memberId: string, message: PushMessage): Promise<number> {
  const devices = await db.select().from(farmPushDevices).where(eq(farmPushDevices.memberId, memberId));
  if (!devices.length) return 0;
  const subject = configuredPublicOrigin();
  if (!subject) throw new Error("FARM_PUBLIC_ORIGIN is needed to send reminders.");
  const keys = await pushKeys();
  const results = await Promise.all(devices.map(async ({ endpoint, p256dh, auth }) => {
    try {
      await sendNotification({ endpoint, keys: { p256dh, auth } }, pushBody(message), {
        vapidDetails: { subject, publicKey: keys.publicKey, privateKey: keys.privateKey }, TTL: KEEP_SECONDS, urgency: "high", topic: message.tag, timeout: 15_000,
      });
      return 1;
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await removeDevice(endpoint);
      // Never the address itself: whoever has it could send to the phone's service.
      else logger.warn({ memberId, status, reason: error instanceof Error ? error.message : "" }, "Could not send a reminder to a device");
      return 0;
    }
  }));
  return results.reduce<number>((sum, reached) => sum + reached, 0);
}
