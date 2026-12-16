import { describe, expect, it } from 'vitest';
import { getCurrentPosition } from './current-position';

describe('getCurrentPosition', () => {
  it('rounds to six decimals and reports when the fix was taken', async () => {
    const fake = { getCurrentPosition: (ok: PositionCallback) => ok({ coords: { latitude: -40.12345678, longitude: 170.98765432 }, timestamp: Date.UTC(2026, 0, 2) } as GeolocationPosition) };
    await expect(getCurrentPosition(fake)).resolves.toEqual({ latitude: -40.123457, longitude: 170.987654, capturedAt: '2026-01-02T00:00:00.000Z' });
  });

  it('rejects with a readable message when permission is refused', async () => {
    const fake = { getCurrentPosition: (_ok: PositionCallback, fail?: PositionErrorCallback | null) => fail?.({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError) };
    await expect(getCurrentPosition(fake)).rejects.toThrow('Location permission was not granted');
  });

  it('rejects when the device has no GPS', async () => {
    await expect(getCurrentPosition(undefined as never)).rejects.toThrow();
  });
});

