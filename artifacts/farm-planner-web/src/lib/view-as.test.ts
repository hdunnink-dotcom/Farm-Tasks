import { customFetch } from '@workspace/api-client-react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { activeIdentity, farmFetch, sendViewAs, startViewAs, stopViewAs, viewAsId } from './view-as';

const go = vi.fn();
const sent = () => new Headers(vi.mocked(fetch).mock.calls.at(-1)?.[1]?.headers).get('x-farm-view-as');

beforeEach(() => {
  sessionStorage.clear();
  go.mockClear();
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { headers: { 'content-type': 'application/json' } })));
  sendViewAs();
});
afterEach(() => vi.unstubAllGlobals());

describe('seeing the app as somebody else', () => {
  it('starts at the first page with a fresh app, so nothing of the two mixes', () => {
    startViewAs('lou', go);
    expect(viewAsId()).toBe('lou');
    expect(go).toHaveBeenCalledWith('/');
  });

  it('goes back to the own view', () => {
    startViewAs('lou', go);
    stopViewAs(go);
    expect(viewAsId()).toBeNull();
    expect(go).toHaveBeenCalledTimes(2);
  });

  it('tells the server with every request, and only then', async () => {
    await customFetch('/api/me');
    expect(sent()).toBeNull();
    startViewAs('lou', go);
    await customFetch('/api/me');
    expect(sent()).toBe('lou');
    await farmFetch('/api/team/x', { method: 'PATCH', headers: { 'Content-Type': 'application/json' } });
    expect(sent()).toBe('lou');
    expect(new Headers(vi.mocked(fetch).mock.calls.at(-1)?.[1]?.headers).get('content-type')).toBe('application/json');
  });

  it('counts as that person on this screen', () => {
    expect(activeIdentity('kit')).toBe('kit');
    expect(activeIdentity(undefined)).toBeNull();
    startViewAs('lou', go);
    expect(activeIdentity('kit')).toBe('lou');
    expect(activeIdentity(undefined)).toBeNull();
  });
});
