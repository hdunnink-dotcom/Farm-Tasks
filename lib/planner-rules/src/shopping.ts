const INPUT = /\b(fertili[sz]er|lime|dolomite|gypsum|sulphur|seaweed|kelp|fish (emulsion|hydrolysate)|humate|boron|ulexite|(copper|magnesium|manganese|zinc) sulphate|compost|manure|blood and bone|potting mix|inoculant|seeds?|seedlings?|herbicide|fungicide|insecticide|pesticide|weed ?killer|roundup|glyphosate|neem|(copper|weed|bug|spray) (spray|oil))\b/i;
const HARDWARE = /\b(trays?|spreader|bins?|bags?|labels?|nozzles?|hose|gun)\b/i;

/** Whether a typed name sounds like something that goes on the land or the trees, so BioGro has a say. */
export function maybeInput(name: string): boolean {
  return INPUT.test(name) && !HARDWARE.test(name);
}

/** The day it is needed by: the one typed in, or else the job's next day (its last one when it has passed). */
export function neededDay(neededBy: string, jobDates: string[], today: string): string {
  if (neededBy) return neededBy;
  const days = [...jobDates].sort();
  return days.find((day) => day >= today) ?? days.at(-1) ?? "";
}
