import { describe, expect, it } from "vitest";
import { finishJobDraft, withoutNewRates, type DraftFarm, type RawJobDraft } from "./job-draft";
import { MAIN_CATEGORIES } from "./work-types";

const place = (id: string, name: string, group = "Gullies") => ({ id, name, group, subgroup: "", latitude: -41, longitude: 172, hidden: false });
const job = (over: Record<string, unknown>) => ({ id: "x", source: "app", scheduledDates: [], calendarStart: "", assigneeIds: [], ...over });

// Monday 28 December 2026. Kit works Tuesday to Thursday, Lou Monday to Friday.
const farm: DraftFarm = {
  today: "2026-12-28", categories: MAIN_CATEGORIES, workTypes: {}, defaultCategory: "Farm management",
  places: [place("g1", "Gully 1"), place("g2", "Gully 2"), place("old", "Old gully")],
  people: [{ id: "kit", name: "Kit", workDays: [2, 3, 4] }, { id: "lou", name: "Lou", workDays: [1, 2, 3, 4, 5] }],
  tasks: [], rainyDays: [], leave: {},
};
const raw: RawJobDraft = {
  title: "Hand release Gully 1", category: "Gullies & Natives", workType: "Hand release", placeIds: ["g1"], where: "", personIds: ["kit"],
  dates: [], daysNeeded: 1, hoursPerDay: 4, urgency: "Medium", recurrence: "none", steps: ["Take loppers"], notes: "", weatherNeed: "", doBy: "", question: "",
};
const finish = (over: Partial<RawJobDraft> = {}, farmOver: Partial<DraftFarm> = {}, text = "release gully 1 with Kit") => finishJobDraft({ ...raw, ...over }, text, { ...farm, ...farmOver });

describe("filling in a job from one line", () => {
  it("fills in the whole job", () => {
    expect(finish().draft).toMatchObject({
      task: "Hand release Gully 1", group: "Gullies & Natives", workType: "Hand release", placeIds: ["g1"], location: "Gully 1", latitude: -41,
      assigneeIds: ["kit"], assigneeNames: ["Kit"], scheduledDates: ["2026-12-29"], calendarStart: "2026-12-29", estimatedHours: 4, steps: ["Take loppers"],
    });
  });

  it("only uses categories, types, places and people the farm has", () => {
    const { draft } = finish({ category: "Space", workType: "Rockets", placeIds: ["g9", "g2"], personIds: ["nobody"] });
    expect(draft).toMatchObject({ group: "Gullies & Natives", workType: "Hand release", placeIds: ["g2"], assigneeIds: [] });
  });

  describe("hours from earlier jobs", () => {
    const past = (hours: number, title = "Hand release Gully 1", date = "2026-12-15") => ({ title, group: "Gullies & Natives", workType: "Hand release", hours, date });

    it("sets hours and days from the last times the same job was done", () => {
      const alone = finish({}, { past: [past(16)] });
      expect(alone.draft).toMatchObject({ estimatedHours: 8, scheduledDates: ["2026-12-29", "2026-12-30"] });
      expect(alone.checks).toContain("This job took 16 h in total on Tue 15 Dec, so 8 h a day for 2 days is filled in.");
      const together = finish({ personIds: ["kit", "lou"] }, { past: [past(12), past(10, undefined, "2026-12-01"), past(30, undefined, "2026-11-01")] });
      expect(together.draft.estimatedHours).toBe(6);
      expect(together.checks).toContain("This job took 10 to 30 h in total the last 3 times, so 6 h a person is filled in.");
    });

    it("keeps the time the person gave", () => {
      expect(finish({}, { past: [past(16)] }, "release gully 1, 4 hours").draft).toMatchObject({ estimatedHours: 4, scheduledDates: ["2026-12-29"] });
    });

    it("only tells about similar jobs, unless there is no estimate", () => {
      const similar = [past(5, "Hand release Fern Bank"), past(16, "Hand release Long Bank")];
      const found = finish({}, { past: similar });
      expect(found.draft.estimatedHours).toBe(4);
      expect(found.checks).toContain("No hours yet for this job. Similar jobs took 5 to 16 h in total.");
      expect(finish({ hoursPerDay: null }, { past: [similar[0]!] }).draft.estimatedHours).toBe(5);
    });

    it("says when the days asked for are too few", () => {
      expect(finish({ dates: ["2026-12-29"] }, { past: [past(16)] }).checks).toContain("It needs about 2 days.");
    });
  });

  it("keeps a place name it does not know as typed text", () => {
    expect(finish({ placeIds: [], where: "Behind the shed" }).draft).toMatchObject({ placeIds: [], location: "Behind the shed" });
  });

  it("picks the first day that is a work day, dry when needed, free and not on leave", () => {
    expect(finish({ weatherNeed: "dry" }, { rainyDays: ["2026-12-29"] }).draft.scheduledDates).toEqual(["2026-12-30"]);
    expect(finish({}, { leave: { kit: ["2026-12-29"] } }).draft.scheduledDates).toEqual(["2026-12-30"]);
    expect(finish({}, { tasks: [job({ scheduledDates: ["2026-12-29"], assigneeIds: ["kit"], estimatedHours: 6 })] }).draft.scheduledDates).toEqual(["2026-12-30"]);
    // Friday 1 January is a public holiday.
    expect(finish({ personIds: ["lou"] }, { today: "2026-12-31" }).draft.scheduledDates).toEqual(["2027-01-05"]);
  });

  it("spreads a job of several days over the person's work days", () => {
    expect(finish({ daysNeeded: 3 }).draft.scheduledDates).toEqual(["2026-12-29", "2026-12-30", "2026-12-31"]);
  });

  it("leaves the day open when nothing is free before the do by day, and says so", () => {
    const result = finish({ doBy: "2026-12-29", weatherNeed: "dry" }, { rainyDays: ["2026-12-29"] });
    expect(result.draft).toMatchObject({ scheduledDates: [], calendarStart: "", doBy: "2026-12-29" });
    expect(result.checks.join(" ")).toContain("No free day");
  });

  it("keeps a day that was asked for, with what to watch", () => {
    const result = finish({ dates: ["2027-01-01"], weatherNeed: "dry" }, { rainyDays: ["2027-01-01"], leave: { kit: ["2027-01-01"] }, tasks: [job({ task: "Vet visit", fixedDate: true, scheduledDates: ["2027-01-01"] })] });
    expect(result.draft.scheduledDates).toEqual(["2027-01-01"]);
    const checks = result.checks.join(" ");
    for (const words of ["Rain forecast", "New Year's Day", "Kit is on leave", "Vet visit", "Extra day"]) expect(checks).toContain(words);
  });

  it("does not put a job in the past or on a day that is not real", () => {
    const result = finish({ dates: ["2026-12-01", "2027-02-31"] });
    expect(result.draft.scheduledDates).toEqual(["2026-12-29"]);
    expect(result.checks.join(" ")).toContain("in the past");
  });

  it("gives a repeating job one day", () => {
    expect(finish({ recurrence: "weekly", daysNeeded: 3 }).draft).toMatchObject({ recurrence: "weekly", scheduledDates: ["2026-12-29"] });
  });

  it("never adds a rate that was not in the words", () => {
    const result = finish({ steps: ["Fill the tank", "Add 500 ml seaweed per 100 L"], notes: "Wear gloves. Use 2 kg/ha." });
    expect(result.draft).toMatchObject({ steps: ["Fill the tank"], notes: "Wear gloves." });
    expect(result.checks.join(" ")).toContain("left out");
  });

  it("asks one question only when it is allowed to", () => {
    expect(finish({ question: "Which gully?" }).question).toBe("Which gully?");
    expect(finishJobDraft({ ...raw, question: "Which gully?" }, "x", farm, { asked: true }).question).toBe("");
  });

  it("puts a crew member's job on themselves and tells them who checks it", () => {
    const result = finish({ personIds: ["lou"] }, { self: "kit" });
    expect(result.draft.assigneeIds).toEqual(["kit"]);
    expect(result.checks.join(" ")).toContain("Harnold checks it");
  });

  it("says a spray job needs its mix set", () => {
    expect(finish({ category: "Orchards", workType: "Spraying" }).checks.join(" ")).toContain("mix");
  });
});

describe("rates", () => {
  it("stay when they were typed", () => {
    expect(withoutNewRates("Put 2kg on each tree. Water with 10 L.", "give each tree 2 kg")).toEqual({ text: "Put 2kg on each tree.", removed: true });
    expect(withoutNewRates("Take 3 traps and 20 m of rope", "")).toEqual({ text: "Take 3 traps and 20 m of rope", removed: false });
    for (const text of ["Mix two cups of soap", "Add 3 tsp salt", "Add a tablespoon of oil", "Spread 2 tonnes", "Use half a litre", "Put 1 bag on"]) expect(withoutNewRates(text, "")).toEqual({ text: "", removed: true });
    for (const text of ["Take a bucket and a bag", "Wear a T-shirt"]) expect(withoutNewRates(text, "").removed).toBe(false);
    expect(withoutNewRates("Use 200 to 300 g", "300 g").removed).toBe(true);
    expect(withoutNewRates("Use two litres", "2 L each").removed).toBe(false);
    expect(withoutNewRates("Mix at 1:200. Dilute to 0.5%", "")).toEqual({ text: "", removed: true });
  });

  it("never puts an amount or product nobody gave in the title, place or question", () => {
    const products = ["Nordox 75WG", "BioSea Liquid Seaweed", "Lime sulphur"];
    const result = finish({ title: "Spray copper 300 g per 100 L", where: "Shed, 2 bags", placeIds: [], question: "Use 300 g?" }, { products }, "spray copper");
    expect(result).toMatchObject({ question: "", draft: { task: "spray copper", location: "" } });
    expect(result.checks.join(" ")).toContain("left out");
    expect(finish({ title: "Spray Nordox", steps: ["Shake the nordox", "Take lime  sulphur", "Wear gloves"] }, { products }, "spray copper").draft).toMatchObject({ task: "spray copper", steps: ["Wear gloves"] });
    expect(finish({ title: "Spray Nordox 75WG" }, { products }, "spray nordox on the apples").draft.task).toBe("Spray Nordox 75WG");
  });

  it("does not tell other managers who is on leave", () => {
    const checks = finish({ dates: ["2026-12-30"] }, { leave: { kit: ["2026-12-30"] }, privateLeave: true }).checks.join(" ");
    expect(checks).toContain("Kit isn't available");
    expect(checks).not.toContain("leave");
  });
});
