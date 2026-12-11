import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FarmMap } from './farm-map';

afterEach(cleanup);

describe('FarmMap', () => {
  it('shows a plain message instead of crashing where WebGL is not available', () => {
    render(<FarmMap pins={[{ id: 'a', lat: -41.21, lng: 172.9, label: 'Check trough', number: 1, done: false }]} />);
    expect(screen.getByTestId('farm-map-unavailable').textContent).toContain('Pins and coordinates still save');
  });
});
