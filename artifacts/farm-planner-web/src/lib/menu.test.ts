import { describe, expect, it } from 'vitest';
import { isMenuItemActive, menuItems } from './menu';

const manager = { role: 'master', isHarnold: true };
const crew = { role: 'worker', isHarnold: false };
const labels = (me: typeof manager | undefined, phone: boolean) => menuItems(me, { phone, needsYou: 3 }).map((item) => item.label);

describe('the menu', () => {
  it('is nine items on a PC for the manager and eight for crew', () => {
    expect(labels(manager, false)).toEqual(['Today', 'Plan', 'Needs you', 'Jobs', 'Farm map', 'Hours', 'Shopping and stock', 'Assistant', 'Settings']);
    expect(labels(crew, false)).toEqual(['Today', 'Plan', 'Jobs', 'Farm map', 'Hours', 'Shopping and stock', 'Assistant', 'Settings']);
  });

  it('is five tabs on a phone, with the rest under More', () => {
    expect(labels(manager, true)).toEqual(['Today', 'Plan', 'Jobs', 'Hours', 'More']);
    expect(labels(crew, true)).toEqual(['Today', 'Plan', 'Jobs', 'Hours', 'More']);
  });

  it('counts what needs you on More on a phone and on Needs you on a PC', () => {
    expect(menuItems(manager, { phone: true, needsYou: 3 }).filter((item) => item.badge).map((item) => [item.label, item.badge])).toEqual([['More', 3]]);
    expect(menuItems(manager, { phone: false, needsYou: 3 }).filter((item) => item.badge).map((item) => [item.label, item.badge])).toEqual([['Needs you', 3]]);
  });

  it('lights up for every page that lives under it', () => {
    const active = (path: string, phone = false) => menuItems(manager, { phone, needsYou: 0 }).filter((item) => isMenuItemActive(item, path)).map((item) => item.label);
    expect(active('/')).toEqual(['Today']);
    for (const path of ['/plan', '/week', '/crew-plan']) expect(active(path)).toEqual(['Plan']);
    expect(active('/sprays')).toEqual(['Jobs']);
    expect(active('/spray-setup')).toEqual(['Settings']);
    for (const path of ['/more', '/needs-you', '/map', '/stock', '/assistant', '/settings', '/spray-setup']) expect(active(path, true)).toEqual(['More']);
  });
});
