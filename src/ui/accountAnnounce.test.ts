import { describe, expect, test } from 'vitest';
import { en } from '../strings/en';
import { createAccountAnnouncer } from './accountAnnounce';
import type { AccountView } from './types';

const base: AccountView = {
  status: 'signed-out',
  unavailable: null,
  returning: false,
  slow: false,
  label: null,
  sync: 'off',
  busy: false,
  deleteStep: null,
  notice: null,
};

function setup() {
  const said: string[] = [];
  const see = createAccountAnnouncer((text) => said.push(text));
  let view = base;
  const step = (next: Partial<AccountView>) => {
    view = { ...view, ...next };
    see(view);
  };
  return { said, step };
}

describe('account announcements', () => {
  test('each new notice is read once', () => {
    const { said, step } = setup();
    step({ notice: 'not-finished' });
    step({ busy: true });
    step({ notice: null });
    step({ notice: 'not-finished' });
    step({ notice: 'signed-out' });
    expect(said).toEqual([en.account.notices['not-finished'], en.account.notices['not-finished'], en.account.notices['signed-out']]);
  });

  test('still waiting is read once per attempt', () => {
    const { said, step } = setup();
    step({ status: 'signing-in' });
    step({ slow: true });
    step({ slow: true, busy: false });
    step({ status: 'signed-out', slow: false });
    step({ status: 'signing-in' });
    step({ slow: true });
    expect(said).toEqual([en.account.slow, en.account.slow]);
  });

  test('sync is read only when it changes: not the first success, not routine syncing', () => {
    const { said, step } = setup();
    step({ status: 'signed-in', sync: 'off' });
    step({ sync: 'syncing' });
    step({ sync: 'synced' });
    step({ sync: 'syncing' });
    step({ sync: 'synced' });
    expect(said).toEqual([]);
    step({ sync: 'waiting' });
    step({ sync: 'syncing' });
    step({ sync: 'waiting' });
    step({ sync: 'synced' });
    step({ sync: 'held' });
    expect(said).toEqual([en.account.sync.waiting, en.account.sync.synced, en.account.sync.held]);
  });

  test('a first sync that cannot reach the online copy is read out', () => {
    const { said, step } = setup();
    step({ status: 'signed-in', sync: 'syncing' });
    step({ sync: 'waiting' });
    expect(said).toEqual([en.account.sync.waiting]);
  });

  test('signing out starts afresh: the next first success is quiet again', () => {
    const { said, step } = setup();
    step({ status: 'signed-in', sync: 'waiting' });
    step({ status: 'signed-out', sync: 'off' });
    step({ status: 'signed-in', sync: 'synced' });
    expect(said).toEqual([en.account.sync.waiting]);
  });
});
