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
import type { ItemId } from '../game/items';
import type { PetRegion } from '../sim/types';
import type { QualitySetting, ReducedMotionSetting } from '../config/settings';
import type { AccountNotice, SyncState } from '../ui/types';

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
 * does without speaking for the dog or judging it.
 */
const captions = {
  greet: (name: string) => `${name} comes over to say hello.`,
  eat: (name: string, food: string) => `${name} tucks into the ${food}.`,
  drink: (name: string) => `${name} has a drink of fresh water.`,
  waterServed: 'Fresh water is in the bowl.',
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
  /** A toss with no clear way anywhere just now (the dogs fill the room): told, so a toss never comes to nothing unsaid. */
  noRoom: (toy: string) => `No clear spot for the ${toy} just now.`,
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

/** G29. Other ways to describe the same moments, alongside the usual wording. */
const captionAlternatives = {
  pickup: (name: string, toy: string) => [
    `${name} scoops up the ${toy}.`,
    `${name} takes hold of the ${toy}.`,
    `${name} lifts the ${toy}.`,
    `${name} has the ${toy} now.`,
    `${name} collects the ${toy}.`,
  ],
  drop: (name: string, toy: string) => [
    `${name} sets the ${toy} on the floor.`,
    `${name} places the ${toy} down.`,
    `${name} lowers the ${toy}.`,
  ],
  petted: {
    head: (name: string) => [`${name} gets a little pat on the head.`, `${name} has a gentle rub on the head.`],
    chin: (name: string) => [`${name} gets a pat under the chin.`, `${name} has a little rub under the chin.`],
    back: (name: string) => [
      `${name} gets a gentle rub along the back.`,
      `${name} gets a little petting.`,
      `${name} has a soft rub on the back.`,
      `${name} gets a pat on the back.`,
    ],
    belly: (name: string) => [`${name} has a little rub on the tummy.`, `${name} gets a gentle rub on the belly.`],
  },
  eat: (name: string, food: string) => [`${name} takes a bite of the ${food}.`, `${name} starts on the ${food}.`],
  drink: (name: string) => [`${name} takes a drink at the bowl.`, `${name} has a sip of water.`],
} as const;

/** A no-break space keeps the number with its word on a narrow screen. */
const dollars = (amount: number) => `${amount}\u00a0${amount === 1 ? 'dollar' : 'dollars'}`;

export const en = {
  sandboxWallet: {
    title: 'Sandbox wallet',
    earned: 'Earned',
    available: 'Available',
    sample: 'Try a meal credit',
    tried: 'Meal credit added to the sandbox.',
    unchanged: 'The sandbox total stayed the same.',
    note: 'This adds the amount for one meal to the sandbox wallet. Care and progress at home stay the same.',
  },
  appName: 'ninchendogs',

  items: {
    'linen-box': 'Linen box',
    'book-stack': 'Stack of books',
    'low-shelf': 'Low shelf',
    'striped-runner': 'Striped runner',
    'round-weave': 'Round woven mat',
  } satisfies Record<ItemId, string>,

  arrange: {
    limit: 'There’s room for 12 pieces. Put one away to bring out another.',
    inUse: 'This spot is in use for a moment.',
    noSpace: 'There’s no clear spot for this piece right now. It can stay where it is.',
    elsewhere: 'A little more room here would be lovely.',
    placed: 'In place.',
    turned: 'Turned round.',
    stored: 'Put away. Bring it out whenever you’d like.',
    notReady: 'The room stays as it is for now. Try again in a moment.',
    title: 'Arrange the room',
    choose: 'Tap a piece in the room, or choose one here.',
    tapSquare: 'Tap a square on the floor, or step through them here.',
    placeOf: (place: number | string, of: number | string) => `Place ${place} of ${of}`,
    previous: 'Previous',
    next: 'Next',
    place: 'Place here',
    turn: 'Turn',
    putAway: 'Put away',
    bringOut: 'Bring out',
    /** More than one of the same piece is in storage. */
    bringOutOne: (count: number | string) => `Bring out 1 of ${count}`,
    inRoom: 'In the room',
    /** With two or more of the same piece in the room, which one it is. */
    copyOf: (name: string, copy: number | string) => `${name} ${copy}`,
    done: 'Done',
    /** The pieces that were here from the start. */
    originals: {
      'bed-1': 'Linen bed',
      'bed-2': 'Green bed',
      rug: 'Blue rug',
      'toy-basket': 'Toy basket',
    },
  },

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
    closeUpHint: 'Tap a dog for a closer look, or stroke slowly to pet them.',
    /** On the first close visits of a device, until it has been there for its time once. Read out once per page load. */
    closeUpReturn: 'Tap beside the dog to go back to the room.',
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
    /** One short word on its button. Its name for screen readers is arrange.title. */
    arrange: 'Room',
    shop: 'Shop',
    chooseFood: 'Choose a food',
    chooseToy: 'Choose a toy',
    toyPending: 'On its way',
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

  shop: {
    title: 'Shop',
    close: 'Close shop',
    /** The owner's name for the balance (G14). Always in words, never with a sign. */
    balance: (amount: number) => `You have ${dollars(amount)}`,
    balanceNotReady: 'Your dollars can’t be shown just now, so nothing can be bought.',
    source: 'Dollars come from caring for the dogs: meals, water, petting and games.',
    price: dollars,
    owned: (count: number) => `Owned ${count}`,
    buy: 'Buy',
    buyPiece: (name: string) => `Buy ${name}`,
    aboveBalance: 'This costs more dollars than you have just now.',
    atLimit: (limit: number) => `This home already has ${limit} of this piece.`,
    ask: (name: string, amount: number) => `Buy the ${name.toLowerCase()} for ${dollars(amount)}?`,
    cancel: 'Not now',
    confirm: 'Confirm purchase',
    changed: 'Nothing was bought, because the shop has just been updated. Please choose again.',
    inStorage: (name: string) => `The ${name.toLowerCase()} is in storage.`,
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
      keepDaytime: 'Keep daytime',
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
      saveHere: 'Save a copy of this visit',
      savedHere: 'This copy includes only the progress available here. Save another after the rest is ready.',
      waitForCopy: 'Your progress is still opening. Try Save a copy again in a moment.',
      saveTrouble: 'A copy could not be made just now. Try again in a moment.',
      loaded: 'The copy has been added to the progress here.',
      loadTrouble: 'That file could not be read. Nothing here has changed.',
      storageOpening: 'Storage is still opening. Changes wait here until it is ready.',
      storageSaving: 'Saving progress on this device.',
      storageUnavailable: 'This browser is not saving changes right now. Save a copy to keep them or try again.',
      storageNewer: 'A newer version saved on this device. Save a copy to keep changes from this visit.',
      storageSeparate: 'Guest play continued in another tab. Save a copy to keep changes made in this tab.',
      storageUnsaved: 'Progress is waiting to be saved on this device. Try again or save a copy.',
      retryStorage: 'Try again',
      retryStorageWorked: 'Progress is saved on this device.',
      retryStorageStillUnavailable: 'Still waiting to save. You can save a copy anytime.',
      bannerOpening: 'Storage is still opening.',
      bannerSavedHere: 'Only the progress here was copied.',
      bannerUnavailable: 'Changes stay for this visit only.',
      bannerNewer: 'A newer version saved here. Keep a copy.',
      bannerSeparate: 'This tab has separate progress. Save a copy to keep it.',
      bannerUnsaved: 'Saving is taking longer.',
      dismissNotice: 'Later',
      fileName: (date: string) => `ninchendogs-${date}.json`,
    },
    install: 'Install ninchendogs',
    about: {
      title: 'About',
      body: 'ninchendogs is a small, gentle dog-care game for family and friends.',
      privacyTitle: 'Privacy',
      guestPrivacy: [
        'Progress is saved on this device when browser storage is available. The game does not send progress online.',
        'Voice never leaves this device. There are no ads, analytics or tracking.',
      ],
      restoredPrivacy: 'Google confirms the existing account. Its name or email address is used only to show who is signed in.',
      /** Short paragraphs, in this order: where progress lives, what syncs, what sign-in shares, how to delete. */
      privacy: [
        'Progress is saved on this device when browser storage is available. You can also save a copy. Signing in with Google is optional and keeps progress in step across devices.',
        'Only game progress syncs. Voice never leaves this device, and there are no ads, analytics or tracking.',
        'Sign-in uses the name and email address on the Google account only to show who is signed in.',
        'To delete the online copy or the account, open Settings, then Sign-in and sync. Each account has separate progress here. Save a copy before deleting the account to use it in guest play.',
      ],
      version: (version: string) => `Version ${version}`,
    },
  },

  /**
   * Google sign-in and sync (D10, D11, G6). Player-facing copy says "online copy", never
   * "cloud". No line names a dog, and the account UI shows no dog mark.
   */
  account: {
    guestTitle: 'Guest play',
    guest: 'Use Save a copy to take your progress to another device.',
    restoredTitle: 'Account on this device',
    guestAccount: 'Sync and removal of the online copy are on hold. Save a copy before signing out to use this progress in guest play.',
    guestSignedOut: 'Signed out. You are playing as a guest. Use Load a copy to bring in a saved file.',
    title: 'Sign-in and sync',
    intro: 'Sign in with Google to keep progress in step across devices. New guest progress can join the account you choose. Each account has its own progress here when storage is available.',
    signIn: 'Sign in with Google',
    preparing: 'Getting sign-in ready.',
    waiting: 'Waiting for Google to finish signing in.',
    returning: 'Finishing sign-in.',
    /** About a minute in with no answer (the installed iPhone app's window may never report back). */
    slow: 'Still waiting for Google. If no sign-in window opened, try again.',
    tryAgain: 'Try again',
    cancel: 'Cancel',
    /** In a messaging app's built-in browser, where Google does not allow sign-in. */
    inApp: 'Sign-in works in Safari or Chrome. Save a copy to bring progress from here with you.',
    local: 'Sign-in is not set up on this copy of the game.',
    copyLink: 'Copy the link',
    linkCopied: 'The link is copied. Paste it into Safari or Chrome.',
    linkNotCopied: (address: string) => `Copying was not allowed. The address is ${address}.`,
    signedInAs: (name: string) => `Signed in as ${name}.`,
    signedIn: 'Signed in with Google.',
    sync: {
      off: 'Getting ready to sync.',
      syncing: 'Syncing progress.',
      synced: 'Progress is synced.',
      waiting: 'Waiting for a connection to sync. Progress stays on this device when browser storage is available.',
      held: 'Syncing picks up again after the next update. Progress stays on this device when browser storage is available.',
    } satisfies Record<SyncState, string>,
    /** While sync waits on the player's choice about deleting the account. */
    syncPaused: 'Syncing is paused until you choose.',
    removalDevice: 'Before deleting, wait for your saved progress to open on this device. If needed, check Your progress in Settings.',
    removalSync: 'Before deleting, wait for your online progress to sync here. You can still save a copy of this visit.',
    /** While signing out or a deletion runs, and every account button waits. */
    busy: 'Working on it. One moment.',
    /** Puts away the home card that says how an account deletion ended. */
    done: 'Done',
    signOut: 'Sign out',
    deleteCloud: 'Delete the online copy',
    deleteAccount: 'Delete account',
    confirmCloud: {
      title: 'Delete the online copy?',
      body: 'This deletes the main and preview online copies and returns you to guest play. Save a copy here for the main game. Save preview progress separately on a preview link. Saved progress on this device stays with your account. Other signed-in devices may sync it back.',
      confirm: 'Delete the online copy',
      keep: 'Keep it',
    },
    confirmPreviewCloud: {
      title: 'Delete the preview online copy?',
      body: 'This deletes only the preview online copy and returns you to guest play. Your main online copy is unchanged. Saved progress on this device stays with your account.',
      confirm: 'Delete the preview online copy',
      keep: 'Keep it',
    },
    previewAccountNote: 'Preview links use a separate online copy. To delete an account, open the live site.',
    syncDuringRemoval: 'Syncing is paused while this request finishes.',
    syncNeedsSignIn: 'Syncing needs a new sign-in. Sign out here first.',
    syncAfterRemoval: 'Syncing is paused. Sign out or choose to put progress online again.',
    resumeSync: 'Sync progress online again',
    confirmAccount: {
      title: 'Delete your account?',
      body: 'This deletes your online copy, any preview copy and your ninchendogs sign-in. Sign out on other devices first. Saved progress on this device stays separate. Save a copy here for guest play in the main game. Save preview progress separately on a preview link.',
      confirm: 'Delete account',
      keep: 'Keep account',
    },
    /** Google asks for a fresh sign-in before an account can be deleted. */
    reauth: {
      body: 'The online copy was deleted. Google needs a fresh sign-in to confirm account deletion. Saved progress on this device stays separate. Keep account lets it sync online again.',
      confirm: 'Confirm with Google',
    },
    /** Back from that confirmation on Google's page: one more tap deletes. */
    finishDelete: {
      title: 'Finish deleting your account?',
      body: 'Google has confirmed it is you. After deletion, saved progress on this device stays separate and you cannot sign in to use it. Save a copy first to use it in guest play.',
    },
    notices: {
      'not-finished': 'Sign-in was not finished. Nothing here has changed.',
      'tap-again': 'The sign-in window did not open. Tap Sign in again.',
      'save-not-stored': 'Progress could not be saved on this device yet. Save a copy and try again when storage is available.',
      'other-save-not-stored': 'An earlier visit in this tab still needs to save. Keep this tab open and try again when storage is available.',
      offline: 'Sign-in needs a connection. Try again when you are online.',
      'signed-in': 'Signed in.',
      'guest-kept': 'Signed in. Earlier guest progress stays separate. To bring your own progress here, sign out, save a copy, then sign in and load the copy.',
      'signed-out': 'Signed out. You are playing as a guest. Sign in with the same account to see its progress again.',
      'sign-out-unconfirmed': 'Sign-out could not be confirmed. Please try again.',
      'cloud-deleted': 'The online copy was deleted. You are playing as a guest. Saved progress on this device stays with your account.',
      'preview-cloud-deleted': 'The preview online copy was deleted and you are signed out here. Your main online copy is unchanged.',
      'account-deleted': 'The online copy and your account were deleted. You are playing as a guest. Use Load a copy to bring in a saved file.',
      'not-deleted': 'Online removal could not be confirmed. Please try again when you are online.',
      'partly-cloud-deleted': 'The online copy was deleted. Sign-out could not be confirmed.',
      'preview-removal-unconfirmed': 'The preview online copy was deleted. Your main copy is unchanged. Sign-out could not be confirmed.',
      'account-removal-unconfirmed': 'The online copy was deleted. Account removal and sign-out could not be confirmed.',
      'removal-unavailable': 'This browser could not save your choice across tabs. Please check browser storage or try again in an up-to-date browser.',
      'sync-paused': 'Syncing stopped when the online copy was removed.',
      'not-confirmed': 'Google did not confirm it is you, so the account is still here. The online copy is already deleted.',
      'delete-signed-out': 'The online copy was deleted. You are signed out here. To finish deleting the account, sign in from Settings.',
      'delete-offline': 'The online copy was deleted. To finish deleting the account, try again from Settings when you are online.',
      'partly-deleted': 'The online copy was deleted and you are signed out here. Account removal could not be confirmed. Sign in and try again.',
    } satisfies Record<AccountNotice, string>,
    /** The one-time card after the first care session (G6). */
    offer: {
      title: 'Play on more than one device?',
      body: 'Sign in with Google to keep progress in step. The game works just the same without it.',
      inApp: 'To sign in, open ninchendogs in Safari or Chrome.',
      signIn: 'Sign in',
      later: 'Later',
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
    blockedUnavailable: 'Refresh is waiting for storage. Save a copy to keep changes.',
    blockedNewer: 'A newer version saved here. Save a copy before leaving.',
    blockedSeparate: 'Refresh is paused. Save a copy to keep changes from this tab.',
    blockedOther: 'An earlier visit still needs to save. Keep this tab open and try Refresh again later.',
    blockedWait: 'Refresh is waiting for progress to save.',
    tryLater: 'The update is taking longer. Try again in a moment.',
  },

  rotate: {
    title: 'Best held upright',
    body: 'Turn your phone upright to play.',
  },

  captions,
  captionAlternatives,
} as const;

export type Strings = typeof en;

/** An outfit's label, or a neutral fallback so a pack's raw key never reaches the screen. */
export function outfitLabel(labelKey: string): string {
  return en.outfits.labels[labelKey] ?? en.outfits.unnamed;
}
