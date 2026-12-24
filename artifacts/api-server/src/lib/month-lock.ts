import { and, eq, gte, isNotNull, lte, sql } from "drizzle-orm";
import { db, farmMonths } from "@workspace/db";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Hours and leave in an approved month are fixed. */
export class MonthApprovedError extends Error {
  constructor(month: string) {
    const label = new Intl.DateTimeFormat("en-NZ", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(`${month}-01T00:00:00Z`));
    super(`${label} is approved, so its hours are fixed. Harnold can open it again.`);
    this.name = "MonthApprovedError";
  }
}

const lockKey = (month: string) => sql`hashtext(${`farm-month-${month}`})`;

/** Stops a change in an approved month, and holds an approval back until the change is saved. */
export async function assertMonthOpen(tx: Tx, date: string): Promise<void> {
  const month = date.slice(0, 7);
  await tx.execute(sql`select pg_advisory_xact_lock_shared(${lockKey(month)})`);
  const [row] = await tx.select({ approvedAt: farmMonths.approvedAt }).from(farmMonths).where(eq(farmMonths.month, month));
  if (row?.approvedAt) throw new MonthApprovedError(month);
}

/** Waits for changes being saved, then keeps new ones out until the approval is done. */
export async function lockMonth(tx: Tx, month: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(${lockKey(month)})`);
}

export async function approvedMonths(from: string, to: string): Promise<Set<string>> {
  const rows = await db.select({ month: farmMonths.month }).from(farmMonths)
    .where(and(gte(farmMonths.month, from.slice(0, 7)), lte(farmMonths.month, to.slice(0, 7)), isNotNull(farmMonths.approvedAt)));
  return new Set(rows.map((row) => row.month));
}
