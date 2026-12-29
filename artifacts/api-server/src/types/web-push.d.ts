/** The part of web-push this app uses; the package has no types of its own. */
declare module "web-push" {
  type VapidDetails = { subject: string; publicKey: string; privateKey: string };
  export function generateVAPIDKeys(): { publicKey: string; privateKey: string };
  export function sendNotification(
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
    payload: string,
    options: { vapidDetails: VapidDetails; TTL?: number; urgency?: "very-low" | "low" | "normal" | "high"; topic?: string; timeout?: number },
  ): Promise<{ statusCode: number }>;
}
