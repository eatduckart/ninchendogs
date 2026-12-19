/** Shared by planning, file registration, receipts, model builds and pack checks. */
import { readFileSync } from 'node:fs';

const list = JSON.parse(readFileSync(new URL('./denied-actions.json', import.meta.url), 'utf8'));
const excluded = new Set(list.ids);
const patterns = list.namePatterns.map((p) => p.toLowerCase());
const baseName = (path) => path?.replace(/\\/g, '/').split('/').at(-1);
const clipFolder = (path) => /(?:^|[\\/])clips[\\/]/i.test(path);

export function loadDeniedActions() {
  return { ids: [...list.ids], namePatterns: [...patterns] };
}

/** A numeric string is normal for a CLI argument or the key of a planned clip. */
export function actionId(raw) {
  const value = typeof raw === 'string' && /^\d+$/.test(raw.trim()) ? Number(raw) : raw;
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

export function deniedReason({ id, name, slug, action, file, path }) {
  if (id != null && !actionId(id)) return 'action id must be a positive integer';
  if (excluded.has(actionId(id))) return `action ${id} is on the excluded list`;
  for (const field of [name, slug, action, baseName(file), baseName(path)]) {
    if (!field) continue;
    const text = String(field).toLowerCase().replace(/[-_]+/g, ' ');
    const pattern = patterns.find((p) => text.includes(p));
    if (pattern) return `clip name matches excluded pattern "${pattern}"`;
    const match = text.match(/\d+/g)?.map(Number).find((n) => excluded.has(n));
    if (match) return `clip name references excluded action ${match}`;
  }
  return null;
}

export function checkFileEntry(entry) {
  const id = actionId(entry.actionId ?? entry.action_id);
  const errors = [];
  for (const raw of [entry.actionId, entry.action_id]) {
    if (raw == null) continue;
    const reason = deniedReason({ id: raw });
    if (reason) errors.push(reason);
    else if (actionId(raw) !== id) errors.push('conflicting action IDs');
  }
  if (entry.kind === 'clip' || clipFolder(entry.path) || id) {
    if (entry.kind !== 'clip') errors.push('library clips must be registered as clips');
    if (!id) errors.push('clip registration must include its action id');
    if (!entry.path) errors.push('clip registration needs a file path');
    const reason = deniedReason({ path: entry.path });
    if (reason) errors.push(reason);
    const leading = /^(\d+)(?:[-_.]|$)/.exec(baseName(entry.path));
    if (leading && Number(leading[1]) !== id) errors.push('filename does not match recorded action id');
  }
  return errors;
}

/** Check the recorded ID as well as the file. A neutral filename is not proof of origin. */
export function checkTasksAndReceipts({ libraryActions = [], tasks, receipts }) {
  const problems = [];
  for (const action of libraryActions) {
    const reason = deniedReason(action);
    if (reason || !actionId(action.id)) problems.push(reason ?? 'library action needs an id');
  }
  for (const record of Object.values(tasks?.dogs ?? {})) {
    for (const [key, clip] of Object.entries(record.clips ?? {})) {
      const reason = deniedReason({ ...clip, id: key });
      if (reason || !actionId(key)) problems.push(reason ?? 'planned clip needs an id');
      for (const alias of [clip.id, clip.actionId, clip.action_id]) {
        if (alias != null && actionId(alias) !== actionId(key)) problems.push('planned clip has conflicting action IDs');
      }
      if (clip.file) problems.push(...checkFileEntry({ kind: 'clip', path: clip.file, actionId: key }));
    }
  }
  for (const entry of [...(tasks?.files ?? []), ...(receipts?.files ?? [])]) {
    problems.push(...checkFileEntry(entry));
    if (entry.kind !== 'clip' || !tasks) continue;
    const id = actionId(entry.actionId ?? entry.action_id);
    const plan = tasks.dogs?.[entry.dog]?.clips?.[id];
    const taskId = entry.meshyTaskId ?? entry.task_id;
    if (!taskId || plan?.task_id !== taskId || plan?.file !== entry.path) {
      problems.push(`clip ${id} must match the planned task and file for this pack`);
    }
  }
  return problems;
}

/**
 * The shipped recipes already name their authored, carried and retargeted motions.
 * New library clips keep their library name or carry an explicit receipt when renamed.
 */
export function checkPackClips({
  packId, rig, boundClips = [], modelClips = [], recipe, libraryActions = [], receipts,
}) {
  const problems = [];
  const local = new Set(recipe?.clips ?? []);
  const origins = recipe?.clipSources ?? {};
  const clips = new Set([...boundClips, ...modelClips, ...local, ...Object.keys(origins)]);
  const files = (receipts?.files ?? []).filter((f) => f.dog === packId && f.kind === 'clip');
  for (const clip of clips) {
    const source = Object.hasOwn(origins, clip) ? origins[clip] : undefined;
    const action = libraryActions.find((a) => a.action === clip);
    const reason = deniedReason({ name: clip, id: source?.actionId, path: source?.receipt });
    if (reason) {
      problems.push(reason);
      continue;
    }
    const fromLibrary = action || clip.startsWith('meshy_');
    if (source === undefined && !fromLibrary) {
      if (rig === 'meshy-quadruped-v1' && !(local.has(clip) && /^(authored|carried|retarget)_/.test(clip))) {
        problems.push(`clip "${clip}" needs an origin in recipe.clipSources`);
      }
      continue;
    }
    if (source !== undefined && (source?.kind !== 'meshy' || !source.receipt || !actionId(source.actionId)
        || source.action_id != null || source.id != null)) {
      problems.push(`recipe.clipSources.${clip} needs a Meshy actionId and receipt`);
      continue;
    }

    const id = actionId(source?.actionId ?? action?.id);
    const listed = libraryActions.find((a) => actionId(a.id) === id);
    if (!id || !listed || deniedReason(listed) || (action && actionId(action.id) !== id)) {
      problems.push(`clip "${clip}" needs a matching reviewed library action`);
      continue;
    }
    const matches = files.filter((file) => actionId(file.actionId) === id
      && (!source || file.path === source.receipt));
    if (matches.length !== 1 || !/^[a-f0-9]{64}$/.test(matches[0].sha256 ?? '')) {
      problems.push(`clip "${clip}" needs one matching source receipt for this pack`);
      continue;
    }
    problems.push(...checkFileEntry(matches[0]));
  }
  return problems;
}
