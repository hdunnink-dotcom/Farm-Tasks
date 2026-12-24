import { beforeEach, describe, expect, it, vi } from "vitest";

const google = vi.hoisted(() => ({ status: vi.fn(), proxy: vi.fn() }));
vi.mock("./google-connectors", () => ({
  GMAIL_SEND_SCOPE: "send-scope",
  googleConnectionStatus: google.status,
  GoogleConnectors: class { proxy = google.proxy; },
}));

import { buildMail, canSendMail, sendFarmMail } from "./farm-mail";

const decode = (text: string) => Buffer.from(text, "base64").toString("utf8");

describe("buildMail", () => {
  it("writes a plain message with a macron in the subject and text", () => {
    const raw = buildMail({ to: ["kit@example.com"], subject: "Ngātīmoti", text: "Kia ora ā" });
    const [head, body] = raw.split("\r\n\r\n");
    expect(head).toContain("To: kit@example.com");
    expect(decode(/=\?UTF-8\?B\?(.+)\?=/.exec(head)![1])).toBe("Ngātīmoti");
    expect(decode(body)).toBe("Kia ora ā");
  });
  it("adds a file and closes the message", () => {
    const raw = buildMail({ to: ["kit@example.com"], subject: "Timesheet", text: "Hi", files: [{ name: "Hours.pdf", type: "application/pdf", content: new Uint8Array([1, 2, 3]) }] }, "X");
    expect(raw).toContain('Content-Type: multipart/mixed; boundary="X"');
    expect(raw).toContain('filename="Hours.pdf"');
    expect(raw).toContain("AQID");
    expect(raw.trimEnd().endsWith("--X--")).toBe(true);
  });
  it("keeps headers on one line and refuses a wrong address", () => {
    expect(buildMail({ to: ["kit@example.com"], subject: "Hi\r\nBcc: lou@example.com", text: "" })).toContain("Subject: Hi Bcc: lou@example.com\r\n");
    expect(() => buildMail({ to: ["kit@example.com\r\nBcc: x@example.com"], subject: "", text: "" })).toThrow();
    expect(() => buildMail({ to: [], subject: "", text: "" })).toThrow();
  });
});

describe("sending", () => {
  beforeEach(() => vi.clearAllMocks());
  it("needs the send permission", async () => {
    google.status.mockResolvedValue({ connected: true, scopes: "openid send-scope" });
    expect(await canSendMail()).toBe(true);
    google.status.mockResolvedValue({ connected: true, scopes: "openid" });
    expect(await canSendMail()).toBe(false);
  });
  it("says when Gmail refuses", async () => {
    google.proxy.mockResolvedValue(new Response("{}", { status: 403 }));
    await expect(sendFarmMail({ to: ["kit@example.com"], subject: "Hi", text: "Hi" })).rejects.toThrow("403");
  });
});
