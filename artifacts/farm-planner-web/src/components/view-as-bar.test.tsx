import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ViewAsBar } from './view-as-bar';

const go = vi.fn();
const lou = { clerkId: 'lou', displayName: 'Lou', viewing: true };

beforeEach(() => { sessionStorage.clear(); go.mockClear(); });
afterEach(cleanup);

describe('the bar while seeing the app as somebody else', () => {
  it('says whose view it is, that nothing is saved, and goes back', () => {
    sessionStorage.setItem('farm-view-as', 'lou');
    render(<ViewAsBar me={lou} go={go} />);
    expect(screen.getByRole('status').textContent).toMatch(/You see the app as Lou.*only look/);
    fireEvent.click(screen.getByRole('button', { name: 'Back to my view' }));
    expect(sessionStorage.getItem('farm-view-as')).toBeNull();
    expect(go).toHaveBeenCalledWith('/');
  });

  it('says that things can be tried in the practice copy', () => {
    sessionStorage.setItem('farm-view-as', 'lou');
    render(<ViewAsBar me={{ ...lou, practice: true }} go={go} />);
    expect(screen.getByRole('status').textContent).toMatch(/as Lou.*try/);
  });

  it('is not there in the own view', () => {
    render(<ViewAsBar me={{ clerkId: 'kit', displayName: 'Kit' }} go={go} />);
    expect(screen.queryByRole('status')).toBeNull();
    expect(go).not.toHaveBeenCalled();
  });

  it('goes back by itself when that person has no view any more', () => {
    sessionStorage.setItem('farm-view-as', 'lou');
    render(<ViewAsBar me={{ clerkId: 'kit', displayName: 'Kit' }} go={go} />);
    expect(sessionStorage.getItem('farm-view-as')).toBeNull();
    expect(go).toHaveBeenCalledWith('/');
  });
});
