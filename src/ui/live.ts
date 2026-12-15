/**
 * A polite live-region writer. Lines announced in the same tick are joined into one update,
 * because a screen reader reads only the newest content of the region: two quick captions
 * must not cut each other off.
 */
export function createLiveAnnouncer(
  el: Pick<HTMLElement, 'textContent'>,
  schedule: (run: () => void) => void = queueMicrotask,
): (text: string) => void {
  let pending: string[] = [];
  return (text) => {
    if (!text) return;
    if (!pending.length) {
      schedule(() => {
        el.textContent = pending.join(' ');
        pending = [];
      });
    }
    pending.push(text);
  };
}
