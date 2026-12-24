import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import { personCategories, type MonthReport, type ReportPerson } from "./month-report";

const WIDTH = 595.28;
const HEIGHT = 841.89;
const MARGIN = 40;
const BOTTOM = 52;
const INNER = WIDTH - MARGIN * 2;

const GREEN = rgb(0.239, 0.353, 0.243);
const BROWN = rgb(0.545, 0.435, 0.278);
const PALE = rgb(0.918, 0.941, 0.918);
const GREY = rgb(0.4, 0.4, 0.4);
const BLACK = rgb(0.1, 0.1, 0.1);
const LINE = rgb(0.88, 0.87, 0.84);
const ORANGE = rgb(0.757, 0.498, 0.227);

/** What the standard fonts can print beyond plain ASCII and Latin-1. */
const EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");
const printable = (char: string) => /[\x20-\x7e\xa1-\xff]/.test(char) || EXTRA.has(char);

/** One line of text the fonts can print: macrons become plain letters, emoji are left out. */
export function plainText(value: string): string {
  return [...value.replace(/\s+/g, " ")]
    .map((char) => printable(char) ? char : [...char.normalize("NFD")].filter(printable).join(""))
    .join("").replace(/ {2,}/g, " ").trim();
}

const hoursText = (hours: number) => (Math.round(hours * 100) / 100).toFixed(2);
const moneyText = (amount: number | null) => amount === null ? "no rate" : `$${amount.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
const signed = (hours: number) => `${hours > 0 ? "+" : ""}${hoursText(hours)}`;
const shortDay = new Intl.DateTimeFormat("en-NZ", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
const longDay = new Intl.DateTimeFormat("en-NZ", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });
const dayOf = (date: string, format: Intl.DateTimeFormat) => format.format(new Date(`${date}T00:00:00Z`)).replace(",", "");

type Column = { title: string; width: number; right?: boolean; bold?: boolean; size?: number };
type CellText = string | { text: string; color: ReturnType<typeof rgb> };

class Sheet {
  page!: PDFPage;
  y = 0;
  constructor(readonly pdf: PDFDocument, readonly font: PDFFont, readonly bold: PDFFont, readonly reference: string) {}

  static async create(title: string, reference: string): Promise<Sheet> {
    const pdf = await PDFDocument.create();
    pdf.setTitle(title);
    pdf.setCreator("Farm planner");
    return new Sheet(pdf, await pdf.embedFont(StandardFonts.Helvetica), await pdf.embedFont(StandardFonts.HelveticaBold), reference);
  }

  text(value: string, x: number, size: number, options: { bold?: boolean; color?: ReturnType<typeof rgb>; right?: boolean; y?: number } = {}) {
    const font = options.bold ? this.bold : this.font;
    const line = plainText(value);
    this.page.drawText(line, { x: options.right ? x - font.widthOfTextAtSize(line, size) : x, y: options.y ?? this.y, size, font, color: options.color ?? BLACK });
  }

  newPage() {
    this.page = this.pdf.addPage([WIDTH, HEIGHT]);
    this.y = HEIGHT - MARGIN;
    this.text(`Mahakaruna Farm | Ngatimoti, Nelson, NZ | Ref: ${this.reference}`, MARGIN, 7, { color: GREY, y: 30 });
  }

  header(title: string) {
    this.newPage();
    this.y -= 12;
    this.text("Mahakaruna Farm", MARGIN, 15, { bold: true, color: GREEN });
    this.text(title, WIDTH - MARGIN, 11, { bold: true, right: true });
    this.y -= 13;
    this.text("NGATIMOTI, NELSON, NEW ZEALAND | BIOGRO CERTIFIED", MARGIN, 7, { color: BROWN });
    this.text(`Ref: ${this.reference}`, WIDTH - MARGIN, 7.5, { color: GREY, right: true });
    this.y -= 9;
    this.page.drawRectangle({ x: MARGIN, y: this.y, width: INNER, height: 2, color: GREEN });
    this.y -= 18;
  }

  section(title: string) {
    this.room(60);
    this.y -= 10;
    this.text(title.toUpperCase(), MARGIN, 7.5, { bold: true, color: BROWN });
    this.y -= 6;
  }

  note(value: string) {
    this.text(value, MARGIN, 7.5, { color: GREY });
    this.y -= 12;
  }

  /** Starts a new page when there isn't this much space left. */
  room(height: number): boolean {
    if (this.y - height >= BOTTOM) return false;
    this.newPage();
    return true;
  }

  wrap(value: string, width: number, size: number, bold = false): string[] {
    const font = bold ? this.bold : this.font;
    const lines: string[] = [];
    let line = "";
    const fits = (part: string) => font.widthOfTextAtSize(part, size) <= width;
    for (let word of plainText(value).split(" ")) {
      if (fits(line ? `${line} ${word}` : word)) { line = line ? `${line} ${word}` : word; continue; }
      if (line) lines.push(line);
      while (!fits(word) && word.length > 1) {
        let length = word.length - 1;
        while (length > 1 && !fits(word.slice(0, length))) length -= 1;
        lines.push(word.slice(0, length));
        word = word.slice(length);
      }
      line = word;
    }
    return [...lines, line];
  }

  table(columns: Column[], rows: CellText[][], total?: string[]) {
    const lefts = columns.map((_, index) => MARGIN + columns.slice(0, index).reduce((sum, column) => sum + column.width, 0));
    const tableWidth = columns.reduce((sum, column) => sum + column.width, 0);
    const place = (value: string, index: number, size: number, y: number, options: { bold?: boolean; color?: ReturnType<typeof rgb> } = {}) => {
      const column = columns[index]!;
      this.text(value, column.right ? lefts[index]! + column.width - 5 : lefts[index]! + 5, size, { ...options, right: column.right, y });
    };
    const head = () => {
      this.y -= 11;
      columns.forEach((column, index) => place(column.title.toUpperCase(), index, 6.5, this.y, { bold: true, color: GREEN }));
      this.y -= 5;
      this.page.drawRectangle({ x: MARGIN, y: this.y, width: tableWidth, height: 1.2, color: GREEN });
    };
    head();
    for (const row of rows) {
      const cells = row.map((cell) => typeof cell === "string" ? { text: cell, color: BLACK } : cell);
      const lines = cells.map((cell, index) => this.wrap(cell.text, columns[index]!.width - 10, columns[index]!.size ?? 8.5, columns[index]!.bold));
      const height = Math.max(...lines.map((line) => line.length)) * 10.5 + 5;
      if (this.room(height)) head();
      cells.forEach((cell, index) => lines[index]!.forEach((line, number) =>
        place(line, index, columns[index]!.size ?? 8.5, this.y - 11 - number * 10.5, { bold: columns[index]!.bold, color: cell.color })));
      this.y -= height;
      this.page.drawRectangle({ x: MARGIN, y: this.y, width: tableWidth, height: 0.5, color: LINE });
    }
    if (total) {
      this.room(18);
      this.y -= 18;
      this.page.drawRectangle({ x: MARGIN, y: this.y, width: tableWidth, height: 18, color: PALE });
      total.forEach((cell, index) => cell && place(cell, index, 8.5, this.y + 5.5, { bold: true, color: GREEN }));
    }
    this.y -= 8;
  }
}

function personPages(sheet: Sheet, report: MonthReport, person: ReportPerson, title: string) {
  sheet.header(`${title} - ${person.name} - ${report.label}`);
  sheet.y -= 6;
  sheet.page.drawRectangle({ x: MARGIN, y: sheet.y - 8, width: INNER, height: 24, color: PALE });
  sheet.page.drawRectangle({ x: MARGIN, y: sheet.y - 8, width: 4, height: 24, color: GREEN });
  sheet.text(person.name, MARGIN + 12, 12, { bold: true, color: GREEN });
  const rate = person.rate === null ? "no rate in the budget sheet" : `${moneyText(person.rate)}/hr | ${moneyText(person.pay)}`;
  sheet.text(`${hoursText(person.hours)} hrs | ${rate}`, WIDTH - MARGIN - 8, 9, { right: true });
  sheet.y -= 14;
  sheet.table(
    [
      { title: "Date", width: 58, size: 7.5 }, { title: "Category", width: 88, bold: true, size: 8 }, { title: "Type of work", width: 92, size: 8 },
      { title: "Job", width: 110, size: 8 }, { title: "Hrs", width: 36, right: true, size: 8 }, { title: "Notes", width: INNER - 384, size: 7.5 },
    ],
    person.rows.map((row) => [dayOf(row.date, shortDay), { text: row.category, color: GREEN }, row.activity, row.job, hoursText(row.hours), { text: row.note, color: GREY }]),
    ["Total", "", "", "", hoursText(person.hours), ""],
  );
  sheet.section("Totals by category");
  sheet.table(
    [{ title: "Category", width: 170, bold: true }, { title: "Hours", width: 70, right: true }, { title: "Amount (NZD)", width: 90, right: true }],
    personCategories(person).map((line) => [line.category, hoursText(line.hours), moneyText(line.pay)]),
    ["Total", hoursText(person.hours), moneyText(person.pay)],
  );
}

/** One person's timesheet. */
export async function timesheetPdf(report: MonthReport, person: ReportPerson): Promise<Uint8Array> {
  const sheet = await Sheet.create(`Timesheet ${plainText(person.name)} ${report.label}`, report.reference);
  personPages(sheet, report, person, "Timesheet");
  return sheet.pdf.save();
}

const INVOICE_TEXT = { matches: "In, matches the hours", differs: "In, but differs", none: "Not in yet" } as const;

/** The summary for the farm's owner: pay, hours against budget, and everyone's timesheet. */
export async function summaryPdf(report: MonthReport, preparedOn: string): Promise<Uint8Array> {
  const sheet = await Sheet.create(`Payroll summary ${report.label}`, report.reference);
  sheet.header(`Payroll and Timesheet Summary - ${report.label}`);
  sheet.note(`Prepared: ${dayOf(preparedOn, longDay)}`);
  sheet.section("Bank transfer summary");
  const totalHours = report.people.reduce((sum, person) => sum + person.hours, 0);
  sheet.table(
    [{ title: "Name", width: 170, bold: true }, { title: "Hours", width: 90, right: true }, { title: "Rate (NZD/hr)", width: 110, right: true }, { title: "Amount due", width: INNER - 370, right: true }],
    report.people.map((person) => [person.name, hoursText(person.hours), moneyText(person.rate), moneyText(person.pay)]),
    ["Total payroll", hoursText(totalHours), "", moneyText(report.totalPay)],
  );
  const contractors = report.people.filter((person) => person.invoice);
  if (contractors.length) {
    sheet.section("Contractor invoices");
    sheet.table(
      [{ title: "Name", width: 170, bold: true }, { title: "Invoiced", width: 90, right: true }, { title: "From hours", width: 110, right: true }, { title: "Invoice", width: INNER - 370, right: true }],
      contractors.map((person) => [person.name, person.invoice!.status === "none" ? "" : moneyText(person.invoice!.amount), moneyText(person.pay), { text: INVOICE_TEXT[person.invoice!.status], color: person.invoice!.status === "matches" ? GREEN : ORANGE }]),
    );
  }
  if (report.budget?.length) {
    const budget = report.budget.reduce((sum, line) => sum + (line.budget ?? 0), 0);
    const actual = report.budget.reduce((sum, line) => sum + line.actual, 0);
    sheet.section(`Hours by category - ${report.label}`);
    sheet.table(
      [{ title: "Category", width: 170, bold: true }, { title: "Budget (hrs)", width: 110, right: true }, { title: "Actual (hrs)", width: 110, right: true }, { title: "Variance", width: INNER - 390, right: true }],
      report.budget.map((line) => {
        const variance = line.actual - (line.budget ?? 0);
        return [line.name, line.budget === null ? "" : hoursText(line.budget), hoursText(line.actual), line.budget === null ? "" : { text: signed(variance), color: variance > 0 ? ORANGE : GREEN }];
      }),
      ["Total", hoursText(budget), hoursText(actual), signed(actual - budget)],
    );
  }
  for (const person of report.people) personPages(sheet, report, person, "Timesheet detail");
  return sheet.pdf.save();
}
