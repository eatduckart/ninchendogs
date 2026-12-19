#!/usr/bin/env node
// Meshy re-rig pipeline bookkeeping. Dog-agnostic: every dog comes from dogs.json.
//
//   node scripts/assets/meshy/pipeline.mjs check <action_id> [name]
//        verify an action against the shared excluded list (denied-actions.json) before requesting it
//   node scripts/assets/meshy/pipeline.mjs plan [dog...]      check the action list against the
//        excluded list and give every planned paid call a fixed request_id (kept in tasks.json), so
//        a ledger entry can name it before submission and a retry can reuse it
//   node scripts/assets/meshy/pipeline.mjs plan <dog> --pose <name>
//        the same for a posed upload (bake_static.py --pose <name>, folder upload-<name>): its own
//        upload, texture and rig-check records under posed.<name>; rig and clips stay per dog
//   node scripts/assets/meshy/pipeline.mjs set <dog> <path> <value> [<path> <value>...]
//        record a field, e.g. `set <dog> texture.task_id 0193...` or `set <dog> clips.1095.status SUCCEEDED`
//   node scripts/assets/meshy/pipeline.mjs file <dog> <kind> <path> <task_id> [action_id]
//        register a downloaded file (kind: rigged-character | walking | running | clip | ...)
//   node scripts/assets/meshy/pipeline.mjs show [dog]
//   node scripts/assets/meshy/pipeline.mjs receipts          write assets-source/meshy/RECEIPTS.json
//
// Meshy calls themselves are made by an operator through the Meshy MCP tools; this file only
// guards and records them. It never talks to the network.

import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { actionId, checkTasksAndReceipts, deniedReason } from './denylist.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const defaultRepoRoot = resolve(here, '..', '..', '..');
const defaultConfigPath = join(here, 'dogs.json');
const defaultOutRoot = join(defaultRepoRoot, 'assets-source', 'meshy');

const PRICES = { texture: 10, rigCheck: 1, rig: 5, clip: 3 };

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
const writeJson = (p, v) => {
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, `${JSON.stringify(v, null, 2)}\n`);
};
const today = () => new Date().toISOString().slice(0, 10);
const relOf = (repoRoot, p) => relative(repoRoot, resolve(repoRoot, p)).split('\\').join('/');
const sha256 = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');

function pathsFrom({ repoRoot = defaultRepoRoot } = {}) {
  const outRoot = join(repoRoot, 'assets-source', 'meshy');
  return { repoRoot, outRoot, tasksPath: join(outRoot, 'tasks.json'), receiptsPath: join(outRoot, 'RECEIPTS.json') };
}

export { deniedReason };

export function loadConfig() {
  return readJson(defaultConfigPath);
}

export function assertAllowedAction(action) {
  const reason = deniedReason(action);
  if (reason || !actionId(action.id)) throw new Error(reason ?? 'action id must be a positive integer');
}

export function loadTasks(opts) {
  const { tasksPath } = pathsFrom(opts);
  return existsSync(tasksPath) ? readJson(tasksPath) : { schemaVersion: 1, dogs: {}, files: [] };
}

function planPose(config, tasks, dogId, pose, paths) {
  const dog = config.dogs[dogId];
  if (!dog?.uploadPoses?.[pose]) throw new Error(`no uploadPoses.${pose} for ${dogId} in dogs.json`);
  const upload = join(paths.outRoot, dogId, `upload-${pose}`, 'static.glb');
  const p = ((tasks.dogs[dogId] ??= {}).posed ??= {})[pose] ??= {};
  p.upload ??= { file: relOf(paths.repoRoot, upload), bytes: null, sha256: null, upload_id: null };
  if (existsSync(upload)) Object.assign(p.upload, { bytes: statSync(upload).size, sha256: sha256(upload) });
  p.texture ??= { request_id: randomUUID(), credits: PRICES.texture, ...config.meshyDefaults.texture,
    texture_prompt: dog.texturePrompt, task_id: null, status: null };
  p.rigCheck ??= { request_id: randomUUID(), credits: PRICES.rigCheck, task_id: null, status: null };
  return p;
}

export function plan(config, dogIds, pose = null, opts = {}) {
  const paths = pathsFrom(opts);
  const tasks = loadTasks(paths);
  const problems = checkTasksAndReceipts({ libraryActions: config.libraryActions, tasks });
  if (problems.length) throw new Error(`refusing to plan:\n${problems.join('\n')}`);
  for (const dogId of dogIds) {
    const dog = config.dogs[dogId];
    if (!dog) throw new Error(`unknown dog ${dogId}`);
    if (pose) planPose(config, tasks, dogId, pose, paths);
    const upload = join(paths.outRoot, dogId, 'upload', 'static.glb');
    const t = (tasks.dogs[dogId] ??= {});
    t.upload ??= { file: relOf(paths.repoRoot, upload), bytes: null, sha256: null, upload_id: null };
    if (existsSync(upload)) Object.assign(t.upload, { bytes: statSync(upload).size, sha256: sha256(upload) });
    t.texture ??= { request_id: randomUUID(), credits: PRICES.texture, ...config.meshyDefaults.texture,
      texture_prompt: dog.texturePrompt, task_id: null, status: null };
    t.rigCheck ??= { request_id: randomUUID(), credits: PRICES.rigCheck, task_id: null, status: null };
    t.rig ??= { request_id: randomUUID(), credits: PRICES.rig, animation_type: dog.meshy.animationType,
      height_meters: dog.heightMeters, task_id: null, status: null };
    t.clips ??= {};
    for (const a of config.libraryActions) {
      t.clips[a.id] ??= { request_id: randomUUID(), credits: PRICES.clip, name: a.name, slug: a.slug,
        file: relOf(paths.repoRoot, join(paths.outRoot, dogId, 'clips', `${a.id}-${a.slug}.glb`)), task_id: null, status: null };
    }
  }
  writeJson(paths.tasksPath, tasks);
  return tasks;
}

function setPath(obj, path, value) {
  const keys = path.split('.');
  if (keys.some((k) => !k || k === '__proto__' || k === 'constructor' || k === 'prototype')
    || (keys[0] === 'clips' && keys.length < 3)) throw new Error('set expects a task field');
  let cur = obj;
  for (const k of keys.slice(0, -1)) cur = cur[k] ??= {};
  let v = value;
  if (value === 'null') v = null;
  else if (/^-?\d+(\.\d+)?$/.test(value) && !/^0\d/.test(value)) v = Number(value);
  cur[keys.at(-1)] = v;
}

export function setTaskFields(dogId, pairs, opts = {}) {
  const paths = pathsFrom(opts);
  if (pairs.length % 2 !== 0) throw new Error('set expects <path> <value> pairs');
  const tasks = loadTasks(paths);
  if (!tasks.dogs[dogId]) throw new Error(`no tasks for ${dogId}; run plan first`);
  for (let i = 0; i < pairs.length; i += 2) setPath(tasks.dogs[dogId], pairs[i], pairs[i + 1]);
  const problems = checkTasksAndReceipts({ tasks });
  if (problems.length) throw new Error(`refusing to record excluded action:\n${problems.join('\n')}`);
  writeJson(paths.tasksPath, tasks);
  return tasks;
}

export function registerFile(dogId, kind, filePath, taskId, rawId, opts = {}) {
  const paths = pathsFrom(opts);
  const parsed = actionId(rawId);
  if (rawId != null && !parsed) throw new Error('refusing file registration: action id must be a positive integer');
  const entry = {
    dog: dogId,
    kind,
    path: relOf(paths.repoRoot, filePath),
    task_id: taskId,
    action_id: parsed,
    date: today(),
  };
  const tasks = loadTasks(paths);
  tasks.files = tasks.files.filter((f) => f.path !== entry.path).concat(entry);
  const problems = checkTasksAndReceipts({ tasks });
  if (problems.length) throw new Error(`refusing file registration:\n${problems.join('\n')}`);
  const abs = resolve(paths.repoRoot, entry.path);
  const result = { entry, bytes: statSync(abs).size, sha256: sha256(abs) };
  writeJson(paths.tasksPath, tasks);
  return result;
}

export function writeReceipts(tasks, opts = {}) {
  const paths = pathsFrom(opts);
  const preflight = checkTasksAndReceipts({ tasks });
  if (preflight.length) throw new Error(`refusing to write receipts:\n${preflight.join('\n')}`);

  const files = tasks.files.map((f) => {
    const abs = resolve(paths.repoRoot, f.path);
    if (!existsSync(abs)) throw new Error(`missing downloaded file ${f.path}`);
    return { path: f.path, bytes: statSync(abs).size, sha256: sha256(abs), meshyTaskId: f.task_id,
      actionId: f.action_id ?? null, kind: f.kind, dog: f.dog, date: f.date };
  });
  const receiptProblems = checkTasksAndReceipts({ tasks, receipts: { files } });
  if (receiptProblems.length) throw new Error(`refusing to write receipts:\n${receiptProblems.join('\n')}`);

  const uploads = Object.entries(tasks.dogs).flatMap(([dog, t]) => [[dog, t, null],
    ...Object.entries(t.posed ?? {}).map(([pose, p]) => [dog, p, pose])]);
  const inputs = uploads.filter(([, t]) => t.upload?.upload_id).map(([dog, t, pose]) => {
    const abs = resolve(paths.repoRoot, t.upload.file);
    return { path: t.upload.file, bytes: statSync(abs).size, sha256: sha256(abs), dog, ...(pose ? { pose } : {}),
      meshyUploadId: t.upload.upload_id, consumedByTask: t.texture?.task_id ?? null, date: t.upload.uploaded ?? null };
  });
  const payload = {
    schemaVersion: 1,
    generated: today(),
    note: 'Meshy outputs as downloaded (unaltered). Inputs are the static bakes uploaded to Meshy; '
      + 'their transforms are in <dog>/upload/bake-transform.json, and the rig offsets in <dog>/rig/rig-transform.json.',
    inputs,
    files,
  };
  writeJson(paths.receiptsPath, payload);
  return files;
}

function main(argv) {
  const [cmd, ...rest] = argv;
  const config = loadConfig();
  if (cmd === 'check') {
    const [actionId, ...nameParts] = rest;
    if (!actionId) throw new Error('usage: pipeline.mjs check <action_id> [name]');
    assertAllowedAction({ id: actionId, name: nameParts.join(' ') });
    console.log('Action is clear of the excluded list. Check the review list before use.');
  } else if (cmd === 'plan') {
    const at = rest.indexOf('--pose');
    const pose = at >= 0 ? rest[at + 1] : null;
    const dogs = at >= 0 ? rest.filter((_, i) => i !== at && i !== at + 1) : rest;
    if (pose && !dogs.length) throw new Error('plan --pose needs a dog');
    const tasks = plan(config, dogs.length ? dogs : Object.keys(config.dogs), pose);
    for (const [id, t] of Object.entries(tasks.dogs)) {
      const clipCredits = Object.keys(t.clips).length * PRICES.clip;
      console.log(`${id}: texture ${t.texture.request_id} | rigCheck ${t.rigCheck.request_id} | rig ${t.rig.request_id}`
        + ` | ${Object.keys(t.clips).length} clips (${clipCredits} credits)`);
      for (const [name, p] of Object.entries(t.posed ?? {})) {
        console.log(`${id} posed ${name}: upload ${p.upload.file} ${p.upload.sha256} | texture ${p.texture.request_id}`
          + ` | rigCheck ${p.rigCheck.request_id}`);
      }
    }
  } else if (cmd === 'set') {
    const [dogId, ...pairs] = rest;
    setTaskFields(dogId, pairs);
  } else if (cmd === 'file') {
    const [dogId, kind, path, taskId, actionId] = rest;
    const result = registerFile(dogId, kind, path, taskId, actionId);
    console.log(`${result.entry.path} ${result.bytes} ${result.sha256}`);
  } else if (cmd === 'show') {
    const tasks = loadTasks();
    console.log(JSON.stringify(rest[0] ? tasks.dogs[rest[0]] : tasks, null, 2));
  } else if (cmd === 'receipts') {
    const files = writeReceipts(loadTasks());
    console.log(`wrote ${relOf(defaultRepoRoot, join(defaultOutRoot, 'RECEIPTS.json'))} (${files.length} files)`);
  } else {
    console.log('usage: pipeline.mjs check|plan|set|file|show|receipts (see the header)');
    process.exitCode = 2;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
