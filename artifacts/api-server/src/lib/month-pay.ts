import type { MonthSent } from "@workspace/db";
import { budgetYear, monthHoursByName, monthRows, staffFor, unmappedCategories, type StaffRow } from "./budget-rows";
import { readBudgetSheet, writeLabour, writeMonth, type BudgetSheet } from "./budget-sheet";
import { canSendMail, sendFarmMail, type FarmMail, type MailFile } from "./farm-mail";
import { findDriveFile } from "./google-drive-storage";
import { compareHours, type MonthCompareValue } from "./compare-hours";
import { logger } from "./logger";
import { monthDates, type MonthEntry } from "./month-check";
import { summaryPdf, timesheetPdf } from "./month-pdf";
import { buildReport, monthLabel, type MonthReport, type ReportPerson } from "./month-report";
import {
  claimSending, getMonth, getPaySettings, listApprovedMonths, listLeave, markSheetWritten, monthEntries, recordSent, releaseSending,
  type LeaveDayRecord, type PaySettingsValue,
} from "./months";
import { smartlyCsv, type SmartlyFile } from "./smartly";

/** Something Harnold can put right; the text is shown as it is. */
export class MonthProblem extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MonthProblem";
  }
}

const NOT_APPROVED = "Approve the month first.";
const JIBBLE = "Jibble still fills the budget sheet. Change that in Settings when Jibble is off.";
const noEmail = (name: string) => `${name} has no email address in the Assumptions tab.`;

type Loaded = { settings: PaySettingsValue; sheet: BudgetSheet; entries: MonthEntry[]; leave: LeaveDayRecord[]; report: MonthReport; smartly: SmartlyFile };

async function linkedSettings(): Promise<PaySettingsValue> {
  const settings = await getPaySettings();
  if (!settings.budgetSheetId) throw new MonthProblem("Link the budget sheet in Settings first.");
  return settings;
}

/** Rates and addresses are read here each time and never saved. */
async function loadMonth(month: string): Promise<Loaded> {
  const settings = await linkedSettings();
  const { from, to } = monthDates(month)!;
  const [sheet, { entries }, leave] = await Promise.all([readBudgetSheet(settings.budgetSheetId), monthEntries(from, to), listLeave(from, to)]);
  return {
    settings, sheet, entries, leave, report: buildReport(month, entries, sheet),
    smartly: smartlyCsv({ entries, leave, employeeCodes: settings.employeeCodes, departments: settings.departments }),
  };
}

const sharedLine = (name: string) => `Two people use the line ${name} in the Assumptions tab, so their pay and email can't be told apart. Give each their full name there.`;
const sharedNames = (report: MonthReport) => [...new Set(report.people.map((person) => person.name).filter((name, index, all) => all.indexOf(name) !== index))];
const names = (people: Array<{ name: string }>) => people.map((person) => person.name).join(" and ");
const recipients = (staff: StaffRow[]) => staff.filter((row) => row.email).map(({ name, email }) => ({ name, email }));

export type MonthPayValue = {
  people: Array<Omit<ReportPerson, "rows"> & { sheetHours: number }>;
  totalPay: number;
  sheetOnly: Array<{ name: string; hours: number }>;
  summaryTo: Array<{ name: string; email: string }>;
  smartlyTo: Array<{ name: string; email: string }>;
  smartly: Array<{ name: string; hours: number; days: number; leaveHours: number }>;
  warnings: string[];
  canSend: boolean;
};

export async function monthPay(month: string): Promise<MonthPayValue> {
  const { settings, sheet, entries, leave, report, smartly } = await loadMonth(month);
  const canSend = await canSendMail();
  const inSheet = monthHoursByName(sheet.hours, month, sheet.staff);
  const people = report.people.map(({ rows: _rows, ...person }) => ({ ...person, sheetHours: inSheet.get(person.name) ?? 0 }));
  const known = new Set(people.map((person) => person.name));
  const summaryTo = recipients(sheet.staff.filter((row) => row.getsSummary));
  const smartlyTo = recipients(sheet.staff.filter((row) => row.getsSmartly));
  const employees = Object.keys(settings.employeeCodes);
  const nameOf = (memberId: string) => {
    const name = entries.find((entry) => entry.memberId === memberId)?.memberName ?? leave.find((day) => day.memberId === memberId)?.memberName ?? "";
    return staffFor(name, sheet.staff)?.name ?? name;
  };
  const warnings = [
    ...sharedNames(report).map(sharedLine),
    ...people.flatMap((person) => person.rate === null
      ? [`${person.name} has no rate in the Assumptions tab, so there is no pay for ${person.hours} h.`]
      : person.email ? [] : [noEmail(person.name)]),
    ...unmappedCategories(report.people.flatMap((person) => person.rows.map((row) => row.category)), sheet.categories)
      .map((name) => `${name} isn't in the budget sheet's category list, so its hours land under Unmapped there.`),
    ...(report.budget ? [] : [`The budget sheet is set to another budget year, so the summary has no budget table for ${report.label}. Change the start date at the top of Actuals vs Budget.`]),
    ...(summaryTo.length ? [] : ["Nobody gets the summary yet. In the Assumptions tab, add the person under the staff list with an email, no rate, and \"month summary\" in the notes."]),
    ...(employees.length && !smartlyTo.length ? ["Nobody gets the Smartly file yet. Add \"Smartly\" to that person's notes in the Assumptions tab."] : []),
    ...(smartly.noDepartment.length ? [`No Smartly department for ${smartly.noDepartment.join(", ")}. Add it in Settings.`] : []),
  ];
  return {
    people, totalPay: report.totalPay, canSend, summaryTo, smartlyTo, warnings,
    sheetOnly: [...inSheet].filter(([name]) => !known.has(name)).map(([name, hours]) => ({ name, hours })),
    smartly: employees.map((memberId) => {
      const total = smartly.totals.find((item) => item.memberId === memberId);
      return { name: nameOf(memberId), hours: total?.hours ?? 0, days: total?.days ?? 0, leaveHours: leave.filter((day) => day.memberId === memberId).reduce((sum, day) => sum + day.hours, 0) };
    }).filter((line) => line.hours || line.leaveHours),
  };
}

/** The app beside the sheet while Jibble still fills it. */
export async function monthCompare(month: string): Promise<MonthCompareValue> {
  const settings = await linkedSettings();
  const { from, to } = monthDates(month)!;
  const [sheet, { entries }] = await Promise.all([readBudgetSheet(settings.budgetSheetId), monthEntries(from, to)]);
  return compareHours(month, entries.map((entry) => ({ ...entry, name: entry.memberName })), sheet.hours, sheet.staff);
}

/** Writes an approved month's hours, and the budget year's own labour, to the budget sheet. */
export async function writeMonthToSheet(month: string): Promise<string[]> {
  const settings = await linkedSettings();
  if (!settings.writesToSheet) throw new MonthProblem(JIBBLE);
  if (!(await getMonth(month))?.approvedAt) throw new MonthProblem(NOT_APPROVED);
  const year = budgetYear(month);
  const approved = await listApprovedMonths(`${year}-03-01`, `${year + 1}-02-28`);
  const [sheet, { entries }] = await Promise.all([
    readBudgetSheet(settings.budgetSheetId), monthEntries(`${approved[0]}-01`, monthDates(approved.at(-1)!)!.to),
  ]);
  const staffName = (name: string) => staffFor(name, sheet.staff)?.name ?? name;
  const named = entries.map((entry) => ({ ...entry, name: staffName(entry.memberName) }));
  await writeMonth(settings.budgetSheetId, month, monthRows(named.filter((entry) => entry.date.startsWith(month))));
  await markSheetWritten(month);
  const messages = [`${monthLabel(month)} is in the budget sheet.`];
  try {
    const labour = await writeLabour(settings.budgetSheetId, year, named.filter((entry) => approved.includes(entry.date.slice(0, 7))).map((entry) => {
      const rate = staffFor(entry.memberName, sheet.staff)?.rate ?? null;
      return { category: entry.category, activity: entry.activity, hours: entry.hours, cost: rate === null ? null : entry.hours * rate };
    }));
    if (!labour) messages.push(`Own labour per project is not filled in: Projects ${year} needs the columns "Own labour hours" and "Own labour cost" in its header row.`);
    else if (labour.noLine.length) messages.push(`No line on Projects ${year} for: ${labour.noLine.join(", ")}.`);
  } catch (err) {
    logger.warn({ err, month }, "Could not write own labour to the projects tab");
    messages.push("Own labour per project could not be written. Write the month again to retry.");
  }
  return messages;
}

const PDF = "application/pdf";

async function buildFile(loaded: Loaded, month: string, file: string, preparedOn: string): Promise<MailFile | null> {
  const label = monthLabel(month);
  if (file === "summary") return { name: `Payroll summary ${label}.pdf`, type: PDF, content: await summaryPdf(loaded.report, preparedOn) };
  if (file === "smartly") return { name: `Smartly ${label}.csv`, type: "text/csv", content: Buffer.from(loaded.smartly.csv, "utf8") };
  const person = file.startsWith("timesheet-") ? loaded.report.people.find((item) => item.memberId === file.slice("timesheet-".length)) : undefined;
  return person ? { name: `Timesheet ${person.name} ${label}.pdf`, type: PDF, content: await timesheetPdf(loaded.report, person) } : null;
}

/** One file as it would be sent: "summary", "smartly" or "timesheet-" and a member id. */
export async function monthFile(month: string, file: string, preparedOn: string): Promise<MailFile | null> {
  if (file !== "summary" && file !== "smartly" && !file.startsWith("timesheet-")) return null;
  return buildFile(await loadMonth(month), month, file, preparedOn);
}

/** `sentBefore` is how many emails the screen knew of, so a second tap after a lost connection sends nothing twice. */
export type SendChoice = { timesheets: string[]; summary: boolean; smartly: boolean; sentBefore: number };

/** Emails the chosen files. Each is sent on its own, so one that fails doesn't stop the rest. */
export async function sendMonth(month: string, choice: SendChoice, preparedOn: string): Promise<{ sent: string[]; problems: string[] }> {
  const settings = await linkedSettings();
  if (!settings.writesToSheet) throw new MonthProblem(JIBBLE);
  const state = await getMonth(month);
  if (!state?.approvedAt) throw new MonthProblem(NOT_APPROVED);
  if (!state.sheetWrittenAt) throw new MonthProblem("The hours aren't in the budget sheet yet. Write them there first.");
  if (!await canSendMail()) throw new MonthProblem("The app may not send email yet. Reconnect Google in Settings first.");
  if (!await claimSending(month)) throw new MonthProblem("This month is being sent already. Give it a minute.");
  const sent: string[] = [];
  const problems: string[] = [];
  try {
    // Read again now nobody else can be sending.
    if (((await getMonth(month))?.sent.length ?? 0) !== choice.sentBefore) throw new MonthProblem("Some of these already went out. Look at what was sent, then tick what is still needed.");
    const loaded = await loadMonth(month);
    const { report, sheet, smartly } = loaded;
    const { label, reference } = report;
    const shared = sharedNames(report);
    const send = async (kind: MonthSent["kind"], name: string, what: string, mail: Omit<FarmMail, "files">, file: string, extra: MailFile[] = []) => {
      try {
        const main = await buildFile(loaded, month, file, preparedOn);
        await sendFarmMail({ ...mail, files: [main!, ...extra] });
      } catch (err) {
        logger.warn({ err, month, kind }, "Could not send a month file");
        problems.push(`${what} could not be sent.`);
        return;
      }
      sent.push(what);
      try {
        await recordSent(month, { kind, name, at: new Date().toISOString() });
      } catch (err) {
        logger.error({ err, month, kind }, "Could not note a sent month file");
        problems.push(`${what} went out, but the app could not note that. Don't send it again.`);
      }
    };

    for (const memberId of choice.timesheets) {
      const person = report.people.find((item) => item.memberId === memberId);
      if (!person) continue;
      if (shared.includes(person.name)) { problems.push(sharedLine(person.name)); continue; }
      if (!person.email) { problems.push(noEmail(person.name)); continue; }
      await send("timesheet", person.name, `${person.name}'s timesheet`, {
        to: [person.email], subject: `Mahakaruna Farm: your timesheet for ${label}`,
        text: `Hi ${person.name},\n\nYour timesheet for ${label} is attached. Please check it and let Harnold know if anything needs correcting.\n\nRef: ${reference}\n`,
      }, `timesheet-${memberId}`);
    }

    if (choice.summary) {
      const to = recipients(sheet.staff.filter((row) => row.getsSummary));
      if (!to.length) problems.push("Nobody in the Assumptions tab gets the summary.");
      else {
        const invoices: MailFile[] = [];
        for (const name of new Set(report.people.flatMap((person) => person.invoice?.files ?? []))) {
          const found = await findDriveFile(name).catch((err: unknown) => { logger.warn({ err }, "Could not fetch an invoice"); return null; });
          if (found) invoices.push(found);
          else problems.push(`The invoice ${name} was not found in Drive, so it is not attached.`);
        }
        await send("summary", names(to), `Summary to ${names(to)}`, {
          to: to.map((person) => person.email), subject: `Mahakaruna Farm: payroll summary ${label}`,
          text: `Hi ${names(to)},\n\nThe payroll summary for ${label} is attached. It has the amount for each person, the hours against budget and everyone's timesheet.${invoices.length ? " The contractor invoices are attached too." : ""}\n\nRef: ${reference}\n\nKind regards,\nHarnold\n`,
        }, "summary", invoices);
      }
    }

    if (choice.smartly) {
      const to = recipients(sheet.staff.filter((row) => row.getsSmartly));
      if (!to.length) problems.push("Nobody in the Assumptions tab gets the Smartly file.");
      else if (!smartly.csv) problems.push("There are no employee hours or leave for the Smartly file.");
      else if (smartly.noDepartment.length) problems.push(`The Smartly file was not sent: no department for ${smartly.noDepartment.join(", ")}.`);
      else await send("smartly", names(to), `Smartly file to ${names(to)}`, {
        to: to.map((person) => person.email), subject: `Smartly timesheet ${label}`,
        text: `Hi ${names(to)},\n\nThe Smartly timesheet file for ${label} is attached.\n\nKind regards,\nHarnold\n`,
      }, "smartly");
    }
  } finally {
    await releaseSending(month);
  }
  return { sent, problems };
}
