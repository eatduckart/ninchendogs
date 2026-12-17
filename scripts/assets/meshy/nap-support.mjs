/**
 * Vitals use the keyed range of the breath morph even when playback is paused.
 * Keep the curl's starting and ending values and use more of the existing
 * morph on the inhale. No changes to geometry, eyelids or other clips.
 */
export function shapeBreath(document, { hold, morph, peak }) {
  const clip = document.getRoot().listAnimations().find((a) => a.getName() === hold);
  const tracks = clip?.listChannels().filter((c) => c.getTargetPath() === 'weights');
  if (tracks?.length !== 1 || !Number.isFinite(peak) || peak > 8) throw new Error('Check the resting breath.');
  const [channel] = tracks;
  const mesh = channel.getTargetNode().getMesh();
  const names = mesh.getExtras().targetNames ?? mesh.listPrimitives()[0].listTargets().map((t) => t.getName());
  const index = names.indexOf(morph);
  const sampler = channel.getSampler();
  const output = sampler.getOutput();
  const values = output.getArray().slice();
  const curve = values.filter((_, i) => i % names.length === index);
  const lo = Math.min(...curve);
  const hi = Math.max(...curve);
  if (index < 0 || sampler.getInterpolation() !== 'LINEAR' || curve.length !== sampler.getInput().getCount()
      || !(lo < hi && lo < peak) || curve[0] !== lo || curve.at(-1) !== lo) {
    throw new Error('Check the resting breath range and joins.');
  }
  for (let i = index; i < values.length; i += names.length) {
    values[i] = lo + (values[i] - lo) * (peak - lo) / (hi - lo);
  }
  sampler.setOutput(output.clone().setArray(values));
}

/**
 * Keep the turning steps grounded. Millimetres of lift per original key,
 * fitted to the lowest skinned point at 120 Hz with a smooth height curve.
 * Use a Y-up rig, preserve both joins and keep all horizontal motion.
 */
export function levelTurn(document, { clip, joint, offsetsMm }) {
  const action = document.getRoot().listAnimations().find((a) => a.getName() === clip);
  const channel = action?.listChannels().find((c) =>
    c.getTargetPath() === 'translation' && c.getTargetNode().getName() === joint);
  const sampler = channel?.getSampler();
  if (sampler?.getInterpolation() !== 'LINEAR' ||
      action.listChannels().some((c) => c !== channel && c.getSampler() === sampler) ||
      offsetsMm.length !== sampler.getOutput().getCount() || offsetsMm[0] !== 0 || offsetsMm.at(-1) !== 0 ||
      offsetsMm.some((h) => !Number.isFinite(h) || Math.abs(h) > 16) ||
      sampler.getInput().getArray().some((t, i) => Math.abs(t - i / 30) > 1e-6)) {
    throw new Error('Check the turn, its timing and the support heights.');
  }

  const track = sampler.getOutput();
  const values = track.getArray().slice();
  offsetsMm.forEach((h, i) => { values[3 * i + 1] += h / 1000; });
  sampler.setOutput(track.clone().setArray(values));
}
