import { describe, expect, it } from "vitest";
import { hoursInWords, pastHours, pastJobs } from "./past-hours";

const jobs = [
  { title: "Hand release Gully 1", workType: "Hand release", group: "Gullies & Natives", hours: 16, date: "2026-12-01" },
  { title: "HAND RELEASE gully 1 (2 of 2)", workType: "Hand release", group: "Gullies & Natives", hours: 12, date: "2026-12-15" },
  { title: "Hand release Fern Bank", workType: "Hand release", group: "Gullies & Natives", hours: 5, date: "2026-12-10" },
  { title: "Mow Top Field", workType: "Mowing", group: "Property & Grounds", hours: 3, date: "2026-12-11" },
];

describe("past hours", () => {
  it("adds up everyone's hours per finished job", () => {
    expect(pastJobs(
      [{ taskId: "a", minutes: 240, workDate: "2026-12-01" }, { taskId: "a", minutes: 240, workDate: "2026-12-02" }, { taskId: "b", minutes: 60, workDate: "2026-12-02" }, { taskId: "other-1", minutes: 60, workDate: "2026-12-02" }],
      [{ id: "a", task: "Fix gate", group: "Property & Grounds", workType: "Fence repair", done: true }, { id: "b", task: "Half done", group: "", workType: "", done: false }],
    )).toEqual([{ title: "Fix gate", group: "Property & Grounds", workType: "Fence repair", hours: 8, date: "2026-12-02" }]);
  });

  it("finds the same job, newest first, and otherwise the same type of work", () => {
    const found = pastHours({ title: "Hand release gully 1", group: "Gullies & Natives", workType: "Hand release" }, jobs);
    expect(found.same.map((job) => job.hours)).toEqual([12, 16]);
    expect(found.similar.map((job) => job.title)).toEqual(["Hand release Fern Bank"]);
    expect(pastHours({ title: "Hand release Gully 2", group: "Gullies & Natives", workType: "Hand release" }, jobs)).toMatchObject({ same: [], similar: [{ hours: 12 }, { hours: 5 }, { hours: 16 }] });
  });

  it("does not match on an empty title or type", () => {
    expect(pastHours({ title: "", group: "", workType: "" }, [{ title: "", workType: "", group: "", hours: 2, date: "2026-12-01" }])).toEqual({ same: [], similar: [] });
  });

  it("knows when the line already says how long", () => {
    for (const said of ["mow 3 hours", "1.5h spraying", "takes half a day", "two days of fencing", "45 min", "half an hour", "all day"]) expect(hoursInWords(said), said).toBe(true);
    for (const said of ["mow on 3 December", "release gully 1", "fix it in the morning", "feed every 2 weeks", "check in 3 days"]) expect(hoursInWords(said), said).toBe(false);
  });
});
