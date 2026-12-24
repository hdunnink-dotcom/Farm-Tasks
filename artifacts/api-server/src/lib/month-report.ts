import { NOT_IN_BUDGET } from "@workspace/planner-rules";
import { budgetTotals, invoiceFor, staffFor, type BudgetLine, type InvoiceMatch } from "./budget-rows";
import type { BudgetSheet } from "./budget-sheet";
import { monthDates, type MonthEntry } from "./month-check";

export type ReportRow = { date: string; category: string; activity: string; job: string; hours: number; note: string };
export type ReportPerson = {
  memberId: string;
  /** The name in the budget sheet's staff list, so both always agree. */
  name: string;
  rows: ReportRow[];
  hours: number;
  days: number;
  rate: number | null;
  pay: number | null;
  contractor: boolean;
  email: string;
  invoice: InvoiceMatch | null;
};
export type MonthReport = {
  month: string;
  /** "December 2026" */
  label: string;
  /** "PAY-DEC-2026" */
  reference: string;
  people: ReportPerson[];
  totalPay: number;
  budget: BudgetLine[] | null;
};

export const UNALLOCATED = "No category";
const cents = (amount: number) => Math.round(amount * 100) / 100;

export function monthLabel(month: string): string {
  return new Intl.DateTimeFormat("en-NZ", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(`${monthDates(month)!.from}T00:00:00Z`));
}

export function monthReference(month: string): string {
  return `PAY-${monthLabel(month).slice(0, 3).toUpperCase()}-${month.slice(0, 4)}`;
}

/** A month's timesheets with pay, from the farm hours and the rates in the budget sheet. */
export function buildReport(month: string, entries: MonthEntry[], sheet: Pick<BudgetSheet, "staff" | "top" | "invoices">): MonthReport {
  const byMember = new Map<string, MonthEntry[]>();
  for (const entry of entries) {
    if (NOT_IN_BUDGET.includes(entry.category)) continue;
    byMember.set(entry.memberId, [...byMember.get(entry.memberId) ?? [], entry]);
  }
  const people = [...byMember].map(([memberId, own]): ReportPerson => {
    const staff = staffFor(own[0]!.memberName, sheet.staff);
    const name = staff?.name ?? own[0]!.memberName;
    const rows = own.map((entry) => ({
      date: entry.date, category: entry.category || UNALLOCATED, activity: entry.activity,
      job: entry.taskId.startsWith("other-") ? "" : entry.taskTitle, hours: entry.hours, note: entry.note,
    })).sort((a, b) => a.date.localeCompare(b.date) || a.category.localeCompare(b.category) || a.activity.localeCompare(b.activity));
    const hours = rows.reduce((sum, row) => sum + row.hours, 0);
    const pay = staff?.rate != null ? cents(hours * staff.rate) : null;
    return {
      memberId, name, rows, hours, days: new Set(rows.map((row) => row.date)).size, rate: staff?.rate ?? null, pay,
      contractor: staff?.contractor ?? false, email: staff?.email ?? "",
      invoice: staff?.contractor ? invoiceFor(sheet.invoices, name, month, pay ?? 0) : null,
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
  return {
    month, label: monthLabel(month), reference: monthReference(month), people,
    totalPay: cents(people.reduce((sum, person) => sum + (person.pay ?? 0), 0)), budget: budgetTotals(sheet.top, month),
  };
}

/** Hours and pay per category for one person, by name. */
export function personCategories(person: ReportPerson): Array<{ category: string; hours: number; pay: number | null }> {
  const totals = new Map<string, number>();
  for (const row of person.rows) totals.set(row.category, (totals.get(row.category) ?? 0) + row.hours);
  return [...totals].map(([category, hours]) => ({ category, hours, pay: person.rate === null ? null : cents(hours * person.rate) }))
    .sort((a, b) => a.category.localeCompare(b.category));
}
