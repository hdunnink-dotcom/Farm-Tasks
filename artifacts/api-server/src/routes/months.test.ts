import express from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  requireMember: vi.fn(), members: vi.fn(),
  months: { approveMonth: vi.fn(), getMonth: vi.fn(), getPaySettings: vi.fn(), listLeave: vi.fn(), monthEntries: vi.fn(), reopenMonth: vi.fn(), setLeave: vi.fn(), updatePaySettings: vi.fn() },
  pay: { monthCompare: vi.fn(), monthFile: vi.fn(), monthPay: vi.fn(), sendMonth: vi.fn(), writeMonthToSheet: vi.fn() },
  days: vi.fn(), review: vi.fn(), routines: vi.fn(),
}));
vi.mock("@workspace/db", async (importOriginal) => ({ ...(await importOriginal<typeof import("@workspace/db")>()), db: { select: () => ({ from: () => ({ where: state.members }) }) } }));
vi.mock("../lib/farm-access", () => ({ requireMember: state.requireMember, isMaster: (member: { role: string }) => member.role !== "worker", isHarnold: (member: { role: string }) => member.role === "master" }));
vi.mock("../lib/months", () => state.months);
vi.mock("../lib/clock", () => ({ listClock: async () => [] }));
vi.mock("../lib/work-days", () => ({ listSubmittedDays: state.days }));
vi.mock("../lib/routines", () => ({ updateRoutinesTab: state.routines }));
vi.mock("../lib/month-review", () => ({ monthReview: state.review }));
vi.mock("../lib/month-pay", () => ({ ...state.pay, MonthProblem: class MonthProblem extends Error {} }));

import { MonthApprovedError } from "../lib/month-lock";
import { MonthProblem } from "../lib/month-pay";
import router from "./months";

async function request(method: string, path: string, body?: unknown) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.log = { error: vi.fn(), warn: vi.fn() } as unknown as typeof req.log; next(); });
  app.use(router);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => { const listening = app.listen(0, "127.0.0.1", () => resolve(listening)); });
  try {
    const { port } = server.address() as { port: number };
    const response = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await response.text();
    return { status: response.status, headers: response.headers, body: response.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const HARNOLD = { clerkId: "harnold", displayName: "Harnold", role: "master" };
const LEAVE = { memberId: "kit", from: "2026-12-22", to: "2026-12-24", kind: "annual", hours: 8 };

beforeEach(() => {
  vi.resetAllMocks();
  state.requireMember.mockResolvedValue(HARNOLD);
  state.members.mockResolvedValue([]);
  state.days.mockResolvedValue([]);
  state.months.getMonth.mockResolvedValue(null);
  state.months.listLeave.mockResolvedValue([]);
  state.months.monthEntries.mockResolvedValue({ entries: [], history: [] });
  state.months.getPaySettings.mockResolvedValue({ budgetSheetId: "id", writesToSheet: true, employeeCodes: {}, departments: {} });
});

it.each(["worker", "manager"])("keeps pay, and leave of others, from a %s", async (role) => {
  state.requireMember.mockResolvedValue({ clerkId: "kit", displayName: "Kit", role });
  const paths: Array<[string, string]> = [
    ["GET", "/hours/months/2026-11"], ["GET", "/hours/months/2026-11/pay"], ["GET", "/hours/months/2026-11/compare"], ["POST", "/hours/months/2026-11/review"], ["POST", "/hours/months/2026-11/approve"], ["DELETE", "/hours/months/2026-11/approve"],
    ["POST", "/hours/months/2026-11/sheet"], ["POST", "/hours/months/2026-11/send"], ["GET", "/hours/months/2026-11/files/summary"],
    ["PUT", "/hours/leave"], ["GET", "/pay-settings"], ["PUT", "/pay-settings"],
  ];
  for (const [method, path] of paths) expect([path, (await request(method, path, method === "GET" ? undefined : {})).status]).toEqual([path, 403]);
  for (const mock of [state.review, ...Object.values(state.pay), state.months.approveMonth, state.months.getPaySettings]) expect(mock).not.toHaveBeenCalled();
  expect((await request("GET", "/hours/leave?from=2026-12-01&to=2026-12-31")).status).toBe(200);
  expect(state.months.listLeave).toHaveBeenCalledWith("2026-12-01", "2026-12-31", "kit");
});

describe("a month", () => {
  it("stays approved when the Routines tab can't be filled", async () => {
    state.pay.writeMonthToSheet.mockResolvedValue([]);
    state.routines.mockRejectedValue(new Error("The Master sheet answered 500."));
    const { status, body } = await request("POST", "/hours/months/2026-11/approve");
    expect(status).toBe(200);
    expect(body.messages.join()).toContain("Routines tab in the Master sheet could not be filled");
    expect(state.months.approveMonth).toHaveBeenCalled();
  });

  it("is written up", async () => {
    const review = { lines: ["14 h in November 2026."], money: [], summary: ["Quiet."], suggestions: [], problem: "" };
    state.review.mockResolvedValue(review);
    expect(await request("POST", "/hours/months/2026-11/review")).toMatchObject({ status: 200, body: review });
    expect(state.review).toHaveBeenCalledWith("2026-11");
  });

  it("is checked", async () => {
    state.months.monthEntries.mockResolvedValue({ entries: [{ memberId: "kit", memberName: "Kit", taskId: "other-yurts-", taskTitle: "Yurts", date: "2026-11-03", hours: 3, category: "Yurts", activity: "Workshop", location: "" }], history: [] });
    const { status, body } = await request("GET", "/hours/months/2026-11");
    expect(status).toBe(200);
    expect(body).toMatchObject({ month: "2026-11", canApprove: true, approvedAt: null, leftOutHours: 3, writesToSheet: true, flags: [{ kind: "open" }] });
    expect((await request("GET", "/hours/months/2026-14")).status).toBe(400);
  });
  it("can't be approved before it is over", async () => {
    expect((await request("POST", "/hours/months/2099-01/approve")).status).toBe(400);
    expect(state.months.approveMonth).not.toHaveBeenCalled();
  });
  it("is approved and written, and stays approved when the sheet fails", async () => {
    state.pay.writeMonthToSheet.mockResolvedValueOnce(["Done."]).mockRejectedValueOnce(new Error("down"));
    expect((await request("POST", "/hours/months/2026-11/approve")).body).toEqual({ messages: ["Done."] });
    const second = await request("POST", "/hours/months/2026-11/approve");
    expect([second.status, second.body.messages[0]]).toEqual([200, expect.stringContaining("approved, but")]);
  });
  it("is not written while Jibble fills the sheet", async () => {
    state.months.getPaySettings.mockResolvedValue({ budgetSheetId: "id", writesToSheet: false, employeeCodes: {}, departments: {} });
    expect((await request("POST", "/hours/months/2026-11/approve")).body).toEqual({ messages: [] });
    expect(state.pay.writeMonthToSheet).not.toHaveBeenCalled();
  });
  it("shows problems Harnold can solve, and hides the rest", async () => {
    state.pay.monthPay.mockRejectedValueOnce(new MonthProblem("Link the sheet.")).mockRejectedValueOnce(new Error("secret detail"));
    expect(await request("GET", "/hours/months/2026-11/pay")).toMatchObject({ status: 409, body: { error: "Link the sheet." } });
    expect(await request("GET", "/hours/months/2026-11/pay")).toMatchObject({ status: 502, body: { error: "Could not read the pay details." } });
  });
  it("sends only what was chosen", async () => {
    expect((await request("POST", "/hours/months/2026-11/send", { timesheets: [], summary: false, smartly: false, sentBefore: 0 })).status).toBe(400);
    state.pay.sendMonth.mockResolvedValue({ sent: ["Kit's timesheet"], problems: [] });
    expect((await request("POST", "/hours/months/2026-11/send", { timesheets: ["kit"], summary: false, smartly: false, sentBefore: 0 })).body.sent).toEqual(["Kit's timesheet"]);
  });
  it("previews a file", async () => {
    state.pay.monthFile.mockResolvedValueOnce({ name: "Smartly November 2026.csv", type: "text/csv", content: Buffer.from("#50") }).mockResolvedValueOnce(null);
    const file = await request("GET", "/hours/months/2026-11/files/smartly");
    expect([file.body, file.headers.get("cache-control")]).toEqual(["#50", "no-store"]);
    expect((await request("GET", "/hours/months/2026-11/files/timesheet-x")).status).toBe(404);
  });
});

describe("leave", () => {
  it("is checked before it is saved", async () => {
    for (const wrong of [{ from: "2026-12-25" }, { to: "2026-12-32" }, { hours: 0 }, { hours: 7.1 }, { to: "2028-01-01" }]) {
      expect([wrong, (await request("PUT", "/hours/leave", { ...LEAVE, ...wrong })).status]).toEqual([wrong, 400]);
    }
    expect(state.months.setLeave).not.toHaveBeenCalled();
  });
  it("is saved, cleared, or refused with a reason", async () => {
    state.months.setLeave.mockResolvedValueOnce({ days: [] }).mockResolvedValueOnce({ days: [] }).mockResolvedValueOnce({ error: "no-days" }).mockRejectedValueOnce(new MonthApprovedError("2026-12"));
    expect((await request("PUT", "/hours/leave", LEAVE)).status).toBe(200);
    expect((await request("PUT", "/hours/leave", { ...LEAVE, kind: "", hours: 0 })).status).toBe(200);
    expect((await request("PUT", "/hours/leave", LEAVE)).body.error).toContain("no work days");
    expect(await request("PUT", "/hours/leave", LEAVE)).toMatchObject({ status: 409, body: { error: expect.stringContaining("December 2026 is approved") } });
  });
});

it("refuses a budget sheet link it can't read", async () => {
  state.months.updatePaySettings.mockResolvedValue(null);
  expect((await request("PUT", "/pay-settings", { budgetSheet: "the sheet" })).status).toBe(400);
});
