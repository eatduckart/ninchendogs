/** The two bundles the night cases serve, and their ports. Both folders are ignored by git. */
import { fileURLToPath } from 'node:url';

const root = (path: string): string => fileURLToPath(new URL(`../../${path}`, import.meta.url)).replace(/[\\/]$/, '');

export const ROOT = root('.');
/** What `npm run build:bundle` makes, the same bundle the day's smoke tests open. */
export const TODAY_BUNDLE = root('dist');
/** The same source built once more under another label, for the update case. */
export const NEXT_BUNDLE = root('dev-dist/next');
export const NEXT_LABEL = 'nextone';

/** Each worker opens its own site from here up, so a few can run side by side. */
export const PORT = Number(process.env.NINCHENDOGS_E2E_PORT) || 5390;
