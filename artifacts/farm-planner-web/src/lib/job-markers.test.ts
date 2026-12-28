import { describe, expect, it } from 'vitest';
import { addMarker, markersOf, moveMarker, removeMarker, withMarkers } from './job-markers';

const job = { latitude: -41.2, longitude: 172.9, markers: [{ id: 'm2', latitude: -41.21, longitude: 172.91 }] };

describe('markers on a job', () => {
  it('starts with the job\'s own spot, then the extra ones', () => {
    expect(markersOf(job).map(({ id, latitude }) => [id, latitude])).toEqual([['main', -41.2], ['m2', -41.21]]);
    expect(markersOf({ latitude: null, longitude: null })).toEqual([]);
  });

  it('moves one and leaves the rest', () => {
    expect(withMarkers(moveMarker(markersOf(job), 'main', -41.30000049, 172.8), 'now')).toEqual({ latitude: -41.3, longitude: 172.8, locationCapturedAt: 'now', markers: job.markers });
    expect(withMarkers(moveMarker(markersOf(job), 'm2', -41.3, 172.8), 'now')).toMatchObject({ latitude: -41.2, markers: [{ id: 'm2', latitude: -41.3, longitude: 172.8 }] });
  });

  it('adds one, with an id of its own, up to 30', () => {
    const two = addMarker(markersOf(job), -41.4, 172.7);
    expect(two).toHaveLength(3);
    expect(new Set(two.map(({ id }) => id)).size).toBe(3);
    let many = two;
    for (let i = 0; i < 40; i += 1) many = addMarker(many, -41.4, 172.7);
    expect(many).toHaveLength(31);
  });

  it('makes the next one number 1 when the first is taken off', () => {
    expect(withMarkers(removeMarker(markersOf(job), 'main'), 'now')).toEqual({ latitude: -41.21, longitude: 172.91, locationCapturedAt: 'now', markers: [] });
    expect(withMarkers([], 'now')).toEqual({ latitude: null, longitude: null, locationCapturedAt: null, markers: [] });
  });
});
