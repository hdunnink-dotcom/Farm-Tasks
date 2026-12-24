/** Kinds of leave for employees, with the line type the payroll file uses. */
export const LEAVE_KINDS = [
  { kind: "annual", label: "Annual leave", line: "#70" },
  { kind: "sick", label: "Sick leave", line: "#60" },
  { kind: "public", label: "Public holiday", line: "#62" },
  { kind: "bereavement", label: "Bereavement leave", line: "#63" },
  { kind: "alternative", label: "Alternative day", line: "#64" },
  { kind: "unpaid", label: "Leave without pay", line: "#66" },
] as const;

export type LeaveKind = (typeof LEAVE_KINDS)[number]["kind"];

export function leaveKind(value: string): (typeof LEAVE_KINDS)[number] | undefined {
  return LEAVE_KINDS.find((item) => item.kind === value);
}
