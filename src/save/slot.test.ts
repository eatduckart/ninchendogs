import { describe, expect, it } from 'vitest';
import { CLOUD_SLOTS, cloudSlotFor, removableCloudSlotsFor, saveSlotFor } from './slot';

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

describe('cloudSlotFor', () => {
  it('syncs previews to their own slot and everything else to main', () => {
    expect(cloudSlotFor('ninchendogs.com')).toBe('main');
    expect(cloudSlotFor('localhost')).toBe('main');
    expect(cloudSlotFor('ninchendogs--pr12-branch-abc123.web.app')).toBe('preview');
  });

  it('never names the sandbox as a cloud slot', () => {
    expect(CLOUD_SLOTS).toEqual(['main', 'preview']);
    expect(CLOUD_SLOTS as readonly string[]).not.toContain('sandbox');
  });
});

describe('preview scope for clearing and account deletion', () => {
  it('limits clearing on a preview slot to preview only, never touching main', () => {
    expect(removableCloudSlotsFor('preview')).toEqual(['preview']);
    expect(removableCloudSlotsFor('main')).toEqual(['main', 'preview']);
  });

  it('respects the narrower scope if the host and requested slot differ', () => {
    expect(cloudSlotFor('ninchendogs--pr12-branch-abc123.web.app', 'main')).toBe('preview');
    expect(cloudSlotFor('ninchendogs.com', 'preview')).toBe('preview');
  });
});
