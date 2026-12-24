import { describe, expect, it, vi } from "vitest";

vi.mock("./farm-sheet", () => ({ listSheetTasks: vi.fn() }));
vi.mock("./farm-mail", () => ({ canSendMail: vi.fn(), sendFarmMail: vi.fn() }));

import { peopleToRemind, reminderMail } from "./work-days";

const person = (clerkId: string, extra = {}) => ({ clerkId, displayName: clerkId, email: `${clerkId}@example.com`, workDays: [2, 3, 4], oddJobs: false, ...extra });
const TUESDAY = "2026-12-15";
const FRIDAY = "2026-12-18";
const job = (assigneeId: string, day: string, extra = {}) => ({ assigneeIds: [assigneeId], scheduledDates: [day], calendarStart: day, ...extra });
const names = (people: Array<{ clerkId: string }>) => people.map((one) => one.clerkId);

describe("peopleToRemind", () => {
  it("reminds on work days only, whether or not there is a job", () => {
    const members = [person("kit"), person("lou", { workDays: [5] })];
    expect(names(peopleToRemind({ date: TUESDAY, members, tasks: [], handled: new Set() }))).toEqual(["kit"]);
    expect(names(peopleToRemind({ date: FRIDAY, members, tasks: [job("kit", FRIDAY)], handled: new Set() }))).toEqual(["lou"]);
  });
  it("reminds odd jobs people only on a day with a job that was not skipped", () => {
    const members = [person("sam", { oddJobs: true })];
    expect(peopleToRemind({ date: TUESDAY, members, tasks: [], handled: new Set() })).toEqual([]);
    expect(peopleToRemind({ date: TUESDAY, members, tasks: [job("sam", TUESDAY, { skippedReason: "Rain" })], handled: new Set() })).toEqual([]);
    expect(names(peopleToRemind({ date: FRIDAY, members, tasks: [job("sam", FRIDAY)], handled: new Set() }))).toEqual(["sam"]);
    for (const reviewStatus of ["pending", "rejected"]) expect(peopleToRemind({ date: FRIDAY, members, tasks: [job("sam", FRIDAY, { reviewStatus })], handled: new Set() })).toEqual([]);
  });
  it("leaves out who submitted or was reminded, and who has no email", () => {
    const members = [person("kit"), person("lou"), person("sam", { email: "" })];
    expect(names(peopleToRemind({ date: TUESDAY, members, tasks: [], handled: new Set(["kit"]) }))).toEqual(["lou"]);
  });
});

it("writes a short reminder with the hours so far", () => {
  const mail = reminderMail({ name: "Kit Smith", date: TUESDAY, hours: 6.5, link: "https://planner.example/hours" });
  expect(mail.subject).toBe("Your hours for Tuesday 15 December");
  expect(mail.text).toContain("Hi Kit,");
  expect(mail.text).toContain("The planner has 6.5 hours for you so far.");
  expect(mail.text).toContain("https://planner.example/hours");
  expect(reminderMail({ name: "", date: TUESDAY, hours: 0, link: "x" }).text).toContain("no hours for you yet");
  expect(`${mail.subject}${mail.text}`).not.toMatch(/[–—_]/);
});
