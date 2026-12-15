/** Build identity, injected at build time by vite.config.ts. */
export const BUILD = __BUILD__;

export const APP_VERSION = '0.1.0';

/** Shown in Settings; tapping it seven times toggles dev mode (D8). */
export const VERSION_LABEL = `${APP_VERSION} · ${BUILD.sha}`;
