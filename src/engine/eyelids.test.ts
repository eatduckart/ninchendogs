import { describe, expect, it } from 'vitest';
import { companionsOf, eyeLayout, poseClosure, shownEyes, stepPose, type EyePose } from './eyelids';
import { lidWeights } from './vitals';

// A model with three graded lid keys, one blink key and an eye surface that settles back as the
// lid comes down (names are generic: any pack may use any names).
const graded = eyeLayout([['quarter'], ['half'], ['threeQuarter'], ['closed']], ['settle']);
// Poses from an authored blink in that style: [quarter, half, threeQuarter, closed, settle]. The
// lid keys cross-fade, and the settle shape leads the lid a little.
const BLINK_QUARTER: EyePose = [0.963, 0.037, 0, 0, 0.399];
const BLINK_THREE_QUARTER: EyePose = [0, 0.037, 0.963, 0, 1];
const BLINK_CLOSED: EyePose = [0, 0, 0, 1, 1];
const OPEN: EyePose = [0, 0, 0, 0, 0];
const lidTotal = (layout: typeof graded, pose: EyePose): number => pose.slice(0, layout.names.length - layout.companions.length).reduce((a, b) => a + b, 0);

describe('eye poses', () => {
  it('reads a closure back from the lid steps, the inverse of the graded lid weights', () => {
    for (const closure of [0, 0.1, 0.25, 0.4, 0.5, 0.77, 1]) {
      const pose = [...lidWeights(closure, 4), 0];
      expect(poseClosure(graded, pose)).toBeCloseTo(closure, 6);
      expect(poseClosure(graded, stepPose(graded, closure, [0]))).toBeCloseTo(closure, 6);
    }
    expect(poseClosure(graded, BLINK_CLOSED)).toBe(1);
  });

  it('never adds two complete closures on the same frame: the most closed whole pose shows', () => {
    const sleepy = stepPose(graded, 0.5, [0]);
    const shown = shownEyes(graded, OPEN, sleepy, BLINK_CLOSED);
    expect(shown).toBe(BLINK_CLOSED);
    expect(lidTotal(graded, shown!)).toBeCloseTo(1, 6);
    // Taking the largest value of each shape separately would show the half lid and the closed
    // lid together: two whole closures, which pushes the lid past closed.
    const perShape = sleepy.map((value, i) => Math.max(value, BLINK_CLOSED[i]));
    expect(lidTotal(graded, perShape)).toBeCloseTo(2, 6);
  });

  it('lowers the lids for an expression and leaves the other eye shapes as the clip has them', () => {
    const clip: EyePose = [0, 0, 0, 0, 0.12];
    const sleepy = stepPose(graded, 0.5, companionsOf(graded, clip));
    expect(sleepy).toEqual([0, 1, 0, 0, 0.12]);
    expect(shownEyes(graded, clip, sleepy, null)).toBe(sleepy);
    // A blink brings its own settle value once it shows.
    expect(companionsOf(graded, shownEyes(graded, clip, sleepy, BLINK_THREE_QUARTER)!)).toEqual([1]);
  });

  it("keeps the clip's own pose, untouched, while it is the most closed", () => {
    // The clip blinks on its own and is further closed than a light stroke or a starting blink.
    expect(shownEyes(graded, BLINK_THREE_QUARTER, stepPose(graded, 0.3, [0]), BLINK_QUARTER)).toBeNull();
    // Open clip, no expression, no blink: nothing to write.
    expect(shownEyes(graded, OPEN, null, null)).toBeNull();
  });

  it('never shows a starting blink more open than the expression it passes over', () => {
    const sleepy = stepPose(graded, 0.5, [0]);
    // The blink's first quarter is less closed than the sleepy lids: the sleepy lids stay.
    expect(shownEyes(graded, OPEN, sleepy, BLINK_QUARTER)).toBe(sleepy);
    expect(shownEyes(graded, OPEN, sleepy, BLINK_THREE_QUARTER)).toBe(BLINK_THREE_QUARTER);
  });

  it('prefers the clip, then the expression, when poses are just as closed', () => {
    const clip: EyePose = [0, 1, 0, 0, 0.2];
    const expression = stepPose(graded, 0.5, [0]);
    const blink: EyePose = [0, 1, 0, 0, 0.7];
    expect(shownEyes(graded, clip, expression, blink)).toBeNull();
    expect(shownEyes(graded, OPEN, expression, blink)).toBe(expression);
    // An open blink frame never replaces an open clip's own eye shapes.
    expect(shownEyes(graded, [0, 0, 0, 0, 0.3], null, OPEN)).toBeNull();
  });

  it('works with no companion shapes: the lid keys alone', () => {
    const plain = eyeLayout([['quarter'], ['half'], ['threeQuarter'], ['closed']], []);
    expect(plain.names).toEqual(['quarter', 'half', 'threeQuarter', 'closed']);
    expect(companionsOf(plain, [0, 0, 0, 0])).toEqual([]);
    const sleepy = stepPose(plain, 0.5, []);
    expect(sleepy).toEqual([0, 1, 0, 0]);
    const closed = [0, 0, 0, 1];
    expect(shownEyes(plain, [0, 0, 0, 0], sleepy, closed)).toBe(closed);
  });

  it('works with no graded lids: one blink key per eye, shown together', () => {
    const blinkOnly = eyeLayout([['blinkLeft', 'blinkRight']], []);
    for (const value of stepPose(blinkOnly, 0.3, [])) expect(value).toBeCloseTo(0.3, 9);
    // One eye further closed in the clip counts as that much closure.
    expect(poseClosure(blinkOnly, [0.2, 0.6])).toBeCloseTo(0.6, 9);
    const blink = stepPose(blinkOnly, 1, []);
    const shown = shownEyes(blinkOnly, [0, 0], stepPose(blinkOnly, 0.5, []), blink);
    expect(shown).toBe(blink);
    expect(Math.max(...shown!)).toBe(1);
  });

  it('lists a shape once, as a lid step, even when the authored blink also moves it', () => {
    const layout = eyeLayout([['half'], ['closed']], ['closed', 'settle', 'settle']);
    expect(layout.companions).toEqual(['settle']);
    expect(layout.names).toEqual(['half', 'closed', 'settle']);
  });
});
