/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

/** Injected by vite.config.ts `define`. */
declare const __BUILD__: { readonly sha: string; readonly time: string; readonly channel: string };

interface ImportMetaEnv {
  /** '1' points a dev build at the Auth and Firestore emulators (on this machine only). */
  readonly VITE_NINCHENDOGS_EMULATORS?: string;
}
