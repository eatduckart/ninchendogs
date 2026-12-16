import { clipSeconds } from '../glb-summary.mjs';

/**
 * A carried toy follows the muzzle, but can roll about its crosswise grip as
 * it meets the boards. Counter part of the pitch about the socket's local X.
 * The centre, bind transform, jaw and every skinned joint stay as authored.
 * Frame numbers are zero-based, with the original pose at both endpoints.
 */
export function levelGrip(document, { socket, clips, fps, frames, hold, pitchDeg }) {
  const root = document.getRoot();
  const nodes = root.listNodes().filter((node) => node.getName() === socket);
  const [target] = nodes;
  if (nodes.length !== 1 || target.getMesh() || target.listChildren().length ||
      root.listSkins().some((skin) => skin.listJoints().includes(target))) {
    throw new Error('The grip needs its own socket at the end of the chain.');
  }
  const [start, end] = hold;
  if (![fps, frames, start, end].every(Number.isSafeInteger) || fps <= 0 ||
      !(0 < start && start <= end && end < frames) || !Number.isFinite(pitchDeg) || Math.abs(pitchDeg) > 90 ||
      !clips.length || new Set(clips).size !== clips.length) {
    throw new Error('Check the grip timing and pitch.');
  }
  const actions = clips.map((name) => root.listAnimations().find((a) => a.getName() === name));
  if (actions.some((a) => !a || Math.abs(clipSeconds(a) - frames / fps) > 1e-6 ||
      a.listChannels().some((channel) => channel.getTargetNode() === target))) {
    throw new Error('Check the grip clips against the original socket and timing.');
  }
  const [x, y, z, w] = target.getRotation();
  const times = [];
  const rotations = [];
  for (let frame = 0; frame <= frames; frame++) {
    const t = Math.min(1, frame / start, (frames - frame) / (frames - end));
    const halfAngle = pitchDeg * Math.PI / 360 * t * t * (3 - 2 * t);
    const s = Math.sin(halfAngle);
    const c = Math.cos(halfAngle);
    times.push(frame / fps);
    // Bind quaternion multiplied by [sin(halfAngle), 0, 0, cos(halfAngle)].
    rotations.push(x * c + w * s, y * c + z * s, z * c - y * s, w * c - x * s);
  }
  const buffer = root.listBuffers()[0];
  const track = (type, values) => document.createAccessor().setBuffer(buffer).setType(type).setArray(new Float32Array(values));
  const input = track('SCALAR', times);
  const output = track('VEC4', rotations);
  for (const action of actions) {
    const sampler = document.createAnimationSampler().setInput(input).setOutput(output).setInterpolation('LINEAR');
    const channel = document.createAnimationChannel().setTargetNode(target).setTargetPath('rotation').setSampler(sampler);
    action.addSampler(sampler).addChannel(channel);
  }
}
