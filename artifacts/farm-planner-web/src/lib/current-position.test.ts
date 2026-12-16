import { describe, expect, it } from 'vitest';
import { getCurrentPosition } from './current-position';

describe('getCurrentPosition', () => {
  it('rounds to six decimals and reports when the fix was taken', async () => {
    const fake = { getCurrentPosition: (ok: PositionCallback) => ok({ coords: { latitude: -41.21045812, longitude: 172.90732419 }, timestamp: Date.UTC(2026, 0, 2) } as GeolocationPosition) };
    await expect(getCurrentPosition(fake)).resolves.toEqual({ latitude: -41.210458, longitude: 172.907324, capturedAt: '2026-01-02T00:00:00.000Z' });
  });

  it('rejects with a readable message when permission is refused', async () => {
    const fake = { getCurrentPosition: (_ok: PositionCallback, fail?: PositionErrorCallback | null) => fail?.({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError) };
    await expect(getCurrentPosition(fake)).rejects.toThrow('Location permission was not granted');
  });

  it('rejects when the device has no GPS', async () => {
    await expect(getCurrentPosition(undefined as never)).rejects.toThrow();
  });
});

