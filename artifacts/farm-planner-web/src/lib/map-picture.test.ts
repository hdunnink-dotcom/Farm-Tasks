import { describe, expect, it } from 'vitest';
import { pictureSpots } from './map-picture';

describe('spots on the printed map', () => {
  it('finds a spot on the picture, and nothing beside it', () => {
    const at = pictureSpots([172.8, -41.4, 173, -41.2]);
    const spot = at({ latitude: -41.25, longitude: 172.85 })!;
    expect(spot.x).toBeCloseTo(0.25);
    expect(spot.y).toBeCloseTo(0.25);
    expect(at({ latitude: -41.1, longitude: 172.85 })).toBeNull();
    expect(at({ latitude: -41.25, longitude: 173.1 })).toBeNull();
  });
});
