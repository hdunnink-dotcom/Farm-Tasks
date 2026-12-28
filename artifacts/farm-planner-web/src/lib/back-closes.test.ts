import { afterEach, describe, expect, it, vi } from 'vitest';
import { backCloses } from './back-closes';

const back = () => new Promise<void>((done) => { addEventListener('popstate', () => done(), { once: true }); history.back(); });
afterEach(() => { history.replaceState(null, ''); });

describe('the back button on a map that fills the app', () => {
  it('closes the map and stays on the page', async () => {
    const close = vi.fn();
    const { opened, closed } = backCloses(close);
    const { href } = location;
    opened();
    await back();
    expect(close).toHaveBeenCalledTimes(1);
    expect(location.href).toBe(href);
    closed();
    expect(history.state).toBeNull();
  });

  it('leaves nothing behind when the map is closed with its own button', async () => {
    const close = vi.fn();
    const { opened, closed } = backCloses(close);
    opened();
    const gone = new Promise<void>((done) => addEventListener('popstate', () => done(), { once: true }));
    closed();
    await gone;
    expect(history.state).toBeNull();
    expect(close).not.toHaveBeenCalled();
  });

  it('does not go back when another page was opened from the map', () => {
    const goBack = vi.spyOn(history, 'back');
    const { opened, closed } = backCloses(vi.fn());
    opened();
    history.pushState(null, '', '/jobs');
    closed();
    expect(goBack).not.toHaveBeenCalled();
    goBack.mockRestore();
  });
});
