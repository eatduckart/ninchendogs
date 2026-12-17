import { clipSeconds } from '../glb-summary.mjs';

/**
 * A carried toy follows the muzzle, but can roll about its crosswise grip as
 * it meets the boards. Counter the pitch about local X and optionally ease
 * the bank around the forward axis of the toy (local -Y on these sockets).
 * An optional offset in parent axes centres the grip during the low pose.
 * The bind transform, jaw and every skinned joint stay as authored.
 * Frame numbers are zero-based, with the original pose at both endpoints.
 */
export function levelGrip(document, { socket, clips, fps, frames, hold, pitchDeg, rollDeg = 0, offsetMm }) {
  const root = document.getRoot();
  const nodes = root.listNodes().filter((node) => node.getName() === socket);
  const [target] = nodes;
  if (nodes.length !== 1 || target.getMesh() || target.listChildren().length ||
      root.listSkins().some((skin) => skin.listJoints().includes(target))) {
    throw new Error('The grip needs its own socket at the end of the chain.');
  }
  const [start, end] = hold;
  if (![fps, frames, start, end].every(Number.isSafeInteger) || fps <= 0 ||
      !(0 < start && start <= end && end < frames) ||
      ![pitchDeg, rollDeg].every((v) => Number.isFinite(v) && Math.abs(v) <= 90) ||
      (offsetMm && (offsetMm.length !== 3 || !offsetMm.every(Number.isFinite))) ||
      !clips.length || new Set(clips).size !== clips.length) {
    throw new Error('Check the grip timing and angles.');
  }
  const actions = clips.map((name) => root.listAnimations().find((a) => a.getName() === name));
  if (actions.some((a) => !a || Math.abs(clipSeconds(a) - frames / fps) > 1e-6 ||
      a.listChannels().some((channel) => channel.getTargetNode() === target))) {
    throw new Error('Check the grip clips against the original socket and timing.');
  }
  const [x, y, z, w] = target.getRotation();
  const times = [];
  const rotations = [];
  const centre = target.getTranslation();
  const positions = [];
  for (let frame = 0; frame <= frames; frame++) {
    const t = Math.min(1, frame / start, (frames - frame) / (frames - end));
    const halfAngle = pitchDeg * Math.PI / 360 * t * t * (3 - 2 * t);
    const s = Math.sin(halfAngle);
    const c = Math.cos(halfAngle);
    times.push(frame / fps);
    if (offsetMm) {
      const weight = t * t * (3 - 2 * t);
      for (let i = 0; i < 3; i++) positions.push(centre[i] + offsetMm[i] * weight / 1000);
    }
    // Apply pitch, then roll to the bind quaternion. A pitch-only recipe
    // retains its exact values when no bank correction is needed.
    const px = x * c + w * s;
    const py = y * c + z * s;
    const pz = z * c - y * s;
    const pw = w * c - x * s;
    const halfRoll = rollDeg * Math.PI / 360 * t * t * (3 - 2 * t);
    const r = Math.sin(halfRoll);
    const h = Math.cos(halfRoll);
    rotations.push(px * h + pz * r, py * h - pw * r, pz * h - px * r, pw * h + py * r);
  }
  const buffer = root.listBuffers()[0];
  const track = (type, values) => document.createAccessor().setBuffer(buffer).setType(type).setArray(new Float32Array(values));
  const input = track('SCALAR', times);
  const output = track('VEC4', rotations);
  const translation = offsetMm && track('VEC3', positions);
  for (const action of actions) {
    for (const [path, values] of [['rotation', output], ['translation', translation]]) {
      if (!values) continue;
      const sampler = document.createAnimationSampler().setInput(input).setOutput(values).setInterpolation('LINEAR');
      const channel = document.createAnimationChannel().setTargetNode(target).setTargetPath(path).setSampler(sampler);
      action.addSampler(sampler).addChannel(channel);
    }
  }
}
