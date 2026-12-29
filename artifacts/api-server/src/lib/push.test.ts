import { expect, it, vi } from "vitest";

vi.mock("@workspace/db", () => ({ db: {}, farmPushDevices: {}, farmPushKeys: {} }));

import { knownPushService, pushBody } from "./push";

it("only sends to the services phones and browsers really use", () => {
  for (const url of [
    "https://fcm.googleapis.com/fcm/send/abc", "https://web.push.apple.com/abc", "https://updates.push.services.mozilla.com/wpush/v2/abc", "https://wns2-par02p.notify.windows.com/w/?token=abc",
  ]) expect(knownPushService(url)).toBe(true);
  for (const url of ["http://fcm.googleapis.com/x", "https://fcm.googleapis.com.evil.example/x", "https://localhost/x", "https://169.254.169.254/x", "https://fcm.googleapis.com:8443/x", "https://a@fcm.googleapis.com/x", "nonsense"]) expect(knownPushService(url)).toBe(false);
});

it("cuts a long message so it always fits", () => {
  const body = pushBody({ title: "Sam, 3 jobs", body: "ā".repeat(5000), url: "/", tag: "morning" });
  expect(Buffer.byteLength(body)).toBeLessThan(3000);
  expect(JSON.parse(body)).toMatchObject({ title: "Sam, 3 jobs", url: "/", tag: "morning" });
});
