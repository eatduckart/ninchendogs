import { SAVE_SCHEMA, WALLET_SCHEMA, type Save, type SaveV2 } from './types';

/** Provisional until G14. No name or price is part of a save. */
export const WELCOME = 10;

export function withWallet(save: Save): SaveV2 {
  return save.schema === WALLET_SCHEMA ? save : { ...save, schema: WALLET_SCHEMA, earned: 0, owned: {}, placement: null };
}

export function hasWalletData(save: Save): boolean {
  return save.schema === WALLET_SCHEMA && (save.earned > 0 || Object.keys(save.owned).length > 0 || save.placement !== null);
}

/** Reading a copy can immediately write a backup. Keep both readable by the first build. */
export function wireSave(save: Save): Save {
  if (save.schema === SAVE_SCHEMA || hasWalletData(save)) return save;
  const { earned: _earned, owned: _owned, placement: _placement, ...base } = save;
  return { ...base, schema: SAVE_SCHEMA };
}

/** Add and subtract exactly even if several individually safe totals exceed the safe range together. */
export function spendable(save: Save): number {
  if (save.schema === SAVE_SCHEMA) return WELCOME;
  let amount = BigInt(WELCOME) + BigInt(save.earned);
  for (const { paid } of Object.values(save.owned)) amount -= BigInt(paid);
  return Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Number(amount)));
}
