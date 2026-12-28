import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DraftFarm } from "@workspace/planner-rules";
import { MAIN_CATEGORIES } from "@workspace/planner-rules";

const state = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@workspace/db", () => ({ db: {}, farmLeaveDays: {}, farmMembers: {} }));
vi.mock("@workspace/integrations-anthropic-ai", () => ({ anthropic: { messages: { create: state.create } }, claudeModel: () => "test-model" }));
vi.mock("./farm-sheet", () => ({ listSheetTasks: vi.fn() }));
vi.mock("./spray-store", () => ({ getProducts: vi.fn() }));
vi.mock("./places", () => ({ listPlaces: vi.fn() }));
vi.mock("./farm-settings", () => ({ getFarmSettings: vi.fn() }));
vi.mock("./weather-forecast", () => ({ getCrewPlanWeather: vi.fn() }));

import { draftJob } from "./job-draft";

const farm: DraftFarm = {
  today: "2026-12-28", categories: MAIN_CATEGORIES, workTypes: {}, defaultCategory: "Farm management",
  places: [{ id: "g1", name: "Gully 1", group: "Gullies", subgroup: "", latitude: null, longitude: null, hidden: false }, { id: "h1", name: "Hidden spot", group: "Other", subgroup: "", latitude: null, longitude: null, hidden: true }],
  people: [{ id: "user_kit", name: "Kit", workDays: [2, 3, 4] }],
  tasks: [{ id: "t", task: "Reply to a customer", source: "", scheduledDates: ["2026-12-29"], calendarStart: "", assigneeIds: ["user_kit"], estimatedHours: 2 }],
  rainyDays: [], leave: {},
};
const answer = {
  title: "Hand release Gully 1", category: "Gullies & Natives", workType: "Hand release", placeIds: ["g1"], where: "", people: ["p1"], dates: [], daysNeeded: 1,
  hoursPerDay: 4, urgency: "Medium", recurrence: "none", steps: [], notes: "", weatherNeed: "", doBy: "", question: "How much of the gully?",
};
const reply = (value: unknown, stop_reason = "end_turn") => ({ stop_reason, content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }] });

beforeEach(() => { state.create.mockReset(); });

describe("filling in a job", () => {
  it("reads the line with Claude and checks it with the farm's rules", async () => {
    state.create.mockResolvedValue(reply(answer));
    const result = await draftJob("release gully 1 with Kit", farm);
    expect(result).toMatchObject({ filledBy: "claude", question: "How much of the gully?", draft: { placeIds: ["g1"], assigneeIds: ["user_kit"], scheduledDates: ["2026-12-29"] } });
  });

  it("sends names and places, but no other jobs, ids of people or hidden places", async () => {
    state.create.mockResolvedValue(reply(answer));
    await draftJob("release gully 1", { ...farm, past: [{ title: "Reply to a customer", group: "Others", workType: "", hours: 1, date: "2026-12-01" }] });
    const sent = JSON.stringify(state.create.mock.calls[0]![0]);
    expect(sent).toContain("Gully 1");
    expect(sent).toContain("p1 = Kit");
    for (const word of ["user_kit", "customer", "Hidden spot"]) expect(sent).not.toContain(word);
  });

  it("gives the answer along and then asks nothing more", async () => {
    state.create.mockResolvedValue(reply(answer));
    const result = await draftJob("release a gully", farm, { question: "Which gully?", answer: "Gully 1" });
    expect(JSON.stringify(state.create.mock.calls[0]![0])).toContain("Which gully?");
    expect(result.question).toBe("");
  });

  it("says so when the Claude account is out of credit", async () => {
    state.create.mockRejectedValueOnce(new Error('400 {"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low to access the Anthropic API."}}'));
    expect((await draftJob("Fix the gate", farm)).checks[0]).toBe("The bot's Claude account is out of credit, so only the title, place and type of work are filled in. Pick a day.");
    state.create.mockRejectedValueOnce(new Error("offline"));
    expect((await draftJob("Fix the gate", farm)).checks[0]).toContain("could not be reached");
  });

  it("still fills in what the words show when Claude can't help", async () => {
    state.create.mockRejectedValueOnce(new Error("offline"));
    const result = await draftJob("Fix the gate", farm);
    expect(result).toMatchObject({ filledBy: "words", question: "", draft: { task: "Fix the gate", group: "Property & Grounds", workType: "Fence repair", urgency: "Medium", scheduledDates: [] } });
    expect(result.checks[0]).toContain("Pick a day");
    for (const bad of [reply("{\"title\":"), reply({ title: 3 }), reply(answer, "max_tokens"), reply(answer, "refusal")]) {
      state.create.mockResolvedValueOnce(bad);
      expect((await draftJob("Fix the gate", farm)).filledBy).toBe("words");
    }
  });

  it("finds a place named in the words without Claude", async () => {
    state.create.mockRejectedValue(new Error("offline"));
    expect((await draftJob("Check traps in gully 1", farm)).draft).toMatchObject({ placeIds: ["g1"], location: "Gully 1" });
  });
});
