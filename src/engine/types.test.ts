import { expectTypeOf, it } from 'vitest';
import type { ToyId } from '../game/ids';
import type { GameViewOptions } from './types';

it('lets the view ask about one toy at a time and leaves the question optional', () => {
  expectTypeOf<Pick<GameViewOptions, 'toyInHand'>>().toEqualTypeOf<{
    readonly toyInHand?: (toy: ToyId) => boolean;
  }>();
});

it('lets a home choose the nearer toss view and keeps the choice optional', () => {
  expectTypeOf<Pick<GameViewOptions, 'nearerToss'>>().toEqualTypeOf<{
    readonly nearerToss?: boolean;
  }>();
});
