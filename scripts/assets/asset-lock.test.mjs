import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const roots = ['public/dogs', 'public/props', 'public/decoders', 'public/audio'];

// Use repository paths on every platform. A link is not an approved file or directory.
function filesUnder(path) {
  const entry = lstatSync(path, { throwIfNoEntry: false });
  if (!entry) return [];
  if (entry.isDirectory()) return readdirSync(path).flatMap((name) => filesUnder(`${path}/${name}`));
  expect(entry.isFile(), path).toBe(true);
  return [path];
}

it('keeps every approved runtime asset byte for byte through the release (D35)', () => {
  const lock = JSON.parse(readFileSync('assets.lock.json', 'utf8'));
  const paths = roots.flatMap(filesUnder).sort();
  // Check membership first so additions, moves and whole folders show up by path.
  expect(paths).toEqual(lock.files.map((file) => file.path).sort());
  for (const { path, bytes, sha256 } of lock.files) {
    const data = readFileSync(path);
    expect.soft(data.length, path).toBe(bytes);
    expect.soft(createHash('sha256').update(data).digest('hex'), path).toBe(sha256);
  }
});
