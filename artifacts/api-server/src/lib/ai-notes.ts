/** Written by older versions of the app at the top of every job Claude suggested. */
const MADE_BY = /^Created by the Claude task planning assistant\.?$/i;
const HEADING = /^\**\s*(owner knowledge|claude project context|claude general knowledge|assumptions?|clarification needed|rationale|instructions)\s*\**\s*(:?)\s*\**\s*(.*)$/i;
const NOTHING = /^[-\s]*none\b/i;

/**
 * Takes a job's notes from Claude apart: what the crew need to do the job, and the
 * reasons, sources and open questions, which only managers read.
 */
export function splitAiNotes(text: string): { notes: string; managerNotes: string } {
  const sections: Array<{ heading: string; lines: string[] }> = [{ heading: "", lines: [] }];
  for (const line of text.split(/\r?\n/)) {
    if (MADE_BY.test(line.trim())) continue;
    const [, name, colon, rest] = HEADING.exec(line.trim()) ?? [];
    if (name && (colon || !rest)) {
      sections.push({ heading: name.toLowerCase(), lines: [`${name}:${rest ? ` ${rest}` : ""}`] });
      continue;
    }
    // The reason is one paragraph; what follows is the job itself.
    if (!line.trim() && sections.at(-1)!.heading === "rationale") sections.push({ heading: "", lines: [] });
    else sections.at(-1)!.lines.push(line);
  }
  const crew: string[] = [];
  const managers: string[] = [];
  const seen = new Set<string>();
  for (const { heading, lines } of sections) {
    const body = lines.join("\n").trim();
    if (!heading || heading === "instructions") {
      if (body) crew.push(body);
      continue;
    }
    // Claude says the same twice: in its own words, and again in a summary.
    if (seen.has(heading)) continue;
    seen.add(heading);
    const facts = lines.slice(1).join("\n").trim();
    if (heading === "owner knowledge" && !crew.length && facts && !NOTHING.test(facts)) crew.push(facts);
    else if (body) managers.push(body);
  }
  return { notes: crew.join("\n\n"), managerNotes: managers.join("\n\n") };
}
