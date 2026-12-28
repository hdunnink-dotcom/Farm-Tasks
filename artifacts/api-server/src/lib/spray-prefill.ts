import type { SprayReason } from "@workspace/db";
import type { SprayRecordLike } from "./spray-records";

/** What the farm knows about a block. The row "any" holds the reasons that go for every block. */
export type BlockFacts = {
  placeId: string; crop: string; areaHa: number | null; trees: string; name: string; words: string[]; reasons: SprayReason[];
};
type Block = SprayRecordLike["blocks"][number];
type RecordParts = Pick<SprayRecordLike, "id" | "taskTitle" | "blocks" | "products">;
type SentRecord = RecordParts & Pick<SprayRecordLike, "target" | "justification">;
type Prefill = {
  blocks: Array<{ name: string; crop: string; areaHa: number | null; trees: string }>;
  target: string; justification: string;
};

const ANY = "any";
const TARGET_MAX = 300;
const JUSTIFICATION_MAX = 600;
const wordsOf = (text: string) => new Set(text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean));

/** The block's own row, or for a block that is not on the map the rows whose words are in its name. */
function factsFor(block: Block, facts: BlockFacts[]): BlockFacts[] {
  if (block.placeId) return facts.filter((fact) => fact.placeId === block.placeId);
  const named = wordsOf(block.name);
  return facts.filter((fact) => fact.words.some((word) => named.has(word.toLowerCase())) || (fact.name !== "" && fact.name === block.name.trim()));
}

const unique = (values: string[]) => [...new Set(values.map((value) => value.trim()).filter(Boolean))];

/** Joins whole phrases, and leaves out what no longer fits. */
function joinUpTo(phrases: string[], separator: string, max: number): string {
  let text = "";
  for (const phrase of phrases) {
    const next = text ? `${text}${separator}${phrase}` : phrase;
    if (next.length <= max) text = next;
  }
  return text;
}

/** The same products on the same blocks, whatever their order. */
function mixKey(record: RecordParts, facts: BlockFacts[]): string {
  const blocks = record.blocks.map((block) => block.placeId || factsFor(block, facts).map((fact) => fact.placeId).join("+") || block.name.trim().toLowerCase());
  const products = record.products.map((product) => product.productId || product.name.trim().toLowerCase());
  return JSON.stringify([blocks.sort(), products.sort()]);
}

/**
 * What the app already knows for a record, for Harnold to check. Target and justification are
 * the ones Harnold last sent for the same mix on the same blocks, else the reasons kept
 * with the blocks. Anything it does not know stays empty.
 */
export function prefillRecord(record: RecordParts, facts: BlockFacts[], sent: SentRecord[]): Prefill {
  const found = record.blocks.map((block) => factsFor(block, facts));
  const blocks = found.map((rows, index) => ({
    name: record.blocks[index].placeId ? "" : unique(rows.map((row) => row.name)).join(" + "),
    crop: unique(rows.map((row) => row.crop)).join(" / "),
    areaHa: rows.length && rows.every((row) => row.areaHa !== null) ? Number(rows.reduce((sum, row) => sum + (row.areaHa ?? 0), 0).toFixed(4)) : null,
    trees: unique(rows.map((row) => row.trees)).join(" + "),
  }));

  const key = mixKey(record, facts);
  const last = sent.find((item) => item.id !== record.id && item.target.trim() && mixKey(item, facts) === key);
  if (last) return { blocks, target: last.target, justification: last.justification };

  const general = facts.filter((fact) => fact.placeId === ANY);
  const reasons = record.products.flatMap(({ productId }) => {
    const about = (rows: BlockFacts[]) => rows.flatMap((row) => row.reasons).filter((reason) => reason.productIds.includes(productId));
    const own = about(found.flat());
    return own.length ? own : about(general);
  });
  return {
    blocks,
    target: joinUpTo(unique(reasons.map((reason) => reason.target)), "; ", TARGET_MAX),
    justification: joinUpTo(unique(reasons.map((reason) => reason.reason.trim().replace(/\.$/, ""))), ". ", JUSTIFICATION_MAX),
  };
}
