/** pH of what goes in the tank: reading and writing it, and the clashes it gives. */

export type PhRange = { phLow: number | null; phHigh: number | null };

/** At or above this a product makes the tank strongly alkaline (lime sulphur, K-humate). */
const STRONGLY_ALKALINE = 10;
/** At or below this a product is acid all the way through its range. K-humate drops out under pH 6. */
const ACID = 6;

/** "pH 3.5 to 4.5", "pH 11.4", or nothing when it is not known. */
export function formatPh(low: number | null | undefined, high: number | null | undefined): string {
  const from = low ?? high;
  if (from === null || from === undefined) return "";
  const to = high ?? from;
  return from === to ? `pH ${from}` : `pH ${from} to ${to}`;
}

/** Reads "3.5 to 4.5" or "7". Anything that is not a pH gives nothing. */
export function parsePh(text: string): PhRange {
  const numbers = (text.replace(/,/g, ".").match(/\d+(?:\.\d+)?/g) ?? []).map(Number).filter((value) => value <= 14).slice(0, 2);
  if (!numbers.length) return { phLow: null, phHigh: null };
  return { phLow: Math.min(...numbers), phHigh: Math.max(...numbers) };
}

export const isStronglyAlkaline = (item: Partial<PhRange>) => item.phLow != null && item.phLow >= STRONGLY_ALKALINE;
export const isAcid = (item: Partial<PhRange>) => item.phHigh != null && item.phHigh <= ACID;
