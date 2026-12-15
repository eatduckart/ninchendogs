import { describe, expect, it } from 'vitest';
import { isFoldOrRotate } from './viewport';

describe('fold or rotate', () => {
  const phone = { w: 390, h: 844, orientation: 'portrait-primary' };

  it('ignores the URL bar sliding in and out', () => {
    expect(isFoldOrRotate(phone, { ...phone, h: 760 })).toBe(false);
    expect(isFoldOrRotate(phone, { ...phone, h: 844 + 56 })).toBe(false);
  });

  it('sees a rotation by its orientation type', () => {
    expect(isFoldOrRotate(phone, { w: 844, h: 390, orientation: 'landscape-primary' })).toBe(true);
    expect(isFoldOrRotate({ w: 700, h: 720, orientation: 'portrait-primary' }, { w: 720, h: 700, orientation: 'landscape-primary' })).toBe(true);
  });

  it('sees a fold or unfold by a large change of width', () => {
    expect(isFoldOrRotate({ w: 412, h: 915, orientation: null }, { w: 820, h: 900, orientation: null })).toBe(true);
  });

  it('cannot tell a near-square rotation without an orientation type, so leaves the stroke alone', () => {
    expect(isFoldOrRotate({ w: 700, h: 720, orientation: null }, { w: 720, h: 700, orientation: null })).toBe(false);
  });
});
