import { describe, expect, it } from "vitest";
import { formatStock, isLow, toStockUnit, usedFromRecord } from "./stock";

describe("stock maths", () => {
  it("converts mix units to the stock unit", () => {
    expect(toStockUnit(250, "g", "kg")).toBe(0.25);
    expect(toStockUnit(500, "mL", "L")).toBe(0.5);
    expect(toStockUnit(3, "kg", "kg")).toBe(3);
    expect(toStockUnit(2, "L", "kg")).toBeNull();
  });

  it("totals what a record used over all its blocks", () => {
    const used = usedFromRecord({
      blocks: [{ litres: 150 }, { litres: 50 }],
      products: [{ productId: "s1", name: "Sea tonic", amount: 2, unit: "L" }, { productId: "s6", name: "Borozinc", amount: 210, unit: "g" }],
    });
    expect(used).toEqual([
      { productId: "s1", name: "Sea tonic", amount: 4, unit: "L" },
      { productId: "s6", name: "Borozinc", amount: 420, unit: "g" },
    ]);
  });

  it("is low only when both the count and the low level are set", () => {
    expect(isLow(5, 5)).toBe(true);
    expect(isLow(6, 5)).toBe(false);
    expect(isLow(5, null)).toBe(false);
    expect(isLow(null, 5)).toBe(false);
  });

  it("shows a count with its unit", () => {
    expect(formatStock(12.5, "L")).toBe("12.5 L");
    expect(formatStock(0.333333, "kg")).toBe("0.333 kg");
    expect(formatStock(1234.5, "kg")).toBe("1234.5 kg");
    expect(formatStock(null, "kg")).toBe("Not counted");
  });
});
