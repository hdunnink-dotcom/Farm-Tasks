import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@workspace/integrations-anthropic-ai", () => ({ anthropic: { messages: { create: state.create } }, claudeModel: () => "claude-test" }));
vi.mock("@workspace/db", async (importOriginal) => ({ ...(await importOriginal<typeof import("@workspace/db")>()), db: {} }));

import { knownNumbersOnly, monthFacts, reviewLines, writeReview, type ReviewInput, plannedHours } from "./month-review";

const entry = (over: Record<string, unknown> = {}) => ({
  memberId: "kit", memberName: "Kit Example", taskId: "release", taskTitle: "Hand release Fern gully", location: "Fern gully", date: "2026-12-02", hours: 4,
  category: "Gullies & Natives", activity: "Hand release", note: "", savedOn: "", changed: false, changedByName: "", ...over,
});
const staff = [{ name: "Kit", rate: 10 }, { name: "Lou", rate: 20 }];
const input = (over: Partial<ReviewInput> = {}): ReviewInput => ({
  month: "2026-12", today: "2027-01-02",
  now: [
    entry(), entry({ date: "2026-12-03", hours: 5, note: "Grass is over the guards" }), entry({ memberId: "lou", memberName: "Lou", hours: 3, activity: "Weed control", taskId: "weeds", taskTitle: "Weeds" }),
    entry({ taskId: "prune", taskTitle: "Prune the plums", category: "Orchards", activity: "Pruning", hours: 2 }),
    entry({ taskId: "yurt", taskTitle: "Yurt for a customer", category: "Yurts", activity: "Workshop", hours: 20, note: "Call the customer" }),
  ],
  lastMonth: [entry({ date: "2026-11-05", hours: 10 }), entry({ date: "2026-11-06", hours: 6, category: "Orchards" })],
  lastYear: [],
  jobs: [
    { id: "release", title: "Hand release Fern gully", planned: 4, worked: 9 }, { id: "weeds", title: "Weeds", planned: 2, worked: 3 }, { id: "yurt", title: "Yurt for a customer", planned: 1, worked: 20 },
  ],
  staff, budget: [{ name: "Orchards", budget: 10, actual: 2 }], ...over,
});

describe("the facts of a month", () => {
  it("adds up hours and money per category, biggest first, without yurts", () => {
    const facts = monthFacts(input());
    expect(facts).toMatchObject({ label: "December 2026", finished: true, hours: 14, cost: 170, lastMonth: { label: "November 2026", hours: 16 }, lastYear: null });
    expect(facts.categories).toEqual([
      { name: "Gullies & Natives", hours: 12, cost: 150, types: [{ name: "Hand release", hours: 9 }, { name: "Weed control", hours: 3 }], lastMonth: 10, lastYear: null, budget: null },
      { name: "Orchards", hours: 2, cost: 20, types: [{ name: "Pruning", hours: 2 }], lastMonth: 6, lastYear: null, budget: 10 },
    ]);
    expect(JSON.stringify(facts)).not.toMatch(/yurt|customer/i);
  });

  it("only lists jobs that took a lot longer than planned", () => {
    expect(monthFacts(input()).longer).toEqual([{ title: "Hand release Fern gully", planned: 4, worked: 9 }]);
  });

  it("leaves money out when a rate is missing or the sheet isn't linked", () => {
    expect(monthFacts(input({ staff: [staff[0]!] })).categories.map((item) => item.cost)).toEqual([null, 20]);
    expect(monthFacts(input({ staff: [staff[0]!] })).cost).toBeNull();
    expect(monthFacts(input({ staff: null })).categories[1]!.cost).toBeNull();
  });

  it("names a category that had hours before and none now", () => {
    expect(monthFacts(input({ lastMonth: [entry({ category: "Firewood", hours: 7, date: "2026-11-02" })] })).categories.at(-1)).toMatchObject({ name: "Firewood", hours: 0, lastMonth: 7 });
  });

  it("writes them as plain lines", () => {
    const lines = reviewLines(monthFacts(input()));
    expect(lines[0]).toBe("14 h in December 2026, 2 h less than November 2026.");
    expect(lines[1]).toBe("Gullies & Natives: 12 h, of which Hand release 9 h. 2 h more than last month.");
    expect(lines[2]).toBe("Orchards: 2 h, all Pruning. 4 h less than last month. Budget 10 h.");
    expect(lines).toContain("Hand release Fern gully took 9 h, planned 4 h.");
    expect(lines.join()).not.toMatch(/\$|[–—_]/);
  });

  it("says when the month is still running", () => {
    expect(reviewLines(monthFacts(input({ today: "2026-12-20" })))[0]).toBe("14 h in December 2026 so far. November 2026 had 16 h.");
  });
});

describe("numbers", () => {
  it("drops a sentence with a number that isn't in the facts", () => {
    expect(knownNumbersOnly("Gullies took 12 h. That is 86% of the month. Pruning took 2.0 h. It rained.", "12 h and 2 h")).toBe("Gullies took 12 h. Pruning took 2.0 h. It rained.");
    expect(knownNumbersOnly("It cost $1,250.", "$1250")).toBe("It cost $1,250.");
  });
});

describe("the written summary", () => {
  beforeEach(() => state.create.mockReset());
  const answer = (value: unknown, stop_reason = "end_turn") => state.create.mockResolvedValue({ stop_reason, content: [{ type: "text", text: JSON.stringify(value) }] });

  it("sends totals and notes, never names, rates or yurts", async () => {
    answer({ summary: ["Most time went to the gullies, 12 h."], suggestions: ["Release earlier – before the grass is up."] });
    const review = await writeReview(input({ jobs: [{ id: "release", title: "Release with Lou", planned: 4, worked: 9 }] }));
    expect(review.lines).toContain("Release with Lou took 9 h, planned 4 h.");
    expect(review).toMatchObject({ summary: ["Most time went to the gullies, 12 h."], suggestions: ["Release earlier, before the grass is up."], problem: "" });
    const sent = JSON.stringify(state.create.mock.calls[0]![0]);
    expect(sent).toContain("Grass is over the guards");
    expect(sent).toContain("$150");
    expect(sent).not.toMatch(/Kit|Lou|customer|yurt/i);
  });

  it("keeps the lines when Claude can't be reached or stops early", async () => {
    state.create.mockRejectedValue(new Error("down"));
    expect(await writeReview(input())).toMatchObject({ summary: [], suggestions: [], problem: expect.stringContaining("could not be written") });
    answer({ summary: ["x"], suggestions: [] }, "max_tokens");
    const review = await writeReview(input());
    expect(review.summary).toEqual([]);
    expect(review.lines.length).toBeGreaterThan(2);
  });

  it("doesn't ask Claude about a month without hours", async () => {
    expect(await writeReview(input({ now: [] }))).toMatchObject({ lines: ["No hours in December 2026 yet."], summary: [] });
    expect(state.create).not.toHaveBeenCalled();
  });
});

it("counts the days already worked in what was planned", () => {
  const task = { scheduledDates: ["2026-12-16"], calendarStart: "2026-12-16", estimatedHours: 8, assigneeIds: ["kit"] };
  const day = (date: string) => ({ date, hours: 8 });
  expect(plannedHours(task, [day("2026-12-14"), day("2026-12-15"), day("2026-12-16")])).toBe(24);
  expect(plannedHours({ ...task, assigneeIds: [] }, [])).toBe(8);
});
