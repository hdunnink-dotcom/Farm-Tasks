import type { MixItem, SprayProduct, SpraySetup } from '@workspace/api-client-react';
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
];

export const TEST_SETUP: SpraySetup = { products: TEST_STOCK, rules: defaultSprayRules(), recent: [], blocks: [] };
