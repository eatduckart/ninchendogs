/**
 * Mood is derived fresh every step from what the dog is doing, its wants and its care boost.
 * It can only ever be one of MOOD_IDS (guardrail 2): there is no path to any other feeling.
 */
import type { MoodId } from '../dogs/types';
import type { Mind } from './state';
import type { DogState } from './types';

/** Play this ready, with nothing else going on, reads as a little bored (allowed and gentle). */
const BORED_AT = 0.55;
export const SLEEPY_AT = 0.5;

/**
 * Sleepy shows only while a dog lies down or naps, settling in or settled, never as it rises: a tired dog
 * standing or sitting reads content, so half-closed eyes are only ever seen on a dog resting comfortably
 * (the portrayal checklist, 8.2 and 8.3: no head-bowed, half-closed eyes on a dog sitting up), and its lids
 * open as soon as it gets up.
 */
const restingComfortably = (dog: Pick<DogState, 'posture' | 'posturePhase'>): boolean =>
  (dog.posture === 'lie' || dog.posture === 'nap') && dog.posturePhase !== 'exit';

/**
 * `newMoods` is gate G1's `dogs.newMoods` (SimContext.newMoods): off, nothing reads as shy or
 * mischievous, and those moments show with the moods approved before G1.
 */
export function deriveMood(dog: Pick<DogState, 'wants' | 'attentive' | 'petting' | 'posture' | 'posturePhase'>, mind: Mind, now: number, newMoods = false): MoodId {
  const mood = moodFor(dog, mind, now);
  if (newMoods) return mood;
  return mood === 'shy' ? 'curious' : mood === 'mischievous' ? 'playful' : mood;
}

function moodFor(dog: Pick<DogState, 'wants' | 'attentive' | 'petting' | 'posture' | 'posturePhase'>, mind: Mind, now: number): MoodId {
  if (mind.moodHold && mind.moodHold.until > now) return mind.moodHold.mood;
  if (dog.petting) return mind.strokeQuality > 0.6 || dog.attentive > 0.4 ? 'happy' : 'content';
  if (dog.posture === 'nap' && dog.posturePhase !== 'exit') return 'sleepy';
  const r = mind.routine;
  switch (r.kind) {
    case 'toy':
      // Slipping off with a toy, or leading the player on a loop with it, is a little mischief.
      return r.stage === 'carry' ? 'proud' : r.stage === 'slip' || r.stage === 'tease' ? 'mischievous' : 'playful';
    case 'dodge':
      return r.leg < r.points.length ? 'mischievous' : 'playful';
    case 'invite':
      return r.stage === 'go' ? 'excited' : 'playful';
    case 'romp':
    case 'ask':
      return 'playful';
    case 'beg':
      return 'focused';
    case 'approach':
      // Shy only for the brief look from where it is; coming closer, it is curious.
      return r.stage === 'watch' ? 'shy' : 'curious';
    case 'food':
      return r.stage === 'sniff' ? 'curious' : r.stage === 'wait' || r.stage === 'hopeful' ? 'watchful' : 'focused';
    case 'watch':
      return 'watchful';
    case 'wander':
    case 'sniff':
    case 'look':
      return 'curious';
    case 'player':
      return r.called || dog.attentive > 0.3 ? 'happy' : 'content';
    default:
      break;
  }
  if (dog.wants.rest >= SLEEPY_AT && restingComfortably(dog)) return 'sleepy';
  if (dog.wants.play >= BORED_AT && r.kind === 'idle') return 'bored';
  return dog.attentive > 0.5 ? 'happy' : 'content';
}
