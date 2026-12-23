/** A finer view step for rounds 7 and 8. The encoder still receives 24 pictures a second. */
import type { DogProbe } from '../../../../src/engine/types';
import { OPEN_MOST_S } from '../../../../src/engine/vitals';
import { SIM_HZ } from '../../../../src/sim/types';

interface Sample {
  dogs: readonly Pick<DogProbe, 'blink' | 'eyesOpen'>[];
  visitor: boolean;
}

export function lampClock(advance: (seconds: number) => Sample) {
  const hz = 120;
  let steps = 0;
  let maxOpen = 0;
  let maxOnset = 0;
  let firstVisit: number | null = null;
  let visitSteps = 0;
  return {
    frame() {
      for (let i = 0; i < 5; i++) {
        const { dogs, visitor } = advance(++steps / hz);
        if (dogs.length !== 2) throw new Error('Keep both subjects in every view step.');
        for (const { blink, eyesOpen } of dogs) {
          // The counter holds its onset value until the blink finishes.
          const open = eyesOpen.seconds;
          if (!Number.isFinite(open) || open < 0) throw new Error('Check the eye reading.');
          if (blink === null) maxOpen = Math.max(maxOpen, open);
          else maxOnset = Math.max(maxOnset, open);
          if (maxOpen > OPEN_MOST_S || maxOnset > OPEN_MOST_S + 2 / SIM_HZ) {
            throw new Error(`Hold the study for a timing check at step ${steps} (open ${maxOpen}, onset ${maxOnset}).`);
          }
        }
        if (visitor) {
          firstVisit ??= steps;
          if (steps !== firstVisit + visitSteps) throw new Error('Keep one uninterrupted visit.');
          visitSteps++;
        }
      }
    },
    report: () => ({ hz, steps, maxOpen, maxOnset, firstVisit, visitSteps }),
  };
}
