import { describe, expect, it } from "vitest";
import { splitAiNotes } from "./ai-notes";

describe("splitAiNotes", () => {
  it("leaves ordinary notes alone", () => {
    expect(splitAiNotes("Bring the loppers.\n\nInstructions:\n- Start at the gate")).toEqual({ notes: "Bring the loppers.\n\nInstructions:\n- Start at the gate", managerNotes: "" });
  });

  it("drops the made-by line and keeps the reasons for managers", () => {
    expect(splitAiNotes("Created by the Claude task planning assistant.\n\nRationale: From the to-do list.\n\n- Take 15 cores\n- Label the bag\n\nAssumptions: Same lab as before"))
      .toEqual({ notes: "- Take 15 cores\n- Label the bag", managerNotes: "Rationale: From the to-do list.\n\nAssumptions: Same lab as before" });
  });

  it("gives crew what to do from a request, once, and managers the rest, once", () => {
    const { notes, managerNotes } = splitAiNotes([
      "**Owner knowledge**", "- Label all valves.", "", "Claude Project context:", "- From the list.", "", "Claude general knowledge:", "- Use tough tags.", "",
      "Assumptions:", "- All valves can be reached.", "", "Instructions:", "- Walk the lines.", "",
      "Owner knowledge:", "Label all valves", "Claude Project context:", "The list", "Assumptions:", "Same again", "Clarification needed: Which gully?", "", "Assumptions: Same again",
    ].join("\n"));
    expect(notes).toBe("- Label all valves.\n\nInstructions:\n- Walk the lines.");
    expect(managerNotes).toBe("Claude Project context:\n- From the list.\n\nClaude general knowledge:\n- Use tough tags.\n\nAssumptions:\n- All valves can be reached.\n\nClarification needed: Which gully?");
  });

  it("keeps the owner's facts with the reasons when the steps are already written out", () => {
    expect(splitAiNotes("Walk the lines.\n\nOwner knowledge:\nLabel all valves")).toEqual({ notes: "Walk the lines.", managerNotes: "Owner knowledge:\nLabel all valves" });
    expect(splitAiNotes("Owner knowledge:\nNone stated.")).toEqual({ notes: "", managerNotes: "Owner knowledge:\nNone stated." });
  });
});
