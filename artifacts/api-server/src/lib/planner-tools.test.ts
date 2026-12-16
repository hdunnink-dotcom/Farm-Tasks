import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@workspace/db", () => ({ db: { select: vi.fn() }, farmMembers: {} }));
vi.mock("./internal-auth", () => ({ INTERNAL_AUTH_HEADER: "x-test", internalMemberToken: () => "token" }));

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
});
