import { restoreDecision } from '../src/services/cloudBackup';

// The sign-in decision (owner 2026-09-24: an account switch asks her instead
// of merging silently).
describe('restoreDecision', () => {
  it('same uid as the last restore → just upload', () => {
    expect(restoreDecision('A', 'A')).toBe('upload');
  });
  it('never restored here → first sign-in merges this phone into the account', () => {
    expect(restoreDecision(null, 'A')).toBe('first');
    expect(restoreDecision(undefined, 'A')).toBe('first');
    expect(restoreDecision('', 'A')).toBe('first');
  });
  it('a different uid → an account switch, parked for her answer', () => {
    expect(restoreDecision('A', 'B')).toBe('switch');
  });
});
