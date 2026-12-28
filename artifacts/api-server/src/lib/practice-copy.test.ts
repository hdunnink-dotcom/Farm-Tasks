import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rows = vi.hoisted(() => ({ connection: [] as unknown[] }));
vi.mock("@workspace/db", () => ({
  db: { select: () => ({ from: () => ({ where: () => ({ limit: async () => rows.connection }) }) }) },
  googleConnection: { id: "id" },
}));

describe("the practice copy", () => {
  const fetched = vi.fn();
  beforeEach(async () => {
    vi.resetModules();
    vi.stubEnv("GOOGLE_TOKEN_ENCRYPTION_KEY", "unit-test-key");
    vi.stubEnv("GOOGLE_OAUTH_CLIENT_ID", "client");
    vi.stubEnv("GOOGLE_OAUTH_CLIENT_SECRET", "secret");
    const { encryptSecret } = await import("./google-connectors");
    rows.connection = [{ encryptedRefreshToken: encryptSecret("refresh") }];
    fetched.mockReset().mockImplementation(async (url: string) => new Response(JSON.stringify(url.includes("/token") ? { access_token: "t", expires_in: 3600 } : {})));
    vi.stubGlobal("fetch", fetched);
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it("sends no mail and changes nothing in Google, but still shows the photos", async () => {
    vi.stubEnv("PRACTICE_COPY", "true");
    const { GoogleConnectors } = await import("./google-connectors");
    const google = new GoogleConnectors();
    await expect(google.proxy("google-mail", "/gmail/v1/users/me/messages/send", { method: "POST" })).rejects.toThrow(/practice copy/i);
    await expect(google.proxy("google-sheet", "/v4/spreadsheets/x/values/A1", { method: "PUT" })).rejects.toThrow(/practice copy/i);
    await expect(google.proxy("google-calendar", "/calendar/v3/calendars/x/events/y", { method: "PATCH" })).rejects.toThrow(/practice copy/i);
    await expect(google.proxy("google-drive", "/drive/v3/files/x", { method: "DELETE" })).rejects.toThrow(/practice copy/i);
    await expect(google.proxy("google-mail", "/gmail/v1/users/me/messages")).rejects.toThrow(/practice copy/i);
    expect(fetched).not.toHaveBeenCalled();
    expect((await google.proxy("google-drive", "/drive/v3/files/x?alt=media")).ok).toBe(true);
  });

  it("leaves the real app as it is", async () => {
    vi.stubEnv("PRACTICE_COPY", "");
    const { GoogleConnectors } = await import("./google-connectors");
    expect((await new GoogleConnectors().proxy("google-mail", "/gmail/v1/users/me/messages/send", { method: "POST" })).ok).toBe(true);
  });

  it("starts only on the practice database", async () => {
    const { requirePracticeDatabase } = await import("./practice");
    const database = (marked: boolean) => ({ execute: vi.fn(async () => ({ rows: [{ marked }] })) });
    vi.stubEnv("PRACTICE_COPY", "true");
    await expect(requirePracticeDatabase(database(false))).rejects.toThrow(/not the practice database/i);
    await expect(requirePracticeDatabase(database(true))).resolves.toBeUndefined();
    vi.stubEnv("PRACTICE_COPY", "");
    const real = database(false);
    await requirePracticeDatabase(real);
    expect(real.execute).not.toHaveBeenCalled();
  });
});
