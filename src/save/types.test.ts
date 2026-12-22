import { expect, expectTypeOf, it } from 'vitest';
import { emptySave } from './schema';
import { SAVE_SCHEMA, WALLET_SCHEMA, type Save, type SaveV1, type SaveV2 } from './types';

it('keeps the original save and the wallet record distinct', () => {
  const original: SaveV1 = emptySave('device-a', 'build-1', 12);
  const furnished: SaveV2 = {
    ...original, schema: WALLET_SCHEMA, earned: 9,
    owned: { 'linen-box': { count: 2, paid: 8 } },
    placement: { chosenAt: 15, placed: [{ piece: 'linen-box', copy: 2, cell: { x: -4, z: 3 }, turns: 0 }] },
  };
  expect(original.schema).toBe(SAVE_SCHEMA);
  expect(original.schema).toBe(1);
  expect(furnished.schema).toBe(2);
  expectTypeOf<Save>().toEqualTypeOf<SaveV1 | SaveV2>();
  expectTypeOf<SaveV2>().not.toHaveProperty('balance');
  expectTypeOf<SaveV1>().not.toHaveProperty('earned');
  expectTypeOf<Omit<SaveV2, 'schema' | 'earned' | 'owned' | 'placement'>>().toEqualTypeOf<Omit<SaveV1, 'schema'>>();
});
