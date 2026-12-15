/**
 * Proves the shipped dog models load in a real browser with Babylon, and renders stills.
 * Starts the viewer's Vite server, drives it with Playwright, prints what loaded, and writes
 * scripts/assets/viewer/out/<id>.png (plus <id>-<outfit>.png and <id>-blink.png) and report.json.
 *
 * Usage: node scripts/assets/viewer/run.mjs [--port 5340]
 *
 * Uses Playwright's own Chromium when it is installed, otherwise an installed Chrome or Edge;
 * each run gets a fresh temporary profile.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = path.join(here, 'out');
const portFlag = process.argv.indexOf('--port');
const port = portFlag >= 0 ? Number(process.argv[portFlag + 1]) : 5340;

async function launchChromium() {
  let lastError;
  for (const channel of [undefined, 'chrome', 'msedge']) {
    try {
      // SwiftShader stands in where a headless browser has no GPU.
      const browser = await chromium.launch({ channel, args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
      return { browser, name: channel ?? 'chromium' };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

function describe(dog) {
  if (!dog.ok && dog.error) return `${dog.id}: not ready yet (${dog.error})`;
  const triangles = dog.meshes.reduce((sum, m) => sum + m.triangles, 0);
  return [
    `${dog.id}: ${dog.ok ? 'ready' : 'ready, with pack references to check'} in ${dog.loadMs} ms`,
    `  ${dog.meshes.length} meshes, ${triangles} triangles, rigs: ${dog.skeletons}, ${dog.animationGroups.length} animation groups`,
    `  morph targets: ${dog.meshes.filter((m) => m.morphTargets).map((m) => `${m.name} ${m.morphTargets}`).join(', ') || 'none'}`,
    `  morph reach (largest vertex offset): ${Object.entries(dog.morphReach).map(([name, reach]) => `${name} ${reach}`).join(', ') || 'none'}`,
    `  pack references to check: ${dog.missing.join(', ') || 'none'}`,
  ].join('\n');
}

async function main() {
  const server = await createServer({ configFile: path.join(here, 'vite.config.ts'), server: { port } });
  await server.listen();
  let browser;
  try {
    const launched = await launchChromium();
    browser = launched.browser;
    const page = await browser.newPage({ viewport: { width: 680, height: 900 } });
    const pageErrors = [];
    page.on('console', (message) => { if (message.type() === 'error') pageErrors.push(message.text()); });
    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('response', (response) => { if (response.status() >= 400) pageErrors.push(`${response.status()} ${response.url()}`); });

    await page.goto(`http://127.0.0.1:${port}/`);
    await page.waitForFunction(() => globalThis.viewer !== undefined, null, { timeout: 120_000 });
    const report = await page.evaluate(() => globalThis.viewer.report);
    console.log(`Babylon ${report.babylon}, WebGL ${report.webgl} on ${report.renderer} (${launched.name})`);
    for (const dog of report.dogs) console.log(describe(dog));

    await mkdir(out, { recursive: true });
    const stills = [];
    for (const dog of report.dogs.filter((d) => d.ok)) {
      for (const variant of dog.variants) {
        await page.evaluate(([id, name]) => globalThis.viewer.show(id, name), [dog.id, variant]);
        const file = path.join(out, variant === 'default' ? `${dog.id}.png` : `${dog.id}-${variant}.png`);
        await page.locator('#view').screenshot({ path: file });
        stills.push(path.relative(process.cwd(), file));
      }
    }
    await writeFile(path.join(out, 'report.json'), `${JSON.stringify({ ...report, browser: launched.name, pageErrors }, null, 2)}\n`);
    console.log(`Stills: ${stills.join(', ')}`);
    if (pageErrors.length) console.log(`Page errors:\n  ${pageErrors.join('\n  ')}`);
    if (pageErrors.length || report.dogs.some((dog) => !dog.ok)) process.exitCode = 1;
  } finally {
    await browser?.close();
    await server.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
