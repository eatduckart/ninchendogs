import { expect, test } from 'vitest';

// Vitest stubs stylesheet imports. Read the pinned tokens without adding Node types to the app.
const { readFileSync } = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): { readFileSync(path: URL, encoding: 'utf8'): string } } }
).process.getBuiltinModule('node:fs');
const tokens = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');

function luminance(theme: string, token: 'foreground' | 'card'): number {
  const block = tokens.split(`:root[data-theme="${theme}"] {`)[1].split('}')[0];
  const hex = block.match(new RegExp(`--${token}:\\s*#([a-f0-9]{6});`, 'i'))![1];
  const [r, g, b] = [0, 2, 4].map((offset) => {
    const c = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

test.each(['light', 'dark'])('%s ink and paper keep a readable edge on the room', (theme) => {
  const ink = luminance(theme, 'foreground');
  const paper = luminance(theme, 'card');
  const ratio = (Math.max(ink, paper) + 0.05) / (Math.min(ink, paper) + 0.05);
  expect(ratio).toBeGreaterThanOrEqual(4.5);
  // For a scene tone between ink and paper the two contrast ratios multiply to
  // the pair's ratio. At least one edge reaches its square root, even in the middle.
  // Outside that range the stronger edge is at least as clear as the pair itself.
  expect(Math.sqrt(ratio)).toBeGreaterThanOrEqual(3);
});
