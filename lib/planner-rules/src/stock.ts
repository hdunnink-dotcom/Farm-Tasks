import type { SprayUnit } from "./spray";

export type StockUnit = "L" | "kg";

const round = (value: number) => Number(value.toPrecision(6));

/** An amount in the product's stock unit: mL and g convert by 1000; L against kg can't convert. */
export function toStockUnit(amount: number, unit: SprayUnit, stockUnit: StockUnit): number | null {
  if (unit === stockUnit) return amount;
  if (unit === "mL" && stockUnit === "L") return round(amount / 1000);
  if (unit === "g" && stockUnit === "kg") return round(amount / 1000);
  return null;
}

/** What a BioGro record used of each product: the rate per 100 L times all the litres sprayed. */
export function usedFromRecord(record: {
  blocks: Array<{ litres: number }>;
  products: Array<{ productId: string; name: string; amount: number; unit: string }>;
}): Array<{ productId: string; name: string; amount: number; unit: SprayUnit }> {
  const litres = record.blocks.reduce((sum, block) => sum + (Number.isFinite(block.litres) ? block.litres : 0), 0);
  return record.products.map((product) => ({
    productId: product.productId, name: product.name, amount: round((product.amount * litres) / 100), unit: product.unit as SprayUnit,
  }));
}

/** Low when the count is at or under the low level, and both are set. */
export function isLow(onHand: number | null, lowAt: number | null): boolean {
  return onHand !== null && lowAt !== null && onHand <= lowAt;
}

export function formatStock(onHand: number | null, unit: StockUnit): string {
  return onHand === null ? "Not counted" : `${Number(onHand.toFixed(3))} ${unit}`;
}
