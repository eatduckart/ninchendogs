import { expectTypeOf, it } from 'vitest';
import type { ToyId } from '../game/ids';
import type { GameViewOptions } from './types';

it('lets the view ask about one toy at a time and leaves the question optional', () => {
  expectTypeOf<Pick<GameViewOptions, 'toyInHand'>>().toEqualTypeOf<{
    readonly toyInHand?: (toy: ToyId) => boolean;
  }>();
});
