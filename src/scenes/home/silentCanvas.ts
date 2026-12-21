/**
 * The room paints a few textures on a 2D canvas; a NullEngine in Node has none, so a canvas that
 * accepts every drawing call and draws nothing stands in for it here.
 */
export function silentCanvas(): void {
  if ('OffscreenCanvas' in globalThis) return;
  const quiet: unknown = new Proxy(function quietCall() {}, {
    get: (_target, key) => (key === Symbol.toPrimitive ? () => 0 : quiet),
    set: () => true,
    apply: () => quiet,
  });
  (globalThis as Record<string, unknown>).OffscreenCanvas = class {
    constructor(public width: number, public height: number) {}
    getContext(): unknown {
      return quiet;
    }
  };
}
