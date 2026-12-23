# Loki: the portrayal contract

**Status: binding.** The owner approved this rule on 2026-09-28 for the earlier game, and
decision D17 (2026-12-15) carries it into ninchendogs unchanged. It outranks every other
design goal, gate recommendation, schedule and convenience. If a task seems to need an
exception, stop and ask the owner through a gate; never decide it alone.

It covers every screen, clip, expression, sound, line of text, generated image, approval
artifact, log line, test name, branch name and commit message that involves him. The same
gentle rules apply to Remy and to every dog added later (guardrail 2), so Loki is never
singled out as the fragile one.

The family made this game partly as a way to keep spending time with Loki. Everything
below follows from that.

Sources: the earlier game's approved design document and state record (read-only, in the
old repository at `game/docs/BFF-DESIGN.md` and `BFF_STATE.md`), the approved plan
(guardrails 1 to 8, D12, D17, D18, D20, D23, D29, D31) and the grief-aware design review
of 2026-12-15 (its evidence is summarised in `docs/RESEARCH.md`, section 10).

## Contents

1. The approved rule (2026-09-28)
2. What this game adds
3. The plan's guardrails, and how code enforces them
4. Must
5. Should
6. Avoid
7. Mechanic map: harsh template to gentle equivalent
8. Red-flag checklist (run on every screen, clip, sound and line)
9. Meshy action denylist and review list
10. Drafts are held back
11. How a change involving Loki ships
12. Questions kept for the owner

## 1. The approved rule (2026-09-28)

Restated from the earlier game's approved design document, without personal names.

- Loki is a permanent member of the family at home and Remy's older brother. The game
  treats him as **healthy and present**. There is no dedication, no mention of his passing
  and no scripted account of how a player should feel.
- The owner's memories are the authority for his personality. Reference footage guides
  likeness and physical detail, never invented inner thoughts.
- His likeness is anchored by the owner's approved portrait, translated into Remy's soft
  visual style (one cast, not photoreal). He stands at **75% of Remy's height** (0.375 m
  against Remy's 0.50 m). The approved 3D likeness (iteration "style 19") is frozen and
  hash-bound; rigging and animation may proceed from it only while preserving its approved
  face, body, size and material appearance.
- **Affection is unconditional.** Activities are invitations; leaving carries no penalty.
  Remembering is never a reward to earn. Avoid affection decay, guilt, streaks, compulsory
  remembrance and automated chains of private memories. Quiet company, a funny failed fetch
  and an ordinary afternoon are complete experiences. The contract summary: no decay,
  chores, loss or remembrance rewards.
- **Loki communicates with posture, movement and sounds.** Interface choices belong to the
  player or a neutral guide; no text or voice is attributed to him.
- Loved ones get an excited paws-up greeting. Strangers get cautious observation. Remy
  crowding him leads to a gentle walk away. His ordinary pace is slower, but he keeps up
  during play. He prefers the house, sunbeams, familiar feet and human food.
- Never invent illness or an embarrassing food incident for humour.
- Mischief is grounded and catlike: curiosity, sly attention shifts, finding an ordinary gap
  and arriving somewhere unexpected. His film namesake may inspire mannerisms, never magic
  (no teleporting through closed doors).
- His toy is the purple chicken, carried across his mouth and chewed. Fetch sometimes ends
  in an offer and sometimes in contented solo play. Neither outcome is a failure.
- His sounds are synthetic (a soft bark, snuffle and toy squeak): never recordings, never a
  recreation of his voice, never speech. One small sound per action, never a catch-up burst
  of missed sounds.

## 2. What this game adds

From the owner's brief and the plan, binding on both dogs:

- **Tired or bored is fine.** Never ill, hurt, in pain, scared, scolded, humiliated or limp.
  No "play dead", "bang" or limp pose for either dog.
- **Nothing written or spoken as either dog.** No first-person dog text, no speech or
  thought bubbles, no letters or generated lines. Narration is a neutral guide in the third
  person and present tense. No text near a dog is generated at runtime.
- **Signs of life everywhere.** Every still, paused, loading or reduced-motion view keeps
  breathing and blinking. Never a T-pose, never a broken, distorted or partly loaded dog.
- **Both dogs or a calm wait.** Both dogs load, or a calm "getting things ready" retry
  shows. Never one dog alone because the other failed to load.
- **The owner gates everything about him.** Every Loki-facing asset or change passes the
  red-flag checklist (section 8) and an owner gate before it ships. His approved look and
  sounds change only through an owner gate (guardrail 8).
- **Drafts where he looks wrong or unwell are held back** (section 10).

## 3. The plan's guardrails, and how code enforces them

The plan's eight guardrails, condensed. The plan is the full text.

1. **Loki** as in sections 1 and 2.
2. **Comfort floor, same rules for both dogs.** Care is wants, not needs. Reachable states
   are an allowlist. Wants are named warmly ("ready for a snack"); dirt is playful (a leaf,
   muddy paws). Time away changes nothing, the greeting is as warm after a year as after an
   hour, and earned things never go down. The game never reaches out: no notifications,
   emails, badges or nudges.
3. **Signs of life and no harm.** As in section 2, plus: calling a dog always gets a
   response; a missed voice command is the guide's fault ("I didn't catch that"). Nothing
   can strike, trip, scold or frighten; discs end in a catch or a pick-up, agility in a
   run-around; no vet, illness, fleas, storms or fights.
4. **Enforced in code** (table below).
5. **Original game.** Genre mechanics only; own names, UI, music, items, characters and
   venues. Third-person narration; no speech bubbles.
6. **Design-system house rules kept** (see `docs/DESIGN.md`).
7. **Privacy.** No family names, emails or private paths in the repo or any outside
   service; references per D12; voice audio never leaves the device; the site is
   `noindex`; no leaderboards or share cards carrying a dog's name or picture.
8. **No second loss.** Saves only ever add; export works without the server; Loki's
   approved look and sounds change only through an owner gate.

| Rule | Where it lives |
|---|---|
| Only allowlisted moods exist: happy, excited, curious, focused, content, proud, playful, sleepy, bored, puzzled, watchful, shy, mischievous (the last two from the owner's G1 words, 2026-12-15; how they show awaits the owner's confirmation, see 4.1) | `MOOD_IDS` in `src/dogs/types.ts` |
| No clip binding may carry hurt, sick, scared, distress, sad, scolded, limp, dead or cower | `BANNED_TAGS` in `src/dogs/types.ts`, checked by the pack contract test for every dog |
| Wants rise only during active play, never while away, and cap at the mildest "ready for" | `WANT_CAP` in `src/sim/types.ts`; `wantRates` in each pack |
| Wants and moods are session-only and never saved | `src/save/types.ts` |
| Saves combine with an additive join: counters take the larger value, sets take the union, nothing earned goes down | `mergeSaves()` described in `src/save/types.ts` |
| The 3D view resolves only when every dog in the roster has loaded; otherwise the calm retry | `createGameView` contract in `src/engine/types.ts` |
| Tail never tucked: tail height has a floor | `MoodPose.tailHeight` in `src/dogs/types.ts` |
| Beds are numbered, never named after a dog | `SPOT_IDS` in `src/game/ids.ts` |
| No source file outside `src/dogs/` names a dog, comments included; systems read pack data and personality numbers | `src/dogs/no-hardcoded-dogs.test.ts` |
| All player-facing text is pre-written in `src/strings` and passes the strings lint | `src/strings/en.ts` |
| Returns after gaps from zero days to five years stay inside the allowlist; absence costs nothing | the sim's state-machine property test |
| No Meshy clip from the denylist is ever downloaded or bound | section 9; the Meshy asset scripts and the pack check must refuse these ids |

Dog ids appear in asset paths, save keys and test ids by design (D5, D6). Never pair an id
or a dog's name with destructive or failure words in logs, errors or tooling (see red-flag
sections 6 and 11).

## 4. Must

Carried over from the grief-aware design review (2026-12-15). Where the owner has since
decided a point, the decision follows the item as an "Owner decision" note; the decision is
what applies.

1. **Loki has a state floor.** His reachable states are an explicit allowlist approved by
   the owner (happy, excited, curious, focused, content, proud, playful, sleepy, bored,
   mildly puzzled, calmly watchful). No hurt, unwell, frightened, sad, lonely, deprived,
   neglected, lost, aged or absent state exists in the build, the data, dev mode or unused
   assets. Enforce with a state-machine property test that includes returning after gaps
   from zero days to five years.
   *Owner decision G1 (2026-12-15), the owner's words as relayed: the moods that are most him
   are "curious, shy, cat-like, tricky"; leave out "greeting strangers, and looking hurt, sad,
   angry or anything overtly negative". The full answer is in `docs/DECISIONS.md` (G1).*
   *Proposed, awaiting the owner's confirmation (how the build reads those words; nothing here
   is the owner's wording): shy and mischievous join the allowlist for every dog, and
   frightened stays excluded. Shy shows only for a dog with boldness under 0.5, only about
   something new, and only for a moment. Its triggers, in full: (1) a tap on a spot of floor
   that is not near one tapped for that dog earlier in the session: a look of 1.5 to 3
   seconds from where the dog is, then it comes closer, curious, and sniffs; (2) the first
   toss in a session of a toy the dog has not seen, never its own favourite and never the
   toys lying out from the start: a 2-second look. At most two shy moments a session; a spot
   pointed to stays known for the whole session. Nothing else makes a dog shy: a call, a tap
   on the dog or a stroke always gets the same warm answer, however long it has been, and
   ends a shy look at once. Until the owner confirms, the build holds all of this behind the G1 switch `dogs.newMoods`: nothing reads as
   shy or mischievous (something new is curious, teasing play is playful). Shy
   looks like ears eased back a little (never pinned), head a touch low, tail level or
   higher with a small wag, and normal blinking and breathing. Mischievous is bright (ears
   up, a quick tilt, a small bounce) and shows while slipping off with a toy, in keep-away and
   in the play-flee skip.*
2. **The same gentle rules for both dogs.** Apply every wellbeing rule to Remy too, so Loki
   is never marked out as the fragile one and nothing ever needs changing later.
   *Owner decision D18: a comfort floor for both dogs.*
3. **Time away changes nothing.** No real-time or offline decay, no comment on absence, no
   streaks, no expiring rewards; the greeting is equally warm after an hour or a year; the
   three-contests-a-day cap resets silently. Trainer Points, tricks, ribbons and items never
   go down.
4. **The game never reaches out.** No push notifications, emails, badges, widgets or
   auto-playing montages about or from either dog, and no re-engagement tooling (messaging
   campaigns, in-app prompts, remote-config nudges, growth experiments). Everything
   involving Loki begins with a player action. *Owner decision D13: no Analytics.*
5. **Loki never speaks and is never spoken for.** No first-person text, speech or thought
   bubbles, letters or generated lines for Loki; no real recordings or cloned voice unless
   the family opts in; narration is a neutral guide in present tense. No text near him is
   generated at runtime: every line is pre-written and reviewed. *Owner decision D31:
   nothing recorded from either dog; existing synthetic cues used sparingly.*
6. **Calling him always gets a response.** By voice or tap, Loki always acknowledges (ears,
   a look, tail), wakes brightly from any nap and welcomes affection. Training level and
   personality may change precision, speed or how long a trick takes, never
   acknowledgment. A missed voice command belongs to the guide ("I didn't catch that"),
   never to the dog or the player. Every voice action has a tap equivalent and declining
   the microphone costs nothing. *Owner decision D14: tap controls always work.*
7. **Acknowledgment is off by default and belongs to the family.** Ship with the standing
   2026-09-28 choice (he is simply here). A dedication, a memory space, dates or memorial
   imagery are dormant options the family can switch on, per account where possible, and
   off again with no consequence. Nothing is ever rewarded, unlocked or gated by visiting
   memories. *Owner decision D17: the rule carries over unchanged; none of these options is
   built. Building any of them needs an owner gate.*
8. **Real photos, video and recordings stay private and never appear unasked.** Kept out of
   the public bundle and repository; access-controlled per family account; each item marked
   everyday or tender by a person; tender needs an explicit choice; nothing is pre-filled,
   auto-played or shuffled in without asking; no real media goes to any outside generation
   service, and no real photo is animated or altered, without the owner's explicit consent
   for that use. *Owner decision D12 is that consent, narrowly: the owner hand-picks
   references into `references/`; Claude may study them locally; they are never committed or
   copied elsewhere; only dogs-only images, frames or crops are uploaded to a generation
   service, each logged in `docs/GENERATION-LEDGER.md`; clips with people or voices stay
   local; real photos are never animated or altered.*
9. **No second loss.** Local-first saves with a merge that can only add (union of tricks,
   highest points, never an overwrite prompt); both dogs' assets precached for offline play;
   if either dog's assets fail, show a neutral "getting things ready" retry rather than
   continuing with one dog; Loki's approved model, coat, size and sounds are frozen,
   hash-bound and changed only with owner approval; export works without the server;
   deletion flows say exactly what is removed, offer export first and never make his name
   the object of the verb.
10. **One-dog play and instant exit.** A neutral choice of who is playing today (Remy, Loki
    or both), changeable at any moment, with no in-story explanation for the other dog, no
    visual emphasis on who is not there and no progress penalty. Every screen can be left
    in one tap with autosave and no confirm that mentions the dogs. *Planned as the quiet
    "who's home today" setting (gate G1, default both, no explanation shown).*
11. **Pre-screen before the owner sees anything.** Every generated image, clip, model,
    animation, screenshot and QA capture involving Loki is checked against the red-flag
    list before it enters an approval artifact; failures are described in words and shown
    only if he asks. Keep a per-dog clip allowlist and the Meshy action denylist (Death
    1065, 1180, 1181, 1221, 1250; Cower 1190; Howl 1252; attack, roar and fight sets), with
    lying, sleep and alert clips reviewed before use.
12. **Signs of life in every still state.** Any resting, sitting, paused, reduced-motion or
    loading view of Loki keeps visible breathing, blinking and ear or tail movement, or uses
    an awake pose. Never eyes closed and motionless. Resting poses are curled or
    chin-on-paws rather than flat on his side. No ragdoll physics, no limp carry, no full
    covering by towel or blanket. Change the inherited rule that pauses breathing under
    reduced motion.
13. **No path to physical harm.** Nothing can strike, trip, drop, yank, pin or frighten
    Loki. Discs resolve only as a catch, a landing or a pick-up; agility has run-arounds,
    not falls or knocked bars; no traffic, storms, dog fights, scolding, correction tools,
    vet, medicine, fleas or unsafe foods; baths are warm and enjoyed; he never refuses food.

## 5. Should

1. **Care as wants, not needs.** Replace sinking need levels with session-only wants that
   move between content and delighted. Care gives a "ready to play" bonus that training and
   contests can use, so the loop still closes. Name states warmly (ready for a snack, fancy
   a drink, fresh from a walk); dirt is playful (a leaf, muddy paws), never neglect.
   *Owner decision D18. The boost is `DogState.attentive`; how it shows is gate G4.*
2. **Personality with dignity.** Show "slower to learn but locked on, especially for food"
   as steadiness: more repetitions, visible concentration, a big payoff. Never dumb, slow or
   lazy, never the joke, no Remy-versus-Loki ranking. Keep him lively, mischievous and free
   to flub cheerfully: protecting him into stillness would be its own failure, since the
   owner valued a funny failed fetch.
3. **Contests without loss.** No demotion, disqualification, sudden-death rounds or critical
   judges. Every result ends on a warm beat; when Loki does not place he is content or
   interested in the treat. *Decided at gate G13 (January).*
4. **Small rituals and real agency.** Offer repeatable, self-chosen moments (his dinner,
   his sunbeam spot, the purple chicken, a favourite walk) and let the player arrange them;
   rituals comfort partly by restoring a sense of control.
5. **Natural stopping points, structural restraint.** Sessions wind down by themselves
   (three contests, a settled dog, a gentle end-of-day line); no endless task lists. Do not
   add usage monitoring or wellness check-ins, which risk feeling like surveillance;
   restraint lives in the structure.
6. **Keepsakes on request.** A photo mode, ribbons and a scrapbook the player assembles and
   exports as ordinary files they own; never an automatic montage or "your time with"
   recap. *Decided at gate G18 (January).*
7. **Stay stylized.** Keep the approved soft style for all Loki media: realistic movement on
   the stylized model, not near-photoreal video; one consistent likeness across images,
   clips and 3D.
8. **Assume a child may play.** Nothing frightening; guest play without sign-in; no
   microphone audio kept; a short optional note for grown-ups saying the game is
   make-believe and suggesting a first play together. If the family switches on an
   acknowledgment, use plain words and their own beliefs, never "sleeping" or "went away".
   Never tell a child the dog feels bad because of something they did. *Owner decision D15:
   players are adults and teens; the game stays child-safe.*
9. **Careful language in everything the owner reads.** The owner is also the developer and
   reviewer. Plans, approval artifacts, PR titles, commit messages, test names, logs,
   analytics events and the dev HUD avoid harsh engineering words next to his name (kill,
   dead, orphan, zombie, reap, fatal, heartbeat lost, skeleton view) and avoid hypotheticals
   phrased as him suffering; use neutral identifiers and terms such as comfort bounds.
10. **Comfort settings in one place.** Who is playing, dog-voice volume separate from music,
    memory space on or off, seasonal dress manual, dates off, reduced motion. All
    reversible, per person, and not labelled as being about grief. *Owner decision D20: his
    outfit keeps the seasonal default (the Christmas sweater in December); a manual choice
    always wins. No memory space is built (D17).*
11. **Honest outside the fiction.** Inside the game he is simply present. Outside it (store
    text, About page, page metadata, any message) never claim he is alive and never
    announce his passing unless the family asks. Never describe the game as bringing him
    back or as a replacement.
12. **The whole family has a say.** Invite other household members rather than push; let
    each opt out or choose their own settings. How he is portrayed is shared among the
    people who cared for him.
13. **Ask gently, default kindly.** Sensitive questions arrive with a gentle default already
    selected and a "decide later" choice, are spread out rather than asked in one sitting,
    and never ask when or how he died. Option labels in approval artifacts follow the same
    copy rules (for example "He's simply here" rather than a label naming death). Relentless
    questioning is the wrong register for this subset of questions.

## 6. Avoid

1. **Neglect and deprivation mechanics.** Famished, parched or filthy states, fleas, running
   away, unhappiness caused by absence, health or heart meters that drain, countdowns on
   wellbeing, sad-dog guilt animations.
2. **Simulated illness, injury, ageing, death or loss.** Vet visits, medicine, age display,
   birthdays that count up, life stages, "play dead" or "bang" tricks, lost-dog events or
   hide-and-seek that can fail, dog hotel, donating, selling, trading, replacing or
   resetting a dog.
3. **Memorial imagery by default.** Halo, wings, rainbows (above all with a bridge),
   candles, wreaths, clouds and light from above, sepia or desaturated Loki, black portrait
   frame, dates under his name, fade-out or float-away exits, walking into the sunset, hero
   shots of an empty collar, bed or bowl, ghost, skeleton or angel costumes, graveyard
   Halloween decor.
4. **Guilt, obligation and urgency.** Lines such as he misses you, he is waiting, he needs
   you, do not forget, it has been N days, last chance; exit confirmations that mention
   either dog; any reward that expires.
5. **Telling anyone what to feel or believe.** Comfort clichés, silver linings, claims
   about where he is or what he would want, talk of closure or moving on, any religious or
   afterlife statement.
6. **Growth and monetisation mechanics.** Streak multipliers, time-limited offers,
   random-reward boxes, experiments on dog content, public leaderboards or share cards
   carrying his name or picture.
7. **Unreviewed motion and realism.** Library or cross-species clips applied without review;
   text-to-video or image-to-video of Loki driven by emotional prompts; upscalers allowed to
   invent detail on his face; near-photoreal renders.
8. **Over-acknowledging.** The game explaining grief, checking in on the player, or showing
   support pop-ups uninvited. If the family wants signposting, a quiet static link is
   enough.

## 7. Mechanic map: harsh template to gentle equivalent

| Genre template | Here |
|---|---|
| Hunger, thirst and coat decay | Session-only wants with a contented floor |
| Absence penalty | The same warm greeting after any gap |
| Streak or daily bonus | Cumulative tallies that never expire |
| Push reminders | None |
| Ageing and birthdays | Timeless dogs |
| Fleas, vet, sickness | Simply not present |
| Running away, dog hotel | Not present; playing with one dog is a neutral cast choice |
| Demotion and disqualification | Keep your class, with a warm ending |
| Scolding or leash correction | Reward-only training |
| An ignored voice command | Always acknowledged; the guide owns the miss |
| A fall or knocked bar | A run-around and another go |
| A disc hit | Cannot occur |
| Exhaustion | Happy sleepiness |
| Energy refills | A nap in the sunbeam, not a shop potion |

## 8. Red-flag checklist (run on every screen, clip, sound and line)

Run the sections that apply to the surface under review, before it reaches the owner and
again before each release. Any hit blocks the change until it is fixed. Record the run in
the PR (which sections, what was found, what changed). The list applies to both dogs; Loki
is named because he is the reason it exists.

### 8.1 Screens and UI

Any red, empty or flashing meter on Loki; the words health, HP or lives, or hearts that
drain; countdowns tied to his wellbeing; last fed, last played or days-since stamps; a
greyed-out, desaturated, sepia or locked Loki portrait (use an outline for unselected); a
black or ribboned portrait frame; dates or an age under his name; a question mark or empty
silhouette where he should be; warning triangles, tear, sweat, bandage, thermometer, skull
or broken-heart icons; halo, wing, rainbow, candle, wreath, cloud or star motifs near him;
Remy-versus-Loki score comparisons or zero-state shaming; his name or picture in public
leaderboards, share cards, page titles or social preview images; screen-reader output
announcing him as disabled, unavailable or missing.

### 8.2 Body, pose and motion

- **Pain signs:** limp, stiffness, favouring a leg, arched or hunched back, head held low,
  tucked or oddly held tail, struggling to rise or sit, unwillingness to move, lagging
  behind, pacing, licking one spot, flinching or pulling away from touch, refusing food or
  turning from the bowl.
- **Stress signs:** turning away, lip-lick with no food, yawn when not sleepy, pinned ears,
  whites of the eyes, freezing, crouch or cower, hiding, trembling or jitter, belly-up with
  a tense body.
- **Resting:** flat on his side with eyes closed, no visible breathing, no response when
  called, dream twitching, body fully covered, limp when lifted, ragdoll.
- **How the allowed states must read:** tired as happy sleepiness after fun; bored as
  looking for play (toy nudge, play-bow, a sigh with ears still responsive); watchful as
  calm observing.
- **Contact:** anything striking him, trips, slips, falls, a taut leash at the neck, Remy
  bowling him over or pinning him.

The animation test behind these lists is the veterinary one: Cornell's signs of pain and
Dogs Trust's signs of stress (sources in `docs/RESEARCH.md`, section 10). Remy's existing
lip-lick and yawn clips are safe only in a food or sleepy context.

### 8.3 Face and coat

Sad or pleading eyes; tears or wet streaks under the eyes (tear staining shows on a white
coat); glazed, cloudy, half-closed or unblinking eyes; empty or missing eye textures;
downturned mouth or grimace; tongue hanging while he is still; pale or bluish tint to
tongue or gums; grey muzzle; thin or bony build; patchy, matted or bedraggled wet coat;
shivering when wet; medical-looking gear (cone, bandage, wrap); tags or collars carrying
dates.

### 8.4 Transitions, camera and effects

Fade-out, dissolve, sparkle or particle vanish, shrinking to nothing, floating or rising,
turning transparent, after-images; fade to white on him; light from above, rays through
cloud, star fields, glowing rim halos (his approved sunbeam is window light on the floor);
walking away from camera into distance, light, fog or sunset; looking back before leaving;
slow motion; desaturation; white feathers, petals or butterflies drifting upward around
him; a rainbow in any scene with him, especially with a bridge; lingering shots of an empty
bed, bowl, collar, leash or doorway; him waiting at a door or window; one dog's shadow where
two are expected; sinking into or clipping through the ground.

### 8.5 Audio and music

Whine, whimper, yelp, howl, cry, growl, cough, wheeze, laboured or heavy panting at rest;
heartbeat, flatline, monitor beep, ticking clock or tolling bell effects; echo, reverb,
distant or fading versions of his bark; abrupt silence after his sounds; melancholy,
music-box or lullaby cues tied to him; any real recording or cloned voice not opted into; a
bark that plays on launch before any touch; a backlog burst of sounds on return.

### 8.6 Copy word watchlist

Check every string, alt text, tooltip, achievement, shop item, judge line and error for
these near his name, picture or actions:

- died, dead, death, dying, kill, RIP;
- idioms: deadline, dead zone, dead end, dead heat, dead last, dead tired, sudden death,
  knockout, elimination, to die for, drop-dead, starving, dying for;
- lost, lose, gone, all gone, left, leave, goodbye, farewell, last, final, forever, always,
  never forget;
- put down, put to sleep, went to sleep, won't wake, at rest, laid to rest, rest in peace;
- pass, passed, passing; cross, crossing, bridge, rainbow;
- heaven, angel, ghost, spirit, soul;
- old, senior, aged;
- sick, ill, unwell, weak, frail, hurt, pain, injured, vet, medicine, cure, heal, revive,
  respawn, bring back, recover, restore, save (with him as the object);
- alone, lonely, abandoned, forgotten, waiting, misses, missing, missed;
- bury, buried, grave, ashes, urn;
- delete, remove, reset, replace, retire, release, give away, sell, donate, drop off, hotel,
  kennel;
- failed, disqualified, out, poor Loki, sorry Loki;
- dumb, slow, lazy, greedy, fat.

Many are harmless elsewhere; the test is adjacency. Safer wording: "Loki did it!" for
passed, "All finished!" for all gone, "Let Loki hop down" for put down, "Couldn't save your
progress" for couldn't save Loki.

### 8.7 Copy voice and framing

First person or thought bubbles for Loki; past tense about him inside the game; telling the
player how to feel or what he would want; afterlife or belief claims; comfort clichés;
replacement or return framing; guilt, obligation or urgency; comments on absence; humour at
his expense or invented embarrassing incidents; jokes about his film-character namesake
that touch death; counters of time with him; his name in system, destructive, error,
analytics or URL contexts; child-confusing euphemisms; exit lines that say goodbye to him.

The safe pattern from the earlier game: invitations, present tense, a neutral guide,
"whenever you'd like". Approved examples of the house voice: "A familiar face, right beside
you.", "A little company, whenever you'd like.", "Make yourself comfy".

### 8.8 Mechanics and system behaviour

Any value attached to Loki that can go down; anything that changes because time passed; any
reward that expires or depends on consecutive days; any message the game sends first; any
state where he ignores the player; any path where he can be removed, swapped, reset or left
somewhere; hide-and-seek or walk events that can end with him not found; random negative
events; shop items implying harm or cure; unsafe human foods as snacks; cloud-conflict
prompts offering to overwrite progress with him; sign-out, account deletion or a device
change that loses him; contests with demotion, disqualification, sudden-death rounds or
critical judges.

Snacks are dog-safe treats only. Never chocolate, grapes, raisins, onion, garlic, chives,
xylitol, macadamia nuts, alcohol, caffeine, avocado, yeast dough or raw bones (ASPCA list),
since loving human food is one of his approved traits.

### 8.9 Errors, loading and glitches

Loki missing while Remy is present; T-pose or bind pose; mesh distortion, twisted limbs,
head spin; a frozen frame while the world moves; jitter that reads as trembling; a stuck
half-blink; missing textures or eyes; transparency sorting that makes him see-through;
missing shadow (he appears to float); pop-out; under-floor clipping; error or loading
strings pairing his name with failed, not found, missing, unavailable, timed out, null,
undefined, lost connection, fatal or crashed; reduced motion or pause freezing him lying
still without breathing; a low-detail fallback with a blank face; offline mode loading only
one dog.

### 8.10 Generated media and approval artifacts

Extra or fused limbs, melted or lopsided face, drifting eyes, inconsistent markings, wrong
size beside Remy (he is 75% of Remy's height); prompts or outputs using emotional words
that invite sad or pleading looks; near-photoreal renders; image-to-video run on real
photos; upscalers adding tear stains, cloudy eyes, a grey muzzle or thinness; gait
artefacts that look like a limp; any Meshy denylist clip or unreviewed cross-species clip;
prompts containing family names or private facts; unscreened candidate grids, failure
galleries, QA screenshots or test fixtures shown to the owner; file names in artifacts that
pair his name with harsh words.

### 8.11 Dev mode, logs and repository

Sliders or buttons that can push Loki outside approved states; animation scrubbers that can
hold a mid-blink or mid-stumble frame; labels such as kill, destroy, despawn, dead, orphan,
zombie, reap, terminate, abort, fatal, heartbeat lost, flatline or health check beside his
name; skeleton, bones or x-ray view toggles named that way on him; a free camera revealing
under-floor or hidden models; raw state names in the HUD; console errors and analytics
event names pairing his name with negative words; commit messages, branch names, PR titles,
test names and issue titles phrased as him failing or suffering; dev mode reachable by
accident on a family phone.

In this repo: the Dog lab must offer only allowlisted actions, moods and outfits; engine and
tooling words such as "dispose" or "release" stay on objects, never on a dog; dev mode is a
hidden per-device toggle (seven taps on the version label, or `?dev=1`, D8).

### 8.12 Two-dog and one-dog scenes

Remy searching, waiting, whining or lying beside Loki's things; Remy-only scenes composed
around an empty spot; the other dog described as asleep, away, at the hotel or resting;
rough play where the larger dog knocks him over; tense guarding of food between the dogs;
comparisons that make Loki the lesser dog; Loki trailing far behind on walks; Loki carried
because he cannot keep up (ask first whether a cuddle-carry is wanted). When Remy crowds
him, the approved response is a gentle walk away.

### 8.13 Signals that a feature must be optional

Make it off until someone chooses it if: it uses real material of him (photos, video,
recordings, real places); it refers to real dates or his age; it refers to his passing or to
remembering; it starts without a player action; it speaks for him; it shows a state outside
the approved list; it implies separation; it surfaces content automatically or at random;
it cannot be undone or changes how he looks, sounds or behaves; people outside the
household would see him; a child is the likely user; or anyone in the family hesitates.

## 9. Meshy action denylist and review list

From Meshy's quadruped library (127 actions, listed 2026-12-15 with a free read-only call).
The ids below are never downloaded, bound or shown, for any dog. The Meshy asset scripts
and the pack check must refuse them, and every `docs/GENERATION-LEDGER.md` entry for an
animation request lists the action ids requested.

**Denied:**

- Death: 1065 (cow), 1180 and 1181 (leopard), 1221 (rabbit), 1250 (wolf).
- Fear or distress: 1190 (leopard cower), 1252 (wolf howl).
- Attack and roar: 1192 and 1196 (pounce), 1197 and 1198 (tail whip), 1193 to 1195 (roar),
  1199 and 1200 (roar skyward).
- Tense fight-stance sets: leopard 1184, 1189 and 1203 to 1208; wolf 1253 and 1257 to 1263.

**Review before any use** (pre-screen against section 8.2, then the owner's motion gate):

- Lying or sleep poses: 1056 (cat, get up from lying on side), 1060 (cat sleep), 1183
  (leopard, get up from lying down), 1188 (leopard lie down), 1225 (rabbit lie down).
- Alert poses: 1064 (cow), 1223 and 1224 (rabbit), 1249 (wolf).
- Dog idles not yet previewed: 1097 (sub-category dog_over) and 1099 (dog_squat).

**The dog set** (ten actions, the first place to look): 1095 petted while sitting, 1096
eat, 1097, 1099, 1104 and 1105 idles, 1098 petted while standing, 1106 run, 1107 walk, 1108
wag tail. The plan's short list of other species' clips to try next is fox sit (1149) and
stretch (1147), cat sleep (1060), leopard lie down (1188) and fawn jump (1115); the sleep
and lie-down clips are on the review list above. Missing motion is filled by retargeting
the best existing clips and then by authoring in Blender on the shared skeleton (D23),
never by reaching for a denied clip.

His signature motions are compared first at gate G5 (paws-up greeting, sphinx rest, slow
stroll) and retargeted before any library clip replaces them: changing how he moves is
itself a sensitive change.

## 10. Drafts are held back

The owner approves everything new about Loki, and is shown only drafts that have passed the
pre-screen.

- Every generated image, clip, model, animation, render, screenshot, QA capture, candidate
  grid and test fixture involving him is checked against section 8 **before** it enters an
  approval artifact or any message to the owner.
- A draft where he looks wrong or unwell is held back, not shown. Failures are described in
  words (what failed, which check) and shown only if the owner asks to see them.
- Held-back files stay out of approval artifacts and are not committed; if one must be kept
  for a retry, give it a neutral name (for example `candidate-03`) and keep it local.
- Generation prompts never contain family names or private facts and never use emotional
  words that invite sad or pleading looks. The standing policy text for every prompt and
  any runtime text: never infer relationships, dates, personal history, health, grief or
  emotions; never invent a memory; never speak as Loki.
- Gate order for anything showing a dog: likeness, then key poses, then motion, then
  in-game. A later step never starts on a draft that has not passed the earlier ones.
- Inputs to outside services follow D12 and D29: only renders of the 3D models or dogs-only
  frames and crops, each logged with its SHA-256 before submission.

## 11. How a change involving Loki ships

1. Build it to the same rules as every dog (no special-casing by id; personality numbers
   and pack data only).
2. Pre-screen it (section 10) and run the red-flag checklist (section 8). Fix every hit.
3. For any new or changed look, pose, motion, expression, sound or line: an owner gate,
   published as a fresh artifact, recommended option pre-selected, with plain option labels.
   A fix that starts with a failing test, only brings back behaviour the owner has approved and
   passes the pre-screen may go live without its own page; it is listed for the owner the same day.
4. After approval: pin the asset by hash in its pack, record the decision in
   `docs/DECISIONS.md`, and keep the approved bytes frozen. Copy, never edit in place.
5. Before each release: run the checklist again on every screen, clip, sound and string
   that involves him.

## 12. Questions kept for the owner

Asked gently, one at a time, each with a kind default and a "decide later" choice, never
about when or how. Defaults apply until answered.

| Question | Default until answered | Where it is asked |
|---|---|---|
| Which moods and habits were especially him, and anything to correct or leave out | Answered at G1 on 2026-12-15 (`docs/DECISIONS.md`) | G1 |
| Who is home today | Both, with no explanation shown | G1, in Settings |
| Which of his real tricks to use, and anything he should never be shown doing | No "play dead", "bang" or "speak" for him | G9 |
| Whether his tongue tip should ever show | Closed mouth, as approved | G8 |
| Dates or seasons to keep quiet on | No dates shown anywhere (the seasonal outfit default stays, D20); nothing new about him released on a day the owner names, with no reason ever needed | When release timing comes up |
| Whether a cuddle-carry is wanted | Not shown | G10 |
