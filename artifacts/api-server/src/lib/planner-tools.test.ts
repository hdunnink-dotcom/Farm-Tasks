import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const members = [{ clerkId: "harnold", displayName: "Harnold", role: "master", status: "active" }, { clerkId: "kit", displayName: "Kit", role: "worker", status: "active" }];
vi.mock("@workspace/db", () => ({ db: { select: vi.fn(() => ({ from: async () => members })) }, farmMembers: {} }));
const past = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock("./past-hours", () => ({ loadPastJobs: past.load }));
vi.mock("./internal-auth", () => ({ INTERNAL_AUTH_HEADER: "x-test", internalMemberToken: () => "token" }));

const places = vi.hoisted(() => {
  const place = (id: string, name: string, subgroup = "", hidden = false) => ({ id, name, group: "Gullies", subgroup, latitude: -41, longitude: 172, hidden });
  return [place("g1", "Fern gully"), place("a", "Row 1", "2025"), place("b", "Row 1", "2026"), place("old", "Old gully", "", true)];
});
vi.mock("./places", () => ({ listPlaces: async () => places }));

import { callPlannerTool } from "./planner-tools";

const fetchMock = vi.fn();

describe("planner tools and the planner fields", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("passes do-by, hours, fixed date and weather to a new task and shows them back", async () => {
    const created = {
      id: "t1", task: "Spray copper", group: "Orchards", urgency: "Medium", done: false, scheduledDates: ["2027-01-05"],
      doBy: "2027-01-08", estimatedHours: 3, fixedDate: true, weatherNeed: "calm", notes: "",
    };
    fetchMock.mockResolvedValue(new Response(JSON.stringify(created), { status: 201 }));

    const result = await callPlannerTool("harnold", "farm_create_task", {
      task: "Spray copper", dates: ["2027-01-05"], doBy: "2027-01-08", estimatedHours: 3, fixedDate: true, weatherNeed: "calm",
    });

    const sent = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(sent).toMatchObject({ doBy: "2027-01-08", estimatedHours: 3, fixedDate: true, weatherNeed: "calm" });
    expect(JSON.parse(result.text).created).toMatchObject({ doBy: "2027-01-08", estimatedHours: 3, fixedDate: true, weatherNeed: "calm" });
  });

  it("can clear hours with null", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ tasks: [{ id: "t1", task: "Mulch", subtasks: [], estimatedHours: 3 }] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "t1", task: "Mulch", estimatedHours: null }), { status: 200 }));

    await callPlannerTool("harnold", "farm_update_task", { taskId: "t1", estimatedHours: null });

    const sent = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body));
    expect(sent).toHaveProperty("estimatedHours", null);
  });

  it("puts a job on the farm's own places by name", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ id: "t1", task: "Release" }), { status: 201 }));
    await callPlannerTool("harnold", "farm_create_task", { task: "Release", places: ["fern  Gully", "b"] });
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({ placeIds: ["g1", "b"], location: "Fern gully, Row 1", latitude: -41 });
  });

  it("asks which place when a name is not clear, and saves nothing", async () => {
    for (const [name, words] of [["Row 1", "more than one place"], ["Old gully", "No place called"], ["fern", "Fern gully"]]) {
      const result = await callPlannerTool("harnold", "farm_create_task", { task: "Release", places: [name] });
      expect(result.isError).toBe(true);
      expect(result.text).toContain(words);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("lists places without hidden ones", async () => {
    expect(JSON.parse((await callPlannerTool("harnold", "farm_list_places", { search: "gully" })).text)).toEqual([{ id: "g1", name: "Fern gully", group: "Gullies" }]);
  });

  it("shows the crew's notes on a job", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ tasks: [{ id: "t1", task: "Mow", placeIds: ["g1"], crewNotes: [{ memberName: "Kit", text: "Gate is broken", createdAt: "2026-12-20T01:00:00Z" }] }] }), { status: 200 }));
    expect(JSON.parse((await callPlannerTool("harnold", "farm_get_task", { taskId: "t1" })).text)).toMatchObject({ placeIds: ["g1"], crewNotes: ["Kit, 2026-12-20: Gate is broken"] });
  });

  it("lists the shopping without empty fields", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ canShop: true, shops: ["Hardware"], items: [{ id: "s1", name: "Nails", amount: "", shop: "Hardware", by: "2027-01-08", note: "", status: "needed", checkPortal: true, taskId: "t1", taskName: "Fix the gate", addedByName: "Kit" }] }), { status: 200 }));
    expect(JSON.parse((await callPlannerTool("harnold", "farm_list_shopping", {})).text)).toEqual({
      shops: ["Hardware"], items: [{ id: "s1", name: "Nails", shop: "Hardware", neededBy: "2027-01-08", status: "needed", checkPortal: true, taskId: "t1", job: "Fix the gate", addedBy: "Kit" }],
    });
  });

  it("adds to the shopping list, the same request only once", async () => {
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ id: "claude-r1", name: "Rope", status: "needed", addedByName: "Kit" }), { status: 200 }));
    await callPlannerTool("harnold", "farm_add_shopping", { name: "Rope", amount: "20 m", shop: "Hardware", neededBy: "2027-01-08", taskId: "t1", requestId: "r1" });
    expect(fetchMock.mock.calls[0]?.[0]).toMatch(/\/api\/shopping$/);
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({ id: "claude-r1", name: "Rope", amount: "20 m", shop: "Hardware", neededBy: "2027-01-08", taskId: "t1" });
    expect((await callPlannerTool("harnold", "farm_add_shopping", {})).isError).toBe(true);
  });

  it("ticks something off the shopping list, and passes on a refusal", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 })).mockResolvedValueOnce(new Response(JSON.stringify({ error: "That is no longer on the shopping list." }), { status: 410 }));
    const done = await callPlannerTool("harnold", "farm_mark_shopping", { itemId: "s 1", status: "bought", stockAmount: 5 });
    expect(done.isError).toBeUndefined();
    expect(fetchMock.mock.calls[0]?.[0]).toMatch(/\/api\/shopping\/s%201\/mark$/);
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({ status: "bought", stockAmount: 5 });
    expect(await callPlannerTool("harnold", "farm_mark_shopping", { itemId: "s1", status: "bought" })).toEqual({ isError: true, text: "That is no longer on the shopping list." });
  });
});

describe("how long earlier jobs took", () => {
  const tasks = [
    { id: "a", task: "Hand release Fern gully", group: "Gullies & Natives", workType: "Hand release", done: true },
    { id: "b", task: "Mow Top field", group: "Property & Grounds", workType: "Mowing", done: true },
  ];
  beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); fetchMock.mockImplementation(async () => new Response(JSON.stringify({ tasks }), { status: 200 })); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("lists finished jobs like the one asked for, with everyone's hours added up", async () => {
    past.load.mockResolvedValue([
      { title: "Mow Top field", group: "Property & Grounds", workType: "Mowing", hours: 3, date: "2026-12-02" },
      { title: "Hand release Fern gully", group: "Gullies & Natives", workType: "Hand release", hours: 16, date: "2026-12-01" },
    ]);
    const result = JSON.parse((await callPlannerTool("harnold", "farm_past_hours", { search: "release the gully" })).text);
    expect(result.jobs).toEqual([{ task: "Hand release Fern gully", workType: "Hand release", totalHours: 16, lastDay: "2026-12-01" }]);
    expect(past.load).toHaveBeenCalledWith(expect.anything(), undefined);
  });

  it("gives crew only their own, and says when there is nothing", async () => {
    past.load.mockResolvedValue([]);
    const result = JSON.parse((await callPlannerTool("kit", "farm_past_hours", { search: "mow" })).text);
    expect(past.load).toHaveBeenCalledWith(expect.anything(), "kit");
    expect(result.note).toContain("No hours");
  });
});
