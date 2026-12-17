import { describe, expect, it } from 'vitest';
import { accountLabel, maskEmail, maskName, shortUid } from './label';

describe('accountLabel', () => {
  it('shows the display name, trimmed and tidied', () => {
    expect(accountLabel('  Sam   Player ', 'sam@example.com')).toBe('Sam Player');
  });

  it('shortens a very long name', () => {
    const label = accountLabel('A'.repeat(60), null);
    expect(label?.length).toBeLessThanOrEqual(40);
    expect(label?.endsWith('…')).toBe(true);
  });

  it('falls back to a masked email when there is no name', () => {
    expect(accountLabel(null, 'sam.player@example.com')).toBe('s•••@example.com');
    expect(accountLabel('   ', 'sam.player@example.com')).toBe('s•••@example.com');
  });

  it('is null when there is neither', () => {
    expect(accountLabel(null, null)).toBeNull();
    expect(accountLabel('', 'not an address')).toBeNull();
  });
});

describe('maskEmail and shortUid', () => {
  it('never shows more than the first character and the domain', () => {
    expect(maskEmail('a@b.example')).toBe('a•••@b.example');
    expect(maskEmail('@example.com')).toBeNull();
    expect(maskEmail('sam@')).toBeNull();
  });

  it('shows the first six characters of an id only', () => {
    expect(shortUid('uid-0123456789')).toBe('uid-01…');
    expect(shortUid(null)).toBeNull();
  });
});

describe('maskName', () => {
  it('shows the first character of a name only', () => {
    expect(maskName('  Sam Player ')).toBe('S•••');
    expect(maskName('   ')).toBeNull();
    expect(maskName(null)).toBeNull();
  });
});
