// @vitest-environment happy-dom
import { expect, test } from 'vitest';
import { en } from '../../strings/en';
import { byTestId, click, mountApp, settle } from '../test-harness';

test('while Settings is open, only its live region receives new announcements', async () => {
  const m = mountApp();
  try {
    const outer = m.host.querySelector(':scope > .nd-sr-only[role="status"]');
    const settings = byTestId(m.host, 'open-settings');
    click(settings);
    const sheet = byTestId(m.host, 'sheet-live');
    expect(sheet.closest('dialog[open]')).not.toBeNull();
    expect(sheet.getAttribute('role')).toBe('status');
    await settle(() => {
      m.account.view.value = { ...m.account.view.value, status: 'signed-in', notice: 'signed-in' };
    });
    expect(sheet.textContent).toBe(en.account.notices['signed-in']);
    expect(outer?.textContent).toBe('');
    await settle(() => {
      m.account.view.value = { ...m.account.view.value, sync: 'waiting' };
    });
    expect(sheet.textContent).toBe(en.account.sync.waiting);
    click(m.host.querySelector(`[aria-label="${en.settings.close}"]`) as HTMLElement);
    await settle(() => {
      m.account.view.value = { ...m.account.view.value, sync: 'synced' };
    });
    expect(outer?.textContent).toBe(en.account.sync.synced);
    expect(sheet.textContent).toBe(en.account.sync.waiting);
    click(settings);
    expect(byTestId(m.host, 'sheet-live').textContent).toBe('');
  } finally {
    m.unmount();
  }
});
