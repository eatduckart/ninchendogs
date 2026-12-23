/**
 * Builds what the night cases serve: today's bundle, and the same source under another label.
 * NINCHENDOGS_E2E_PREBUILT=1 keeps the bundles already there.
 */
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { NEXT_BUNDLE, NEXT_LABEL, ROOT, TODAY_BUNDLE } from './bundles';

export default function buildBundles(): void {
  const run = (command: string, env = {}): void => {
    execSync(command, { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, ...env } });
  };
  const kept = (bundle: string): boolean =>
    process.env.NINCHENDOGS_E2E_PREBUILT === '1' && existsSync(join(bundle, 'sw.js'));
  if (!kept(TODAY_BUNDLE)) run('npm run build:bundle');
  // A note about import styles lists every pack's path, which is of no use in a job log.
  process.env.VITE_CONFIG_NATIVE_IGNORE_WARNING = 'true';
  // vite.config.ts takes the label from GITHUB_SHA when there is one, and keeps seven characters.
  if (!kept(NEXT_BUNDLE)) run(`npx vite build --outDir "${NEXT_BUNDLE}" --emptyOutDir`, { GITHUB_SHA: NEXT_LABEL });
}
