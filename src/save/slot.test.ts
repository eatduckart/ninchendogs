import { describe, expect, it } from 'vitest';
import { saveSlotFor } from './slot';

describe('saveSlotFor', () => {
  it('uses the main slot on the live site and locally', () => {
    expect(saveSlotFor('ninchendogs.com', false)).toBe('main');
    expect(saveSlotFor('ninchendogs.web.app', false)).toBe('main');
    expect(saveSlotFor('localhost', false)).toBe('main');
  });

  it('keeps pull-request previews in their own slot', () => {
    expect(saveSlotFor('ninchendogs--pr12-branch-abc123.web.app', false)).toBe('preview');
    expect(saveSlotFor('ninchendogs--pr12-branch-abc123.firebaseapp.com', false)).toBe('preview');
    expect(saveSlotFor('ninchendogs.firebaseapp.com', false)).toBe('main');
  });

  it('puts a sandbox session in the sandbox slot on any host', () => {
    expect(saveSlotFor('ninchendogs.com', true)).toBe('sandbox');
    expect(saveSlotFor('ninchendogs--pr12-branch-abc123.web.app', true)).toBe('sandbox');
  });
});
