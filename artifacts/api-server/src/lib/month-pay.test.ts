import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  read: vi.fn(), writeMonth: vi.fn(), writeLabour: vi.fn(), canSend: vi.fn(), send: vi.fn(), drive: vi.fn(),
  getMonth: vi.fn(), entries: vi.fn(), settings: vi.fn(), leave: vi.fn(), approved: vi.fn(), claim: vi.fn(), release: vi.fn(), record: vi.fn(), written: vi.fn(),
}));
vi.mock("./budget-sheet", () => ({ readBudgetSheet: mock.read, writeMonth: mock.writeMonth, writeLabour: mock.writeLabour }));
vi.mock("./farm-mail", () => ({ canSendMail: mock.canSend, sendFarmMail: mock.send }));
vi.mock("./google-drive-storage", () => ({ findDriveFile: mock.drive }));
vi.mock("./months", () => ({
  getMonth: mock.getMonth, monthEntries: mock.entries, getPaySettings: mock.settings, listLeave: mock.leave, listApprovedMonths: mock.approved,
  claimSending: mock.claim, releaseSending: mock.release, recordSent: mock.record, markSheetWritten: mock.written,
}));

import { dateSerial, parseStaff } from "./budget-rows";
import { monthCompare, monthFile, monthPay, MonthProblem, sendMonth, writeMonthToSheet } from "./month-pay";

const entry = (memberId: string, name: string, date: string, hours: number, extra = {}) => ({
  memberId, memberName: name, taskId: "job", taskTitle: "Prune", location: "", date, hours, category: "Orchards", activity: "Pruning", note: "",
  savedOn: date, changed: false, changedByName: "", ...extra,
});
const sheet = () => ({
  staff: parseStaff([
    ["Kit", 30, "", "", "kit@example.com"], ["Lou", 40, "", "Contractor", "lou@example.com"], ["Sam", 20],
    ["Ari", "", "", "Month summary, Smartly", "ari@example.com"], ["Noa", "", "", "Month summary", "noa@example.com"],
  ]),
  top: [["Budget year starts", "", dateSerial("2026-03-01")], ["Category", "Type", "Dec"]], firstRow: 9,
  hours: [[dateSerial("2026-12-01") + 0.5, "Kit", "Orchards", "", 5, ""], [dateSerial("2026-12-01") + 0.5, "Olive", "", "", 2, ""]],
  categories: [["Orchards", "Orchards"]], invoices: [["", "", "Lou", 80, "", "", "Lou", "", "", "lou.pdf", "", "Dec 2026"]],
});
const APPROVED = { month: "2026-12", approvedAt: new Date(), sheetWrittenAt: new Date(), sent: [] };

beforeEach(() => {
  vi.resetAllMocks();
  mock.read.mockImplementation(async () => sheet());
  mock.settings.mockResolvedValue({ budgetSheetId: "id", writesToSheet: true, employeeCodes: { kit: "K1" }, departments: { "": "2e" } });
  mock.entries.mockResolvedValue({ entries: [entry("kit", "Kit", "2026-12-01", 6), entry("lou", "Lou", "2026-12-02", 2), entry("sam", "Sam", "2026-12-02", 1)], history: [] });
  mock.leave.mockResolvedValue([{ memberId: "kit", memberName: "Kit", date: "2026-12-03", kind: "sick", hours: 8 }]);
  mock.getMonth.mockResolvedValue(APPROVED);
  mock.approved.mockResolvedValue(["2026-11", "2026-12"]);
  mock.canSend.mockResolvedValue(true);
  mock.claim.mockResolvedValue(true);
  mock.writeLabour.mockResolvedValue({ noLine: [] });
  mock.drive.mockResolvedValue({ name: "lou.pdf", type: "application/pdf", content: new Uint8Array([1]) });
});

describe("monthPay", () => {
  it("compares with the sheet, and says who gets what", async () => {
    const pay = await monthPay("2026-12");
    expect(pay.people.map(({ name, hours, sheetHours, pay: amount }) => [name, hours, sheetHours, amount])).toEqual([["Kit", 6, 5, 180], ["Lou", 2, 0, 80], ["Sam", 1, 0, 20]]);
    expect(pay.sheetOnly).toEqual([{ name: "Olive", hours: 2 }]);
    expect(pay.summaryTo.map((to) => to.name)).toEqual(["Ari", "Noa"]);
    expect(pay.smartlyTo.map((to) => to.name)).toEqual(["Ari"]);
    expect(pay.smartly).toEqual([{ name: "Kit", hours: 6, days: 1, leaveHours: 8 }]);
    expect(pay.warnings).toEqual(["Sam has no email address in the Assumptions tab."]);
  });
  it("warns about what would go wrong", async () => {
    mock.read.mockResolvedValue({ ...sheet(), staff: [], categories: [], top: [] });
    mock.canSend.mockResolvedValue(false);
    const { warnings } = await monthPay("2026-12");
    expect(warnings.join("\n")).toMatch(/Kit.*no rate/);
    expect(warnings.join("\n")).toMatch(/Orchards.*Unmapped/);
    expect(warnings.join("\n")).toMatch(/budget year/);
    expect(warnings.join("\n")).toMatch(/month summary/);
  });
  it("needs a linked sheet", async () => {
    mock.settings.mockResolvedValue({ budgetSheetId: "", writesToSheet: false, employeeCodes: {}, departments: {} });
    await expect(monthPay("2026-12")).rejects.toBeInstanceOf(MonthProblem);
  });
});

it("puts the app's hours beside the sheet's", async () => {
  const { sheetRows, people } = await monthCompare("2026-12");
  expect(sheetRows).toBe(2);
  expect(people.map(({ name, appHours, sheetHours }) => [name, appHours, sheetHours])).toEqual([["Kit", 6, 5], ["Lou", 2, 0], ["Olive", 0, 2], ["Sam", 1, 0]]);
});

describe("writeMonthToSheet", () => {
  it("writes an approved month, then the year's own labour", async () => {
    mock.writeLabour.mockResolvedValue({ noLine: ["Meat venture"] });
    const messages = await writeMonthToSheet("2026-12");
    expect(mock.writeMonth).toHaveBeenCalledWith("id", "2026-12", expect.arrayContaining([[dateSerial("2026-12-01") + 0.5, "Kit", "Orchards", "Pruning", 6, "Prune"]]));
    expect(mock.entries).toHaveBeenCalledWith("2026-11-01", "2026-12-31");
    expect(mock.writeLabour).toHaveBeenCalledWith("id", 2026, expect.arrayContaining([{ category: "Orchards", activity: "Pruning", hours: 6, cost: 180 }]));
    expect(mock.written).toHaveBeenCalledWith("2026-12");
    expect(messages.join(" ")).toContain("Meat venture");
  });
  it("counts the month as written when only the labour columns fail", async () => {
    mock.writeLabour.mockRejectedValue(new Error("busy"));
    expect((await writeMonthToSheet("2026-12")).join(" ")).toContain("Own labour");
    expect(mock.written).toHaveBeenCalled();
  });
  it("leaves the sheet alone before approval, and while Jibble fills it", async () => {
    mock.getMonth.mockResolvedValue({ ...APPROVED, approvedAt: null });
    await expect(writeMonthToSheet("2026-12")).rejects.toThrow(/Approve/);
    mock.getMonth.mockResolvedValue(APPROVED);
    mock.settings.mockResolvedValue({ budgetSheetId: "id", writesToSheet: false, employeeCodes: {}, departments: {} });
    await expect(writeMonthToSheet("2026-12")).rejects.toThrow(/Jibble/);
    expect(mock.writeMonth).not.toHaveBeenCalled();
  });
});

describe("sendMonth", () => {
  const all = { timesheets: ["kit", "sam"], summary: true, smartly: true, sentBefore: 0 };
  it("sends each person only their own, and the summary with the invoices", async () => {
    const result = await sendMonth("2026-12", all, "2027-01-03");
    const mails = mock.send.mock.calls.map(([mail]) => ({ to: mail.to, files: mail.files.map((file: { name: string }) => file.name) }));
    expect(mails).toEqual([
      { to: ["kit@example.com"], files: ["Timesheet Kit December 2026.pdf"] },
      { to: ["ari@example.com", "noa@example.com"], files: ["Payroll summary December 2026.pdf", "lou.pdf"] },
      { to: ["ari@example.com"], files: ["Smartly December 2026.csv"] },
    ]);
    expect(mock.send.mock.calls.map(([mail]) => mail.text).join()).not.toMatch(/[_—–]/);
    expect(result).toEqual({ sent: ["Kit's timesheet", "Summary to Ari and Noa", "Smartly file to Ari"], problems: ["Sam has no email address in the Assumptions tab."] });
    expect(mock.record.mock.calls.map(([, item]) => item.kind)).toEqual(["timesheet", "summary", "smartly"]);
    expect(mock.release).toHaveBeenCalled();
  });
  it("carries on after one fails, and says which", async () => {
    mock.send.mockRejectedValueOnce(new Error("no")).mockResolvedValue(undefined);
    mock.drive.mockResolvedValue(null);
    const result = await sendMonth("2026-12", all, "2027-01-03");
    expect(result.sent).toEqual(["Summary to Ari and Noa", "Smartly file to Ari"]);
    expect(result.problems.join(" ")).toMatch(/Kit's timesheet.*lou\.pdf/);
    expect(mock.record).toHaveBeenCalledTimes(2);
  });
  it("sends nothing when more went out than the screen shows, such as after a lost connection", async () => {
    mock.getMonth.mockResolvedValueOnce(APPROVED).mockResolvedValue({ ...APPROVED, sent: [{ kind: "timesheet", name: "Kit", at: "" }] });
    await expect(sendMonth("2026-12", all, "2027-01-03")).rejects.toThrow(/already went out/);
    expect(mock.send).not.toHaveBeenCalled();
    expect(mock.release).toHaveBeenCalled();
  });
  it("says so when an email went but could not be noted, and carries on", async () => {
    mock.record.mockRejectedValueOnce(new Error("db"));
    const result = await sendMonth("2026-12", all, "2027-01-03");
    expect(result.sent).toHaveLength(3);
    expect(result.problems.join(" ")).toMatch(/Kit's timesheet went out, but/);
  });
  it("keeps a timesheet back when two people share a line in the sheet", async () => {
    mock.entries.mockResolvedValue({ entries: [entry("kit", "Kit One", "2026-12-01", 6), entry("kit2", "Kit Two", "2026-12-02", 2)], history: [] });
    expect((await monthPay("2026-12")).warnings.join(" ")).toMatch(/Two people use the line Kit/);
    const result = await sendMonth("2026-12", { ...all, timesheets: ["kit", "kit2"], summary: false, smartly: false }, "2027-01-03");
    expect(mock.send).not.toHaveBeenCalled();
    expect(result.problems[0]).toMatch(/Two people use the line Kit/);
  });
  it("sends nothing unless approved, written, allowed and not already sending", async () => {
    const refused = async (reason: RegExp) => { await expect(sendMonth("2026-12", all, "2027-01-03")).rejects.toThrow(reason); expect(mock.send).not.toHaveBeenCalled(); };
    mock.getMonth.mockResolvedValueOnce({ ...APPROVED, approvedAt: null });
    await refused(/Approve/);
    mock.getMonth.mockResolvedValueOnce({ ...APPROVED, sheetWrittenAt: null });
    await refused(/budget sheet/);
    mock.canSend.mockResolvedValueOnce(false);
    await refused(/Google/);
    mock.claim.mockResolvedValueOnce(false);
    await refused(/being sent/);
    mock.settings.mockResolvedValueOnce({ budgetSheetId: "id", writesToSheet: false, employeeCodes: {}, departments: {} });
    await refused(/Jibble/);
  });
});

describe("monthFile", () => {
  it("previews each file", async () => {
    expect((await monthFile("2026-12", "summary", "2027-01-03"))?.type).toBe("application/pdf");
    expect((await monthFile("2026-12", "timesheet-kit", "2027-01-03"))?.name).toBe("Timesheet Kit December 2026.pdf");
    expect(Buffer.from((await monthFile("2026-12", "smartly", "2027-01-03"))!.content).toString()).toContain("#50,K1,1,6.00,2e,1");
    expect(await monthFile("2026-12", "timesheet-nobody", "2027-01-03")).toBeNull();
    expect(await monthFile("2026-12", "other", "2027-01-03")).toBeNull();
  });
});
