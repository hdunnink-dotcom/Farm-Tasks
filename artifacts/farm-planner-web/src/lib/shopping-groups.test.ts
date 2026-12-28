import { expect, it } from 'vitest';
import type { ShoppingItem } from '@workspace/api-client-react';
import { dueShopping, groupShopping, toBuyByJob } from './shopping-groups';

const item = (id: string, over: Partial<ShoppingItem> = {}) => ({ id, name: id, shop: '', by: '', status: 'needed', taskId: '', ...over }) as ShoppingItem;

it('groups by shop, anywhere last, with the soonest first', () => {
  const groups = groupShopping([item('rope'), item('nails', { shop: 'Hardware' }), item('drench', { shop: 'Farm shop' }), item('bolts', { shop: 'Hardware', by: '2027-01-08' }), item('hose', { status: 'ordered', shop: 'Hardware' }), item('tape', { status: 'bought' })]);
  expect(groups.shops.map(({ shop, items }) => [shop, items.map(({ id }) => id)])).toEqual([['Farm shop', ['drench']], ['Hardware', ['bolts', 'nails']], ['Anywhere', ['rope']]]);
  expect([groups.ordered[0].id, groups.bought[0].id]).toEqual(['hose', 'tape']);
});

it('finds what is needed within a week, late ones too, but not what is ordered', () => {
  const due = dueShopping([item('late', { by: '2027-01-01' }), item('week', { by: '2027-01-12' }), item('later', { by: '2027-01-13' }), item('any'), item('sent', { by: '2027-01-06', status: 'ordered' })], '2027-01-05');
  expect(due.map(({ id }) => id)).toEqual(['late', 'week']);
});

it('counts what a job still waits for', () => {
  expect(toBuyByJob([item('a', { taskId: 't1' }), item('b', { taskId: 't1', status: 'ordered' }), item('c', { taskId: 't1', status: 'bought' }), item('d')])).toEqual(new Map([['t1', 2]]));
});
