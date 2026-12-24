import { parsePrintNotes } from './print-notes';

/** Shown on spray and input jobs whose notes have no RECORD line of their own. */
export const BIOGRO_DEFAULT_LINE = 'RECORD in the BioGro diary: product, rate, batch number, area and weather.';

const INPUT_WORDS = /\b(spray|sprays|sprayed|spraying|foliar|fertili[sz]er|fertili[sz]e|compost tea|seaweed|fish|mussel|lime|dolomite|gypsum|boron|ulexite|magnesium|manganese|cobalt|blood and bone|inputs?|biosea|bio ?marinus|contego|bsub|drench)\b/i;

/** The BioGro record line for a job, or null when the job puts nothing on the land. */
export function biogroLine(task: { task: string; group: string; workType?: string; notes?: string }): string | null {
  const record = parsePrintNotes(task.notes ?? '').record;
  if (record.length) return record.join(' ');
  return INPUT_WORDS.test(`${task.group} ${task.workType ?? ''} ${task.task}`) ? BIOGRO_DEFAULT_LINE : null;
}
