import { expect, it } from "vitest";
import { claudeProblem } from "./claude-problem";

it("names an empty Claude account, and calls the rest unreachable", () => {
  const refused = new Error('400 {"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low to access the Anthropic API."}}');
  expect(claudeProblem(refused)).toBe("The bot's Claude account is out of credit");
  expect(claudeProblem(new Error("offline"))).toBe("The bot could not be reached");
  expect(claudeProblem(undefined)).toBe("The bot could not be reached");
});
