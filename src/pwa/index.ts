/**
 * Installable and offline: service worker updates that wait for the player, the install
 * offer, where the game runs, and storage tools for Settings and the dev panel.
 * The service worker itself is configured in pwa.config.ts.
 */
export {
  applyUpdate,
  registerServiceWorker,
  setBeforeUpdate,
  updateReady,
  type ApplyUpdateOutcome,
} from './update';
export { installAvailable, promptInstall } from './install';
export { isInAppBrowser, isIos, isStandalone } from './platform';
export { keepForOffline } from './offline';
export { clearCaches, requestPersistentStorage, serviceWorkerInfo } from './storage';
