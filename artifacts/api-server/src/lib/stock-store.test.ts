import { describe, expect, it } from "vitest";
import { appendNote, arrivedOnHand, needsCountFlag, nextOnHand } from "./stock-store";

describe("stock maths", () => {
  it("takes off down to 0 and leaves an uncounted product uncounted", () => {
    expect(nextOnHand(5, -2)).toBe(3);
    expect(nextOnHand(1.5, -4)).toBe(0);
    expect(nextOnHand(null, -1)).toBeNull();
  });

  it("adds an order that arrived, or sets the count when it was never counted", () => {
    expect(arrivedOnHand(2, 10)).toBe(12);
    expect(arrivedOnHand(null, 10)).toBe(10);
    expect(arrivedOnHand(2, null)).toBe(2);
    expect(arrivedOnHand(null, null)).toBeNull();
  });

  it("adds a second note to the first and keeps 300 characters", () => {
    expect(appendNote("", "Last bag")).toBe("Last bag");
    expect(appendNote("Last bag", "Half a bag left")).toBe("Last bag / Half a bag left");
    expect(appendNote("Last bag", "")).toBe("Last bag");
    expect(appendNote("a".repeat(295), "more words")).toHaveLength(300);
  });

  it("puts a low count on the To order list unless it is already there", () => {
    expect(needsCountFlag(1, 2, false)).toBe(true);
    expect(needsCountFlag(2, 2, false)).toBe(true);
    expect(needsCountFlag(1, 2, true)).toBe(false);
    expect(needsCountFlag(3, 2, false)).toBe(false);
    expect(needsCountFlag(null, 2, false)).toBe(false);
  });
});
