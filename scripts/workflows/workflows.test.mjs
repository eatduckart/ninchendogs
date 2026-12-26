import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseDocument } from 'yaml';

// GitHub reads a workflow only once it is on its branch, so a file it cannot read shows up late:
// deploy.yml and release.yml never run on a pull request.
const DIR = new URL('../../.github/workflows/', import.meta.url);
const names = readdirSync(DIR).filter((name) => /\.ya?ml$/.test(name));
const read = (name) => parseDocument(readFileSync(new URL(name, DIR), 'utf8'), { prettyErrors: true });

describe.each(names)('%s', (name) => {
  const doc = read(name);

  it('is a file GitHub can read', () => {
    expect([...doc.errors, ...doc.warnings].map((e) => e.message)).toEqual([]);
  });

  it('has whole jobs and steps, and names only jobs and steps that exist', () => {
    const { on, jobs } = doc.toJS();
    expect(on).toBeTruthy();
    for (const [id, job] of Object.entries(jobs)) {
      expect(job['runs-on'], id).toBeTruthy();
      for (const need of [job.needs ?? []].flat()) expect(Object.keys(jobs), `${id} needs`).toContain(need);
      const earlier = [];
      for (const step of job.steps) {
        expect(['run', 'uses'].filter((key) => typeof step[key] === 'string' && step[key]), `${id}: ${step.name ?? step.uses ?? step.run}`).toHaveLength(1);
        if (step.uses?.startsWith('./')) expect(existsSync(new URL(`../../${step.uses}/action.yml`, import.meta.url)), step.uses).toBe(true);
        for (const [, used] of JSON.stringify(step).matchAll(/steps\.([\w-]+)\.outputs/g)) expect(earlier, `${id}: ${step.name}`).toContain(used);
        if (step.id) earlier.push(step.id);
      }
    }
  });
});

it('the checks a release asks for are jobs of the deploy run', () => {
  const jobs = Object.keys(read('deploy.yml').toJS().jobs);
  const asked = [...readFileSync(new URL('release.yml', DIR), 'utf8').matchAll(/=\$\(state (\w+)\)/g)].map(([, job]) => job);
  // "deploy" is the name from before the test address, kept for the way back.
  expect(asked).toEqual(['verify', 'next', 'deploy']);
  expect(jobs).toEqual(expect.arrayContaining(['verify', 'next']));
});
