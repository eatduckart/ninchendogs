/**
 * Moves an AudioParam to `value` without a click: an exponential approach that is about 99%
 * there after `seconds`, or an exact jump when `seconds` is 0. `from` restarts the move from a
 * known value (a new track fades in from silence). Cancelling first keeps repeated calls from
 * stacking ramps.
 */
export function glide(param: AudioParam, value: number, at: number, seconds: number, from?: number): void {
  param.cancelScheduledValues(at);
  if (from !== undefined) param.setValueAtTime(from, at);
  if (seconds > 0) param.setTargetAtTime(value, at, seconds / 5);
  else param.setValueAtTime(value, at);
}
