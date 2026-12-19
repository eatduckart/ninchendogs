import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  checkPackClips,
  deniedReason,
  loadDeniedActions,
} from './denylist.mjs';
import {
  assertAllowedAction,
  plan,
  registerFile,
  setTaskFields,
  writeReceipts,
} from './pipeline.mjs';

/** All 32 excluded Meshy quadruped action IDs from the portrayal contract (section 9). */
const EXPECTED_EXCLUDED_IDS = [
  1065, 1180, 1181, 1184, 1189, 1190, 1192, 1193,
  1194, 1195, 1196, 1197, 1198, 1199, 1200, 1203,
  1204, 1205, 1206, 1207, 1208, 1221, 1250, 1252,
  1253, 1257, 1258, 1259, 1260, 1261, 1262, 1263,
];

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));

const tempDirs = [];
function makeTempRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'ninchendogs-meshy-guard-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length) rmSync(tempDirs.pop(), { recursive: true, force: true });
});

function sampleConfig(libraryActions) {
  return {
    meshyDefaults: {
      texture: { ai_model: 'meshy-7', texture_resolution: '2k', enable_pbr: false },
    },
    dogs: {
      sample: {
        heightMeters: 0.45,
        texturePrompt: 'A small gentle toy dog standing on four legs.',
        meshy: { animationType: 'quadruped' },
      },
    },
    libraryActions,
  };
}

describe('shared Meshy excluded-action list', () => {
  it('lists all 32 excluded IDs once in denied-actions.json and never duplicates them in dogs.json', () => {
    const denied = loadDeniedActions();
    expect(denied.ids).toEqual(EXPECTED_EXCLUDED_IDS);
    expect(new Set(denied.ids).size).toBe(32);

    const rawDogs = readJson(new URL('./dogs.json', import.meta.url));
    expect(rawDogs.deniedActions).toBeUndefined();
  });

  it('catches all 32 excluded IDs even when paired with completely neutral names', () => {
    for (const id of EXPECTED_EXCLUDED_IDS) {
      const reason = deniedReason({ id, name: 'Gentle Clip', slug: 'gentle-clip', action: 'meshy_gentle_clip' });
      expect(reason, `action ${id}`).toMatch(new RegExp(`\\b${id}\\b`));
      expect(() => assertAllowedAction({ id, name: 'Gentle Clip' })).toThrow(/excluded/);
    }
    expect(deniedReason({ id: 1096, name: 'Dog-Eat', slug: 'eat', action: 'meshy_eat' })).toBeNull();
    expect(() => assertAllowedAction({ id: 1096, name: 'Dog-Eat' })).not.toThrow();
  });

  it('checks numeric strings, filenames and labels independently', () => {
    for (const id of EXPECTED_EXCLUDED_IDS) {
      expect(deniedReason({ id: String(id) })).toMatch(/excluded/);
      expect(deniedReason({ id: 1096, file: `clips/steps-${id}.glb` })).toMatch(/excluded/);
    }
    for (const raw of [null, '', 0, 'abc', 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => assertAllowedAction({ id: raw })).toThrow(/positive integer/);
    }
    expect(deniedReason({ id: 1096, slug: 'tail-whip' })).toMatch(/excluded/);
  });
});

describe('Meshy pipeline enforcement across all 32 excluded IDs', () => {
  it('refuses to plan any of the 32 excluded IDs under neutral names, without writing tasks.json', () => {
    const repoRoot = makeTempRepo();
    const tasksPath = join(repoRoot, 'assets-source/meshy/tasks.json');
    for (const id of EXPECTED_EXCLUDED_IDS) {
      const cfg = sampleConfig([{ id, name: 'Gentle Step', slug: 'gentle-step', action: 'meshy_gentle_step' }]);
      expect(() => plan(cfg, ['sample'], null, { repoRoot }), `plan ${id}`).toThrow(/refusing to plan/);
      expect(existsSync(tasksPath)).toBe(false);
    }

    const ok = sampleConfig([{ id: 1096, name: 'Gentle Meal', slug: 'gentle-meal', action: 'meshy_gentle_meal' }]);
    const planned = plan(ok, ['sample'], null, { repoRoot });
    expect(Object.keys(planned.dogs.sample.clips)).toEqual(['1096']);
  });

  it('refuses setTaskFields for any of the 32 excluded IDs without altering tasks.json', () => {
    const repoRoot = makeTempRepo();
    const ok = sampleConfig([{ id: 1096, name: 'Gentle Meal', slug: 'gentle-meal', action: 'meshy_gentle_meal' }]);
    plan(ok, ['sample'], null, { repoRoot });
    const tasksPath = join(repoRoot, 'assets-source/meshy/tasks.json');
    const before = readFileSync(tasksPath, 'utf8');

    for (const id of EXPECTED_EXCLUDED_IDS) {
      expect(() => setTaskFields('sample', [`clips.${id}.task_id`, 'task-neutral'], { repoRoot }), `set ${id}`)
        .toThrow(/refusing to record excluded action/);
    }
    expect(readFileSync(tasksPath, 'utf8')).toBe(before);
  });

  it('refuses file registration for all 32 excluded IDs under neutral filenames, missing IDs or ID mismatches', () => {
    const repoRoot = makeTempRepo();
    const clipsDir = join(repoRoot, 'assets-source/meshy/sample/clips');
    mkdirSync(clipsDir, { recursive: true });
    const neutralFile = join(clipsDir, 'gentle-hop.glb');
    writeFileSync(neutralFile, Buffer.from('glTF-sample'));

    for (const id of EXPECTED_EXCLUDED_IDS) {
      expect(() => registerFile('sample', 'clip', neutralFile, 'task-1', String(id), { repoRoot }), `file by id ${id}`)
        .toThrow(/refusing file registration/);

      const prefixedFile = join(clipsDir, `${id}-gentle-hop.glb`);
      writeFileSync(prefixedFile, Buffer.from('glTF-sample'));
      expect(() => registerFile('sample', 'clip', prefixedFile, 'task-1', '1096', { repoRoot }), `file by filename ${id}`)
        .toThrow(/refusing file registration/);
    }

    expect(() => registerFile('sample', 'clip', neutralFile, 'task-1', undefined, { repoRoot }))
      .toThrow(/must include its action id/);

    const okFile = join(clipsDir, '1096-gentle-meal.glb');
    writeFileSync(okFile, Buffer.from('glTF-sample'));
    expect(() => registerFile('sample', 'clip', okFile, 'task-1', '1097', { repoRoot }))
      .toThrow(/does not match recorded action id/);

    const config = sampleConfig([{ id: 1096, name: 'Gentle Meal', slug: 'gentle-meal' }]);
    plan(config, ['sample'], null, { repoRoot });
    setTaskFields('sample', ['clips.1096.task_id', 'task-1'], { repoRoot });
    const tasksPath = join(repoRoot, 'assets-source/meshy/tasks.json');
    const before = readFileSync(tasksPath, 'utf8');
    expect(() => registerFile('sample', 'clip', okFile, 'other-task', '1096', { repoRoot }))
      .toThrow(/match the planned task/);
    expect(() => registerFile('sample', 'clip', neutralFile, 'task-1', '1096', { repoRoot }))
      .toThrow(/match the planned task/);
    expect(() => setTaskFields('sample', ['clips.1096.action_id', '1180'], { repoRoot }))
      .toThrow(/conflicting action IDs/);
    expect(readFileSync(tasksPath, 'utf8')).toBe(before);
    const registered = registerFile('sample', 'clip', okFile, 'task-1', '1096', { repoRoot });
    expect(registered.entry.action_id).toBe(1096);
  });

  it('refuses to write RECEIPTS.json if any of the 32 excluded IDs appears in files or planned clips', () => {
    const repoRoot = makeTempRepo();
    const clipsDir = join(repoRoot, 'assets-source/meshy/sample/clips');
    mkdirSync(clipsDir, { recursive: true });
    const neutralFile = join(clipsDir, 'gentle-hop.glb');
    writeFileSync(neutralFile, Buffer.from('glTF-sample'));
    const receiptsPath = join(repoRoot, 'assets-source/meshy/RECEIPTS.json');

    for (const id of EXPECTED_EXCLUDED_IDS) {
      const badFileTasks = {
        schemaVersion: 1,
        dogs: { sample: { clips: {} } },
        files: [{
          dog: 'sample',
          kind: 'clip',
          path: 'assets-source/meshy/sample/clips/gentle-hop.glb',
          task_id: 'task-1',
          action_id: id,
          date: '2026-12-19',
        }],
      };
      expect(() => writeReceipts(badFileTasks, { repoRoot }), `receipts file ${id}`).toThrow(/refusing to write receipts/);
      expect(existsSync(receiptsPath)).toBe(false);

      const badClipTasks = {
        schemaVersion: 1,
        dogs: { sample: { clips: { [String(id)]: { name: 'Gentle Hop', slug: 'gentle-hop' } } } },
        files: [],
      };
      expect(() => writeReceipts(badClipTasks, { repoRoot }), `receipts clip ${id}`).toThrow(/refusing to write receipts/);
      expect(existsSync(receiptsPath)).toBe(false);
    }

    const okFile = join(clipsDir, '1096-gentle-meal.glb');
    writeFileSync(okFile, Buffer.from('glTF-sample'));
    const okTasks = plan(sampleConfig([{ id: 1096, name: 'Gentle Meal', slug: 'gentle-meal' }]), ['sample'], null, { repoRoot });
    const clip = okTasks.dogs.sample.clips[1096];
    clip.task_id = 'task-1';
    okTasks.files.push({ dog: 'sample', kind: 'clip', path: clip.file, task_id: clip.task_id, action_id: 1096 });
    const written = writeReceipts(okTasks, { repoRoot });
    expect(written).toHaveLength(1);
    expect(existsSync(receiptsPath)).toBe(true);
  });

  it('ties direct and renamed library bindings to one matching receipt for the same pack', () => {
    const path = 'assets-source/meshy/sample/clips/1096-eat.glb';
    const file = { dog: 'sample', kind: 'clip', path, actionId: 1096, sha256: 'b'.repeat(64) };
    const source = { kind: 'meshy', actionId: 1096, receipt: path };
    const config = {
      packId: 'sample', rig: 'meshy-quadruped-v1',
      libraryActions: [{ id: 1096, name: 'Dog-Eat', slug: 'eat', action: 'meshy_eat' }],
      receipts: { files: [file] },
    };
    expect(checkPackClips({ ...config, modelClips: ['meshy_eat'] })).toEqual([]);
    expect(checkPackClips({ ...config, modelClips: ['authored_meal'] })).toHaveLength(1);

    const renamed = { ...config, boundClips: ['gentle_meal'], modelClips: ['gentle_meal'] };
    expect(checkPackClips(renamed)).toEqual([expect.stringMatching(/recipe\.clipSources/)]);
    const withSource = { ...renamed, recipe: { clips: ['gentle_meal'], clipSources: { gentle_meal: source } } };
    expect(checkPackClips(withSource)).toEqual([]);
    for (const change of [{ actionId: 1095 }, { dog: 'other' }, { kind: 'walking' }, { path: 'other.glb' }, { sha256: '' }]) {
      expect(checkPackClips({ ...withSource, receipts: { files: [{ ...file, ...change }] } })).toHaveLength(1);
    }
    for (const change of [{ actionId: null }, { kind: 'authored' }, { receipt: '' }]) {
      const recipe = { clipSources: { gentle_meal: { ...source, ...change } } };
      expect(checkPackClips({ ...renamed, recipe })).toHaveLength(1);
    }
  });
});
