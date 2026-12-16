import { describe, expect, it } from 'vitest';
import { BIOGRO_DEFAULT_LINE, biogroLine } from './biogro-line';

const job = (task: string, group = 'Orchards', notes = '') => ({ task, group, notes });

describe('biogroLine', () => {
  it('uses the RECORD lines from the notes when there are any', () => {
    expect(biogroLine(job('Apple foliar', 'Orchards', 'Mix 2 L\nRECORD in the BioGro diary: litres, batch number.'))).toBe('RECORD in the BioGro diary: litres, batch number.');
  });

  it('gives the default line for spray and input jobs', () => {
    expect(biogroLine(job('Apple foliar spray'))).toBe(BIOGRO_DEFAULT_LINE);
    expect(biogroLine(job('Spread lime on paddock 4', 'Paddocks'))).toBe(BIOGRO_DEFAULT_LINE);
    expect(biogroLine(job('Compost tea on young trees'))).toBe(BIOGRO_DEFAULT_LINE);
    expect(biogroLine(job('Put out fish and seaweed', 'Inputs'))).toBe(BIOGRO_DEFAULT_LINE);
    expect(biogroLine(job('Anything', 'Sprays'))).toBe(BIOGRO_DEFAULT_LINE);
  });

  it('gives nothing for other jobs', () => {
    expect(biogroLine(job('Fix the gate by the woolshed', 'Fences and gates'))).toBeNull();
    expect(biogroLine(job('Prune pear row'))).toBeNull();
  });
});
