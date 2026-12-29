import { describe, expect, it } from "vitest";
import { crewMorning, isMorningTime, jobsFor, morningTimeProblem, openBefore, teamMorning } from "./day-overview";

const TODAY = "2027-01-05";
const job = (id: string, more: Record<string, unknown> = {}) => ({
  id, task: id, done: false, calendarStart: "", scheduledDates: [TODAY], assigneeIds: ["kit"], assigneeNames: ["Kit Brown"], estimatedHours: null as number | null, ...more,
});
const people = [
  { id: "sam", name: "Sam Hill", working: true },
  { id: "kit", name: "Kit Brown", working: true },
  { id: "lou", name: "Lou", working: true },
  { id: "ari", name: "Ari", working: false },
];

describe("the jobs for a day", () => {
  it("has the person's own open jobs in the order set", () => {
    const tasks = [
      job("b", { dayOrder: { [TODAY]: 2 } }), job("a", { dayOrder: { [TODAY]: 1 } }), job("done", { done: true }), job("other", { assigneeIds: ["lou"] }),
      job("tomorrow", { scheduledDates: ["2027-01-06"] }), job("waiting", { reviewStatus: "pending" }), job("skipped", { skippedReason: "Too wet" }),
    ];
    expect(jobsFor(tasks, "kit", TODAY).map((task) => task.id)).toEqual(["a", "b"]);
  });
  it("finds what is still open from the days before", () => {
    const tasks = [job("late", { scheduledDates: ["2027-01-04"] }), job("both", { scheduledDates: ["2027-01-04", TODAY] }), job("old", { scheduledDates: ["2026-12-20"] }), job("now")];
    expect(openBefore(tasks, "kit", TODAY).map((task) => task.id)).toEqual(["late"]);
  });
});

describe("the morning message", () => {
  it("lists the jobs, the hours and who is along", () => {
    const tasks = [
      job("Weedwack round the pond", { assigneeIds: ["kit", "lou"], assigneeNames: ["Kit Brown", "Lou"], estimatedHours: 6 }),
      job("Stake trees", { estimatedHours: 1.5, scheduledDates: [TODAY] }),
      job("Tidy shed", { scheduledDates: ["2027-01-04"] }),
    ];
    expect(crewMorning(tasks, { id: "kit", name: "Kit Brown" }, TODAY)).toEqual({
      title: "Kit, 2 jobs today, about 7.5 h",
      body: "1. Stake trees\n2. Weedwack round the pond (with Lou)\nStill open: Tidy shed",
    });
  });
  it("leaves the hours out when no job has any, and marks the total when one has none", () => {
    expect(crewMorning([job("a")], { id: "kit", name: "Kit" }, TODAY)?.title).toBe("Kit, 1 job today");
    expect(crewMorning([job("a"), job("b", { estimatedHours: 2 })], { id: "kit", name: "Kit" }, TODAY)?.title).toBe("Kit, 2 jobs today, 2 h or more");
  });
  it("is not sent without a job today", () => {
    expect(crewMorning([job("late", { scheduledDates: ["2027-01-04"] })], { id: "kit", name: "Kit" }, TODAY)).toBeNull();
  });
  it("gives the manager their own jobs and one line per person", () => {
    const tasks = [job("Spray", { assigneeIds: ["sam"] }), job("Weedwack", { estimatedHours: 6 }), job("Stake", { estimatedHours: 2 })];
    expect(teamMorning(tasks, people[0]!, people, TODAY)).toEqual({
      title: "Sam, 1 job today",
      body: "1. Spray\nKit: Stake, Weedwack (8 h)\nLou: nothing planned",
    });
  });
  it("tells the manager about the team on a day without own jobs, and nothing when nobody has one", () => {
    expect(teamMorning([job("Stake")], people[0]!, people, TODAY)).toEqual({ title: "Sam, no jobs of your own today", body: "Kit: Stake\nLou: nothing planned" });
    expect(teamMorning([], people[0]!, people, TODAY)).toBeNull();
  });
});

describe("when the morning message goes out", () => {
  it("goes from the set time until three hours after", () => {
    expect(isMorningTime(new Date("2027-01-04T17:59:00Z"), "07:00")).toBe(false);
    expect(isMorningTime(new Date("2027-01-04T18:00:00Z"), "07:00")).toBe(true);
    expect(isMorningTime(new Date("2027-01-04T21:01:00Z"), "07:00")).toBe(false);
    expect(isMorningTime(new Date("2027-01-04T18:00:00Z"), "")).toBe(false);
  });
  it("takes half hours in the morning only, or nothing for off", () => {
    expect(morningTimeProblem("06:30")).toBeNull();
    expect(morningTimeProblem("")).toBeNull();
    expect(morningTimeProblem("06:45")).toBe("Choose a time from 5:00 to 10:00, on the hour or half hour.");
    expect(morningTimeProblem("15:00")).toBe("Choose a time from 5:00 to 10:00, on the hour or half hour.");
  });
});
