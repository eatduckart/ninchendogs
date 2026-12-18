/**
 * Tells the account when the page is hidden or visible again.
 *
 * Hidden: the device save is written first, then the account syncs what changed. That write can
 * still be settling when the page is back on screen (a phone may freeze a hidden page mid-write),
 * so a "hidden" that arrives after the page is visible again is dropped: a page on screen never
 * has its sync checks paused.
 */
export interface VisibilitySource {
  readonly visibilityState: DocumentVisibilityState;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
}

export function relayPageVisibility(
  doc: VisibilitySource,
  flush: () => Promise<unknown>,
  onChange: (hidden: boolean) => void,
): void {
  doc.addEventListener('visibilitychange', () => {
    if (doc.visibilityState !== 'hidden') {
      onChange(false);
      return;
    }
    const afterWrite = (): void => {
      if (doc.visibilityState === 'hidden') onChange(true);
    };
    void flush().then(afterWrite, afterWrite);
  });
}
