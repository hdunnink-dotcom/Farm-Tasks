import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { WarningLines } from './warning-lines';

describe('WarningLines', () => {
  afterEach(cleanup);

  it('puts red stops first, then orange checks, each with its mark', () => {
    render(<WarningLines testId="w" warnings={[
      { ruleId: 'a', message: 'Jar test first.', level: 'caution' },
      { ruleId: 'b', message: 'Never mix these.', level: 'danger' },
    ]} />);
    const lines = screen.getAllByRole('listitem');
    expect(lines.map((line) => line.getAttribute('data-level'))).toEqual(['danger', 'caution']);
    expect(lines[0].textContent).toBe('!Never mix these.');
    expect(lines[0].className).toContain('text-red');
    expect(lines[1].className).toContain('text-orange');
    expect(screen.getByTestId('w').getAttribute('data-level')).toBe('danger');
  });

  it('is orange when every line is a check', () => {
    render(<WarningLines testId="w" warnings={[{ ruleId: 'a', message: 'Jar test first.', level: 'caution' }]} />);
    expect(screen.getByTestId('w').getAttribute('data-level')).toBe('caution');
  });

  it('shows nothing with no warnings', () => {
    const { container } = render(<WarningLines testId="w" warnings={[]} />);
    expect(container.innerHTML).toBe('');
  });
});
