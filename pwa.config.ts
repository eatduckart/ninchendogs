import type { PluginOption } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * Service worker and offline caching. Placeholder until the platform module fills it in:
 * small precached shell, runtime-cached hashed asset packs, never answering /__/ URLs.
 */
export function pwaPlugin(): PluginOption {
  return VitePWA({
    registerType: 'prompt',
    injectRegister: false,
    manifest: false,
    workbox: {
      globPatterns: ['**/*.{js,css,html,woff2,svg,png,webmanifest}'],
      globIgnores: ['dogs/**', 'audio/**', 'decoders/**'],
      navigateFallbackDenylist: [/^\/__\//],
    },
  });
}
