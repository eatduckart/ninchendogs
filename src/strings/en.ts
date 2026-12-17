/**
 * Every player-facing string, in one file per language (D16: English only for now).
 *
 * Voice: gentle, sentence case, third person; invitations, never urgency. Nothing is ever
 * written as a dog: no first person, no speech. Dog names only ever arrive as arguments,
 * and no line carries a pronoun for a dog, so a new dog pack needs no new copy here.
 * lint.test.ts checks every entry, and every caption, against the gentle-copy rules in lint.ts.
 */
import type { HabitId, LaterHabitId, MoodId } from '../dogs/types';
import type { FoodId, ToyId, WantId } from '../game/ids';
import type { PetRegion } from '../sim/types';
import type { QualitySetting, ReducedMotionSetting } from '../config/settings';

/**
 * What a dog would like right now, read by screen readers only, as the description of the dog's
 * focus-only Pet button: always the mildest "ready for", never a need. Nothing on screen shows it.
 */
const wants = {
  snack: (name: string) => `${name} is ready for a snack.`,
  drink: (name: string) => `${name} is ready for a drink.`,
  attention: (name: string) => `${name} would love some attention.`,
  play: (name: string) => `${name} is ready to play.`,
  rest: (name: string) => `${name} is ready for a rest.`,
  tidy: (name: string) => `${name} could use a tidy.`,
} as const satisfies Record<WantId, (name: string) => string>;

/** A word or two for each mood, for the screen-reader line "<name> seems <mood>." (dogKeys.seems). */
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
  shy: 'a little shy',
  mischievous: 'up to something',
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
  macaron: 'Macaron ball',
} as const satisfies Record<ToyId, string>;

const toyNouns = {
  ball: 'ball',
  'purple-chicken': 'purple chicken',
  rope: 'rope toy',
  macaron: 'macaron ball',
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

/** The habits that show today; the rest wait for walks (January) and stay quiet until then. */
type ShownHabit = Exclude<HabitId, LaterHabitId>;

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
  /**
   * A stroke on the back paws has no line of its own: a dog who minds it says so through its
   * paw-grumble habit, which has the line, and the two must never disagree.
   */
  petted: {
    head: (name: string) => `${name} leans into the head pats.`,
    chin: (name: string) => `${name} tips up for a chin scratch.`,
    back: (name: string) => `${name} settles in for a back scratch.`,
    belly: (name: string) => `${name} stretches out for a belly rub.`,
  } satisfies Record<Exclude<PetRegion, 'paws'>, (name: string) => string>,
  pickup: (name: string, toy: string) => `${name} picks up the ${toy}.`,
  drop: (name: string, toy: string) => `${name} sets the ${toy} down.`,
  /**
   * Each dog's own ways (gate G1), told warmly and briefly. A dog who would rather keep those
   * back paws out of it is never told off for it; a dog hoping for a taste is never refused in
   * words; a dog who skips away from a bouncy invitation is playing, never frightened.
   */
  habits: {
    'attention-bark': (name: string) => `${name} gives a little bark for some attention.`,
    'keep-away': (name: string) => `${name} trots off with the toy, hoping you'll give chase.`,
    'paw-grumble': (name: string) => `${name} tucks those back paws away with a soft little grumble.`,
    'paws-up-greet': (name: string) => `${name} stands up tall to lean in for a hello.`,
    'lap-rest': (name: string) => `${name} settles in close for some lap time.`,
    begging: (name: string) => `${name} is hoping for a taste.`,
    'play-flee': (name: string) => `${name} skips off and circles back, making a game of it.`,
    'touching-nap': (name: string) => `${name} snuggles up close for a snooze.`,
  } satisfies Record<ShownHabit, (name: string) => string>,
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
    /** The focus-only Pet and Call buttons for each dog, for players not using touch. */
    dogs: 'Dogs at home',
  },

  /**
   * Focus-only buttons for keyboard, switch and screen-reader players (touch players stroke and
   * tap the dogs themselves). They show only while focused.
   */
  dogKeys: {
    /** One slow stroke along the dog's back. */
    pet: (name: string) => `Pet ${name}`,
    /** Calls this one dog over (Care's Call calls every dog at home). */
    call: (name: string) => `Call ${name}`,
    /**
     * Read by screen readers only, as the Pet button's description: how the dog seems, then what
     * it would like (a line from wants) or this line when nothing in particular. Never on screen,
     * so sighted players read both from how the dog moves.
     */
    seems: (name: string, mood: string) => `${name} seems ${mood}.`,
    settled: (name: string) => `${name} is all set for now.`,
  },

  care: {
    /** The one Care button at the bottom of the home (gate G3). */
    open: 'Care',
    group: 'Care',
    food: 'Food',
    water: 'Water',
    toy: 'Toy',
    call: 'Call',
    chooseFood: 'Choose a food',
    chooseToy: 'Choose a toy',
    /** Under a toy a dog has in its mouth: it stays with that dog, so it cannot be tossed just now. */
    toyWith: (name: string) => `With ${name}`,
    /** Leaves a food or toy choice for the four Care buttons again. */
    back: 'Back',
  },

  wants,
  moods,
  foods,
  foodNouns,
  toys,
  toyNouns,

  outfits: {
    /** The Settings section where each dog's outfit is chosen (gate G3). */
    title: 'Wardrobe',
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
      dogSounds: 'Dog sounds',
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

  /** First-run cards, one at a time, in this order, each once per device. */
  hints: {
    pet: 'Stroke a dog slowly to pet them.',
    care: 'Open Care for food, water, a toy or to call them.',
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
