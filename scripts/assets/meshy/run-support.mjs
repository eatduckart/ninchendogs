/**
 * Fit the loaded part of a stride between its authored keys. A rotating leg
 * can bring the coat below the floor between two supported poses. Corrections
 * are [fractional key index, local x, y, z in mm] on the lower leg translations.
 * Sample the prepared coat at 240 Hz. At each contact use the inverse
 * parent transform to express the upward gap to the toe clearance plane
 * in local axes. Preserve each original key and only add samples as needed.
 * Keep all other tracks, including the root and the approved tail, as authored.
 */
export function applyRunSupport(document, { clip, offsetsMm }) {
  const motion = document.getRoot().listAnimations().find((a) => a.getName() === clip);
  if (!motion || !offsetsMm || !Object.keys(offsetsMm).length) throw new Error('Check the stride recipe.');

  for (const [joint, rows] of Object.entries(offsetsMm)) {
    const channel = motion.listChannels().find((c) =>
      c.getTargetPath() === 'translation' && c.getTargetNode().getName() === joint);
    const sampler = channel?.getSampler();
    if (sampler?.getInterpolation() !== 'LINEAR' || !rows.length ||
        motion.listChannels().some((c) => c !== channel && c.getSampler() === sampler)) {
      throw new Error('Check the support channel.');
    }
    const input = sampler.getInput();
    const output = sampler.getOutput();
    const times = input.getArray();
    if (times.length < 2 || output.getCount() !== times.length) throw new Error('Check the stride keys.');
    const last = times.length - 1;
    const keys = new Map(Array.from(times, (_, i) => [i, [0, 0, 0]]));
    let previous = -1;
    for (const [i, ...delta] of rows) {
      if (!Number.isFinite(i) || i < 0 || i <= previous || i > last ||
          delta.length !== 3 || !delta.every(Number.isFinite) || Math.hypot(...delta) > 5) {
        throw new Error('Check the support positions and key order.');
      }
      keys.set(i, delta);
      previous = i;
    }
    if (keys.get(0).some((v, i) => v !== keys.get(last)[i])) {
      throw new Error('The stride needs matching offsets at its join.');
    }

    const seconds = [];
    const translations = [];
    for (const [key, delta] of [...keys].sort(([a], [b]) => a - b)) {
      const lo = Math.floor(key);
      const hi = Math.ceil(key);
      const t = key - lo;
      const time = Math.fround(times[lo] + t * (times[hi] - times[lo]));
      if (seconds.length && time <= seconds.at(-1)) throw new Error('Choose distinct times for the support keys.');
      seconds.push(time);
      const a = output.getElement(lo, []);
      const b = output.getElement(hi, []);
      for (let j = 0; j < 3; j++) {
        translations.push(a[j] + t * (b[j] - a[j]) + delta[j] / 1000);
      }
    }
    // The input accessor is shared with other bones and can also span clips.
    sampler.setInput(input.clone().setArray(new Float32Array(seconds)));
    sampler.setOutput(output.clone().setArray(new Float32Array(translations)));
  }
}
