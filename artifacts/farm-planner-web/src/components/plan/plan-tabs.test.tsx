import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { PlanTabs } from './plan-tabs';

afterEach(cleanup);

it('switches between the calendar, the board per person and the week map', () => {
  render(<Router hook={memoryLocation({ path: '/week' }).hook}><PlanTabs isHarnold /></Router>);
  expect(screen.getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
    ['Calendar', '/plan'], ['Per person', '/crew-plan'], ['Week map', '/week'],
  ]);
  expect(screen.getByRole('link', { name: 'Week map' }).getAttribute('aria-current')).toBe('page');
  expect(screen.getByRole('link', { name: 'Calendar' }).getAttribute('aria-current')).toBeNull();
});

it('keeps the board off a PC for crew, where it is for the manager only', () => {
  render(<Router hook={memoryLocation({ path: '/plan' }).hook}><PlanTabs isHarnold={false} /></Router>);
  expect(screen.getByRole('link', { name: 'Per person' }).className).toContain('lg:hidden');
});
