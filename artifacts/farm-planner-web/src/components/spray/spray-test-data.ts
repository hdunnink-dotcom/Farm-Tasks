import type { MixItem, SprayProduct, SprayRecord, SpraySetup } from '@workspace/api-client-react';
import { defaultSprayRules } from '@workspace/planner-rules';

/** A made-up stock product for tests. */
export function testProduct(id: string, name: string, tags: string[], extra: Partial<SprayProduct> = {}): SprayProduct {
  return { id, name, unit: 'L', tags, approved: true, approvalNote: '', copperFraction: null, hidden: false, ...extra };
}

export function testLine(id: string, productId: string, name: string, amount: number, unit: MixItem['unit']): MixItem {
  return { id, productId, name, amount, unit };
}

export const TEST_STOCK: SprayProduct[] = [
  testProduct('p1', 'Sea tonic', ['seaweed']),
  testProduct('p2', 'Fish brew', ['fish']),
  testProduct('p3', 'Copper powder', ['copper'], { unit: 'kg', copperFraction: 0.75 }),
  testProduct('p4', 'Lime sulphur', ['lime-sulphur', 'sulphur']),
  testProduct('p5', 'Mystery mix', [], { approved: false }),
  testProduct('p6', 'Borozinc', ['borozinc']),
  testProduct('p7', 'Old stuff', [], { hidden: true }),
  testProduct('p8', 'Sulphur dust', ['wettable-sulphur'], { unit: 'kg' }),
];

export const TEST_SETUP: SpraySetup = { products: TEST_STOCK, rules: defaultSprayRules(), recent: [], blocks: [] };

/** A made-up BioGro record from a spray job, waiting for Harnold. */
export function testRecord(extra: Partial<SprayRecord> = {}): SprayRecord {
  return {
    id: 'r1', taskId: 't1', taskTitle: 'Foliar on the test block', date: '2026-12-15', operatorId: 'kit', operatorName: 'Kit',
    blocks: [
      { placeId: 'pl1', name: 'Top rows', litres: 150, crop: 'Apples', areaHa: 0.2 },
      { placeId: 'pl2', name: 'Bottom rows', litres: 50, crop: '', areaHa: null },
    ],
    products: [
      { productId: 'p1', name: 'Sea tonic', amount: 2, unit: 'L', batch: 'B12' },
      { productId: 'p6', name: 'Borozinc', amount: 150, unit: 'mL', batch: '' },
    ],
    tankLitres: 100, tanks: 2, weather: 'Calm, 16 degrees', equipment: 'Handgun', warnings: [], checkedWithHarnold: false,
    status: 'waiting', target: '', justification: '', sentAt: null, sentByName: '', createdAt: '2026-12-15T04:00:00.000Z',
    ...extra,
  };
}
