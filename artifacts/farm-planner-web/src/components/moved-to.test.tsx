import { afterEach, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { MovedTo } from './moved-to';

afterEach(cleanup);

it('brings an old address to its new page with everything behind the question mark', () => {
  const memory = memoryLocation({ path: '/find', searchPath: 'place=North%20side%20%26%20gully&text=mow', record: true });
  render(<Router hook={memory.hook} searchHook={memory.searchHook}><MovedTo path="/jobs" /></Router>);
  const [page, search] = memory.history.at(-1)!.split('?');
  expect(page).toBe('/jobs');
  expect(Object.fromEntries(new URLSearchParams(search))).toEqual({ place: 'North side & gully', text: 'mow' });
});

it('works without a question mark', () => {
  const memory = memoryLocation({ path: '/tasks', record: true });
  render(<Router hook={memory.hook} searchHook={memory.searchHook}><MovedTo path="/jobs" /></Router>);
  expect(memory.history.at(-1)).toBe('/jobs');
});
