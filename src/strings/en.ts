/**
 * Every player-facing string, in one file per language (D16: English only for now).
 *
 * Voice: gentle, sentence case, third person; invitations, never urgency. Nothing is ever
 * written as a dog: no first person, no speech. Dog names only ever arrive as arguments,
 * so a new dog pack needs no new copy here. lint.test.ts checks every entry, and every
 * caption, against the gentle-copy rules in lint.ts.
 */
import type { MoodId } from '../dogs/types';
import type { FoodId, ToyId, WantId } from '../game/ids';
import type { PetRegion } from '../sim/types';
import type { QualitySetting, ReducedMotionSetting } from '../config/settings';

/** Warm names for each want: always the mildest "ready for", never a need. */
const wants = {
  snack: 'ready for a snack',
  drink: 'ready for a drink',
  attention: 'would love some attention',
  play: 'ready to play',
  rest: 'ready for a rest',
  tidy: 'could use a tidy',
} as const satisfies Record<WantId, string>;

/** Shown in place of a want when a dog wants nothing in particular. */
const moods = {
  happy: 'happy',
  excited: 'excited',
  curious: 'curious',
  focused: 'focused',
  content: 'content',
  proud: 'proud',
  playful: 'playful',
  sleepy: 'sleepy',
  bored: 'a little bored',
  puzzled: 'mildly puzzled',
  watchful: 'calmly watchful',
} as const satisfies Record<MoodId, string>;

/** Labels for buttons and pickers. */
const foods = {
  kibble: 'Kibble',
  salmon: 'Salmon',
  chicken: 'Chicken',
  biscuit: 'Biscuit',
} as const satisfies Record<FoodId, string>;

/** The same foods inside a sentence. */
const foodNouns = {
  kibble: 'kibble',
  salmon: 'salmon',
  chicken: 'chicken',
  biscuit: 'biscuit',
} as const satisfies Record<FoodId, string>;

const toys = {
  ball: 'Ball',
  'purple-chicken': 'Purple chicken',
  rope: 'Rope toy',
} as const satisfies Record<ToyId, string>;

const toyNouns = {
  ball: 'ball',
  'purple-chicken': 'purple chicken',
  rope: 'rope toy',
} as const satisfies Record<ToyId, string>;

/** Keyed by OutfitDef.labelKey, plus the two choices every outfit picker offers. */
const outfitLabels: Readonly<Partial<Record<string, string>>> = {
  'outfit.seasonal': 'Follow the seasons',
  'outfit.none': 'No outfit',
  'outfit.everyday': 'Everyday',
  'outfit.halloween': 'Halloween',
  'outfit.christmas': 'Christmas',
  'outfit.winter': 'Winter',
};

/**
 * Third-person narration for the moments worth a caption. Each line describes what the dog
 * does; none speaks for the dog or judges it. A snub is about the food: the dog is holding
 * out for something special.
 */
const captions = {
  greet: (name: string) => `${name} comes over to say hello.`,
  eat: (name: string, food: string) => `${name} tucks into the ${food}.`,
  snub: (name: string, food: string) => `${name} sniffs the ${food} and holds out for something special.`,
  drink: (name: string) => `${name} has a drink of fresh water.`,
  petted: {
    head: (name: string) => `${name} leans into the head pats.`,
    chin: (name: string) => `${name} tips up for a chin scratch.`,
    back: (name: string) => `${name} settles in for a back scratch.`,
    belly: (name: string) => `${name} stretches out for a belly rub.`,
  } satisfies Record<PetRegion, (name: string) => string>,
  pickup: (name: string, toy: string) => `${name} picks up the ${toy}.`,
  drop: (name: string, toy: string) => `${name} sets the ${toy} down.`,
} as const;

export const en = {
  appName: 'ninchendogs',

  loading: {
    title: 'Getting things ready',
    percent: (pct: number) => `${pct}%`,
  },

  retry: {
    title: 'Getting things ready',
    body: 'This is taking a little longer than usual.',
    action: 'Try again',
  },

  hud: {
    openSettings: 'Settings',
    dogs: 'Dogs at home',
    /** Accessible name of a dog's chip: tapping it calls that dog over. */
    chip: (name: string) => `Call ${name}`,
    /** The button beside each chip: one slow stroke, for players not using touch. */
    pet: 'Pet',
    petDog: (name: string) => `Pet ${name}`,
  },

  care: {
    group: 'Care',
    food: 'Food',
    water: 'Water',
    toy: 'Toy',
    call: 'Call',
    chooseFood: 'Choose a food',
    chooseToy: 'Choose a toy',
    close: 'Close',
  },

  wants,
  moods,
  foods,
  foodNouns,
  toys,
  toyNouns,

  outfits: {
    title: 'Outfits',
    labels: outfitLabels,
    /** For an outfit whose label key has no entry above. */
    unnamed: 'Another outfit',
    forDog: (name: string) => `${name}'s outfit`,
  },

  settings: {
    title: 'Settings',
    close: 'Close settings',
    sound: {
      title: 'Sound',
      effects: 'Sound effects',
      music: 'Music',
      volume: 'Volume',
      volumeValue: (pct: number) => `${pct}%`,
    },
    display: {
      title: 'Motion and graphics',
      motion: 'Reduced motion',
      motionOptions: {
        system: 'Match this device',
        on: 'On',
        off: 'Off',
      } satisfies Record<ReducedMotionSetting, string>,
      graphics: 'Graphics',
      graphicsOptions: {
        auto: 'Automatic',
        low: 'Low',
        balanced: 'Balanced',
        high: 'High',
      } satisfies Record<QualitySetting, string>,
    },
    home: {
      title: "Who's home today",
      everyone: 'Everyone',
    },
    progress: {
      title: 'Your progress',
      save: 'Save a copy',
      load: 'Load a copy',
      loadNote: 'Loading a copy adds it to the progress here. Nothing is replaced.',
      saved: 'A copy has been saved.',
      saveTrouble: 'A copy could not be made just now. Try again in a moment.',
      loaded: 'The copy has been added to the progress here.',
      loadTrouble: 'That file could not be read. Nothing here has changed.',
      fileName: (date: string) => `ninchendogs-${date}.json`,
    },
    install: 'Install ninchendogs',
    about: {
      title: 'About',
      body: 'ninchendogs is a small, gentle dog-care game for family and friends.',
      privacyTitle: 'Privacy',
      privacy: 'Progress is saved on this device. Signing in to sync between devices arrives soon. No ads, no tracking.',
      version: (version: string) => `Version ${version}`,
    },
  },

  devMode: {
    on: 'Developer mode is on',
    off: 'Developer mode is off',
  },

  hints: {
    pet: 'Stroke a dog slowly for a gentle pat.',
    food: 'Tap Food to fill the bowl.',
    call: "Tap a dog's name to call them over.",
  },

  installHelp: {
    title: 'Add to your Home Screen',
    share: 'Tap Share',
    add: 'Choose Add to Home Screen',
    body: 'ninchendogs then opens full screen, like an app.',
    dismiss: 'Got it',
  },

  update: {
    ready: 'A fresh version of ninchendogs is ready.',
    refresh: 'Refresh',
    later: 'Later',
  },

  rotate: {
    title: 'Best held upright',
    body: 'Turn your phone upright to play.',
  },

  captions,
} as const;

export type Strings = typeof en;

/** An outfit's label, or a neutral fallback so a pack's raw key never reaches the screen. */
export function outfitLabel(labelKey: string): string {
  return en.outfits.labels[labelKey] ?? en.outfits.unnamed;
}
