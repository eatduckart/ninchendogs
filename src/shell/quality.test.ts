import { describe, expect, it } from 'vitest';
import { resolveQuality } from './quality';

describe('graphics quality', () => {
  it('keeps a manual choice', () => {
    expect(resolveQuality('high', { cores: 1 })).toBe('high');
    expect(resolveQuality('low', { cores: 16, memoryGB: 16 })).toBe('low');
  });

  it('starts automatic at balanced and steps down only on clearly small devices', () => {
    expect(resolveQuality('auto', {})).toBe('balanced');
    expect(resolveQuality('auto', { cores: 8, memoryGB: 8 })).toBe('balanced');
    expect(resolveQuality('auto', { cores: 2 })).toBe('low');
    expect(resolveQuality('auto', { cores: 8, memoryGB: 2 })).toBe('low');
  });
});
