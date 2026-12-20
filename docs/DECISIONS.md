# Decisions

What is decided, what waits on a review gate, and the log where every new ruling is
recorded. A recorded ruling outranks a later prompt; to change one, the owner rules again
and a new log entry supersedes the old one (the old entry stays).

Decisions D1 to D31 were settled when the owner approved the plan on **2026-12-15**. Every
game-design and visual direction was deliberately left to a review gate (G1 to G19), run as
a fresh artifact; until a gate is decided its recommended option is built behind a switch in
`src/config/gates.ts` and nothing is locked (D7).

## Settled on 2026-12-15

| # | Decision |
|---|---|
| D1 | Plan first; design and visual choices are review gates run as artifacts after approval |
| D2 | Audience: family and close friends; private link; short privacy note |
| D3 | Something playable by **Dec 25**; voice, walks, contests in January |
| D4 | Claude opens PRs and merges them once CI is green and it has checked the preview |
| D5, D6 | Dogs are modular **dog packs** added by the developer; roster of any size; no in-game dog creator |
| D7 | While a gate waits: keep building plumbing and the recommended option behind a switch; nothing locked; no paid generation on an unapproved direction |
| D8 | Dev mode: a hidden toggle in every build (7 taps on the version, or `?dev=1`), per device |
| D9 | Must-pass devices: Galaxy Z Fold6 (cover and unfolded) and a recent iPhone, browser and installed; desktop works, untuned |
| D10 | Own save per player; `householdId` in the data model from day one for a later shared mode |
| D11 | Dec 25: guest play and Google sign-in. Phone sign-in in January (needs Blaze and an SMS allow list) |
| D12 | Real photos and video allowed as references only when hand-picked by the owner into `references/`. Claude may open and study them locally; they are never committed or copied elsewhere. Only dogs-only images, frames or crops are ever uploaded to a generation service, each logged; clips with people or voices stay local |
| D13 | No Analytics |
| D14 | Voice tricks respond to each player's **own words** (any language); tap controls always work |
| D15 | Players are adults and teens; the game stays child-safe (icons and short labels) |
| D16 | English only; all text in one strings file per language |
| D17 | **Loki's September rule carries over unchanged** (`docs/LOKI.md`) |
| D18 | Needs use a **comfort floor** for both dogs; absence costs nothing; care adds a boost |
| D19 | **Re-rig both dogs with Meshy's quadruped skeleton** and use its animation library |
| D20 | Loki's outfit keeps the seasonal default (Christmas sweater in December; a manual choice wins) |
| D21 | The re-rig is proven in parallel; the Dec 25 build runs on the current rigs until a Meshy rig is approved (cut-off about Dec 20) |
| D22 | Meshy rigs only; approved meshes, textures, painted eyes and sweaters untouched. Texture refinement is a separate January gate on copies |
| D23 | Missing motion: other library clips, then retarget the best existing clips, then author the rest in Blender on the shared skeleton. Never death or cower actions |
| D24 | No spending caps; existing balances only; every spend logged in a ledger; never buy credits |
| D25 | Dec 25 scope = **Care core** (home scene, both dogs, pet, feed and water, status chips, Loki's wardrobe, hints, settings, dev mode, guest save with Google sync, installable and offline). *Note: G3 (2026-12-15) replaced the status chips: nothing on screen, the dogs show what they would like, and a tap opens each dog's card (log below). Since 2026-12-17 a tap opens nothing and the wardrobe is a Settings section (log below).* |
| D26 | The earlier project's Codex cross-review and non-Fable model rules do not apply; CI plus an independent review agent per PR |
| D27 | Protect `main`: PRs only, green CI required (after the bootstrap commit) |
| D28 | Gates are small and grouped: one fresh artifact per topic, up to three related cards |
| D29 | Both dog models (no photos) may be uploaded to Meshy for rigging; every upload logged |
| D30 | Firestore in `us-central1` (permanent) |
| D31 | Dec 25 sound: the approved Home Again daypart tracks at quiet levels, soft touch and bowl effects, the existing synthetic dog cues used sparingly; nothing recorded from either dog |

## Review gates

Each gate round is a fresh artifact: up to three cards, options side by side with the
recommended one pre-selected, trade-offs, what happens next, and Approve and Feedback.
Recommendations are in brackets.

### Before Dec 25

| Gate | Cards | Status | Switches |
|---|---|---|---|
| G1 Who they are | A one-page sheet per dog: traits to behaviours, favourite foods and toys, real tricks and habits, moods that were especially them, anything to correct or leave out [the brief plus the documented habits; Remy the picky eater, Loki the food lover, steady and determined]; a quiet "who's home today" choice (both, Remy, Loki) [in Settings, default both, no explanation shown] | **Decided 2026-12-15** (log below). Two follow-up proposals (shy/mischievous mood reading and four new habit captions) **stay held** until the owner confirms | `dogs.newMoods` (held), `captions.newHabits` (held) |
| G2 Home | Framing and camera [first recommended: a fixed portrait diorama, dogs filling the top 60%; the review page recommended Follow, which was chosen]; backdrop [a 3D room rebuilt on the cover-art composition: arched window, rug, beds, bowls, painted view]; who the player is on screen [an unseen hand] | **Decided 2026-12-17** (log below): Follow, keep this room, an unseen hand. **Follow-up decided 2026-12-19:** tuned Follow goes live, and for a toss the view eases out to the whole floor (`widen`) | `home.camera` (decided), `home.tossView` (decided `widen`; `stay` kept as a dev-mode choice) |
| G3 HUD and navigation | Status [picture "want" chips per dog, full meters one tap away]; navigation [labelled bottom tabs, home as the hub; unbuilt tabs hidden]; care controls [3 to 4 large labelled buttons] | **Decided 2026-12-15** (log below); **changed 2026-12-17**: tapping a dog opens nothing (the card is removed) and outfits move to a Wardrobe section in Settings. **Confirmed 2026-12-19** in [round B](../gates/dec25-20261219/g3-wardrobe/index.html). Wardrobe stays in Settings. | `hud.status`, `hud.care` (both decided) |
| G4 Care loop | Petting, feeding and watering interactions; how wants show in each dog's character; what good care gives [a visible "attentive" boost]; the pantry before the shop exists [stocked] | Play **decided 2026-12-18**: toy tosses and fetch, resting faces to the room and a stroke that slides onto a dog (log below). **Everyday care decided 2026-12-19** in [round B](../gates/dec25-20261219/g4-care/index.html). Keep the touch, wake, asking and meal routines, a brighter look, all four foods and a glance with a caption for a full bowl. | `care.boost`, `care.waterRefill` (both decided) |
| G5 Meshy re-rig | Per dog: side-by-side clips, current rig against the Meshy rig, close portrait framing; which library clips to keep; switch now, keep current or retry. His signature motions (paws-up greeting, sphinx rest, slow stroll) compared first | **Decided 2026-12-17**: both dogs approved in motion (Remy round 6, Loki round 7) and in the game; both packs integrated in PR 18 after PRs 14 and 17, with the in-game choices logged in PR 20 | |
| G6 Brand and first run | Wordmark and app icon with both dogs (needs a 2D Loki mark: Krea candidates and variants); first-run flow [one tap, straight into the home]; sign-in prompt [after the first care session, with Later]; copy voice | **Decided 2026-12-15** with G6b (log below). **Timing decided 2026-12-19** in [round B](../gates/dec25-20261219/g6-offer/index.html). Only care the player starts counts. Hosted Google sign-in stays on hold. | |

<a id="open-reviews-prepared-on-2026-12-19"></a>

### Reviews approved on 2026-12-19

The owner approved all five selections in round B. The original [Wardrobe](../gates/dec25-20261219/g3-wardrobe/index.html),
[everyday care](../gates/dec25-20261219/g4-care/index.html) and [offer timing](../gates/dec25-20261219/g6-offer/index.html)
pages remain as evidence. The decisions below govern play. The two G1 proposals and
hosted Google sign-in remain on hold.

For an offline copy, run `node gates/dec25-20261219/pack.mjs --out <fresh-folder>`.
Each HTML file in the output opens on its own. The source pages use the adjacent kit,
scripts and images. `node gates/dec25-20261219/check.mjs` checks both forms offline.

### Separate owner timing item (not a Dec 25 blocker)

- **Close-up view and daypart room lighting:** G2 (2026-12-17) deferred a close-up petting/face view and morning, midday and evening room light to a separate gate. Today, Home Again music already follows local device time (D31, `src/audio/daypart.ts`), while room light stays fixed warm daylight (`src/scenes/home/lighting.ts`). Confirm timing separately with the owner rather than pulling time from Dec 19–22 stabilization and real-device checks.

### January

| Gate | Topic | Status |
|---|---|---|
| G7 | Washing | Open |
| G8 | Expressions (face controls, emotes, eyelids at close range) | Round 1 **decided 2026-12-17**: Loki's softer blink. Round 2 **decided 2026-12-18**: faces kept up where the eyes can be seen (logs below); the rest open |
| G9 | Tricks and voice (trick list, teaching flow, hand signals with equal rewards; the own-word matcher chosen by a measured spike: MFCC plus DTW against a small speech-embedding model) | Open |
| G10 | Walks (route, presents, encounters, the old cast) | Open |
| G11 | Disc (a ground-level accuracy format for Loki) | Open |
| G12 | Agility | Open |
| G13 | Contests (three per local day, silent reset, honest placings with a warm ending, no demotion, original class names) | Open |
| G14 | Economy and shop (original currency names; basic supplies never run out) | Open |
| G15 | Interiors | Open |
| G16 | Sounds and music | Open |
| G17 | Texture refinement (D22) | Open |
| G18 | Keepsakes (photo mode, a hand-built scrapbook, never an automatic montage) | Open |
| G19 | Phone sign-in | Open |

Also an **asset gate** for every batch of new dog clips, expressions or 2D dog art,
pre-screened against `docs/LOKI.md` before it is shown.

## Decision log

Newest first. One entry per ruling. Quote the owner's own words for the choice; never
paraphrase a ruling about Loki.

```
### YYYY-MM-DD: <gate or topic> (<gate id or D-number>)
- Asked: <the question, in one line>
- Options: <the options shown; mark the recommended one>
- Chosen: <the option> ("<the owner's words>")
- Source: <artifact link and round, or the chat message>
- Changes: <switches set in src/config/gates.ts, files and docs updated>
- Supersedes: <earlier entry, or none>
```

### 2026-12-19: When to offer sign-in (G6)
- Asked: which moments count toward a guest’s optional offer?
- Options: Only care the player starts (recommended), Every care moment.
- Chosen: “Approved” — “Which moments count? — Only care the player starts”
- Source: [G6 round B](../gates/dec25-20261219/g6-offer/index.html), owner reply in chat.
- Changes: count two completed moments started by the player in one visit, then wait for
  three quiet seconds. Keep the once-per-device limit, Later, guest saves and all earned
  progress. Hosted Google sign-in and sync remain on hold.
- Supersedes: the interpretation that self-directed activity can advance the G6 offer.
  The rest of the first-run decision stands.

### 2026-12-19: Everyday care (G4)
- Asked: keep the touch, wake, asking, meal and water routines, and how should
  attention, the stocked pantry and a full bowl feel?
- Options: A brighter look (recommended) or Keep the usual response. Keep all four handy
  (recommended) or Try a shorter menu. A glance and a caption (recommended), Just the
  caption or Keep just the sound.
- Chosen: “Approved” — “Keep the described touch and wake responses, individual ways of asking for care, meal routines and water refills with the choices below.”
  - “A little attention — A brighter look”
  - “A stocked pantry — Keep all four handy”
  - “Fresh water — A glance and a caption”
- Source: [G4 round B](../gates/dec25-20261219/g4-care/index.html), owner reply in chat.
- Changes: decide `care.boost` as `attentive` and `care.waterRefill` as `glance-caption`.
  Keep the four foods in one picker. A full bowl gets a caption with or without sound.
  An awake dog who is free to look can glance at the bowl for up to 1.5 seconds.
  A resting dog can keep resting. A refill alone earns no drink.
- Supersedes: the provisional care choices. The 2026-12-18 play decisions stand.

### 2026-12-19: A place for outfits (G3)
- Asked: where to find Wardrobe?
- Options: Keep it in Settings (recommended), Try another spot.
- Chosen: “Approved” — “Where to find Wardrobe — Keep it in Settings”
- Source: [G3 round B](../gates/dec25-20261219/g3-wardrobe/index.html), owner reply in chat.
- Changes: retain the existing section in Settings. A tap keeps the room in view and
  the seasonal outfit stays the default.
- Supersedes: the pending placement review from 2026-12-17. The other G3 decisions stand.

### 2026-12-19: The follow view, tuned, and tossing a toy in it (G2 follow-up)
- Asked: how the view behaves while a toy is tossed (it showed little open floor, so about one
  toss in four found no clear spot and a dog could walk partly off screen while the toy flew);
  and whether the tuned Follow (dogs lower and larger after play) replaces the live view, the
  look promised on 2026-12-17 before it goes live.
- Options: while you toss a toy: ease out for each toss (`widen`, recommended), hold the view
  (`stay`), another round. Coming back in after play: put the tuned follow view live
  (recommended), another round.
- Chosen: ease out for each toss; put the tuned follow view live (saved 2026-12-19 5:23 am).
  No feedback notes.
- Source: G2 follow-up review artifact "The follow view, tuned" (slug
  6a97e965-cd7d-45b0-9f99-94123b9171fe), decision key decisions/g2. Evidence: five clips
  recorded from the game on a phone and the unfolded Fold, each passed a frame-by-frame
  pre-screen; a probe of 100 seeds of 180 s each: with a toss every 6 s on a phone, `widen`
  accepted 88.6% with no dog off screen, `stay` 75.3% with about 306 s partly off screen; a
  toss waits a median 2.05 s, at most about 2.6 s, for the camera to come to rest.
- Changes: `home.tossView` decided `widen`. `stay` stays in the switch because the page told
  the owner they could flip between the two later in dev mode, under Gates. Held back from the
  page and left open: in two takes one dog stood between the camera and the other's bowl
  (where the dogs stand at the bowls, a separate sim fix); from the high whole-floor view a dog
  looking down shows the top of its head (G8); the view reverses back out when the toy picker
  opens while it is still coming in.
- Supersedes: none.

### 2026-12-18: Toy play and resting faces to the room (G4, play)
- Asked, card 1 (tossing a toy and fetching): with this round on the right of three before-and-after
  clips in the wide view (a toss landing on open floor, a whole fetch, both dogs fetching at once
  with their heads apart), does it look like the two of them playing. Card 2 (resting and watching):
  with this round on the right of two clips of Loki in the follow view (a long rest, watching the
  room), does it look like him.
- Options: card 1, use the new toy play (recommended) or another round first; card 2, faces to the
  room (recommended) or another round first.
- Chosen: both recommended options (saved 2026-12-18 8:15 pm). No feedback notes.
- Source: G4 review artifact "Playing with toys, and resting" (slug
  aa5819b9-7474-48c8-8332-8eb98748ad74), decision key decisions/g4. Evidence: the game's own
  recordings at phone size, before (main e6bbdb3) and after (toss round 4) from the same seeds,
  checked frame by frame against docs/LOKI.md section 8.
- What the owner approved, every dog alike: a toss flies along a path clear of both dogs and lands
  on open floor; a dog fetches it back and sets it down by the player; heads stay apart; soft toys
  lob low rather than slide; no gait on the spot. A resting or watching dog with nothing else to look
  at looks at the player; a dog standing about turns no further than side-on; sleepiness shows only
  lying down, and a tired dog lies on the rug rather than sitting; a stroke that starts just beside a
  dog and slides onto it pets it. Also in the round, under docs/LOKI.md's signs of life: the eyes
  never stay open longer than 8 s, and a blink waits for the head to settle.
- Told the owner, left for later: in the follow view about 1 toss in 5 gets "no clear spot just
  now" (a wider view while a toy flies would be its own choice); a toss from the hand takes a little
  over a second in the air, slower than before.
- Changes: branch claude/toss-path (toss round 4). No switch: there were no options in the game to
  compare. This closes the two items left open by G8 round 2 (the sleepy sit turned away, the long
  sit facing the window).

### 2026-12-18: Faces kept up where the eyes can be seen (G8 round 2)
- Asked: with the change on the right of five before-and-after clips (hoping for a taste in the
  follow view; watching a toy on the floor, getting up to fetch, watching a toss and being stroked
  in the wide view), does Loki look like him.
- Options: keep their faces up (recommended), keep today's look.
- Chosen: keep their faces up (saved 2026-12-18 7:42 am). No feedback notes.
- Source: G8 review artifact "Faces up, where their eyes show" (slug
  a6ce81f7-2e66-4913-b774-6edfb4b929df), decision key decisions/g8. Evidence: the game's own
  recordings at phone size, checked frame by frame against docs/LOKI.md section 8. The page told
  the owner that in the wide view a look at a toy at the back of the rug still lowers the face a
  little (the head's reach up is 12 degrees), and that a brief lid flutter while stroked is the
  same on both sides.
- Changes: every dog alike, through the engine's face lift and the sim's viewer-facing sits (branch
  claude/level-gaze). The switch `dogs.faceLevel` is removed; the actor's `faceLevel` option
  stays only as the tests' reference.
- Open from the same audits, not caused by this change, for a later look: a sleepy sit turned away
  with half-closed eyes, and a long sit facing the window (docs/LOKI.md 8.2 to 8.4).

### 2026-12-17: A softer blink for Loki (G8 round 1)
- Asked: do Loki's new eyelids, the colour of his coat with a soft brown line where they meet,
  look like him at rest and as he carries his chicken.
- Options: use the softer blink (recommended), another look.
- Chosen: use the softer blink (saved 2026-12-17 10:56 pm). No feedback notes.
- Source: G8 review artifact "A softer blink for Loki" (slug e2fa7061-f3e4-42cf-9c39-6c3f0e13c0a2),
  decision key decisions/g8. Evidence: two close portraits drawn by the game (at rest; in his
  everyday sweater carrying his chicken), shown looping at normal speed with no pause control,
  after three independent frame-by-frame screenings with no LOKI.md section 8 flag. The page told
  the owner two details the screenings saw only when paused: for an instant as the lids move their
  edges show a thin, slightly sharp line, and the closed lids are a little cooler and paler than
  the fur on his brow.
- Changes: Loki's pack takes the new lids (Codex, PR 24, branch codex/soft-lids). Before it goes
  live: the shared blink fix (one whole closing pose per frame, not the largest value of each
  shape on its own; Codex's request in artifacts/g8a/SCREENING.md), a check of both dogs in
  profile, while petted, when sleepy and with overlapping blinks, and a look on a phone preview.
- Supersedes: none.

### 2026-12-17: How the home is framed (G2)
- Asked: how close the everyday home view sits to the dogs (Wide, Follow or Close); whether to
  keep the room built on the cover art's layout; and how the player appears on screen. The
  close-up view for petting and faces, and morning, midday and evening light, were left to a
  separate gate.
- Options: framing: Follow (recommended), Wide, Close. Room: keep this room (recommended),
  another pass. Player: an unseen hand (recommended), a soft mark under the finger.
- Chosen: Follow; keep this room; an unseen hand (saved 2026-12-17 5:44 pm). No feedback notes.
- Source: G2 review artifact "How the home is framed" (slug c9c4330d-3d52-4588-bb0b-9f5b0fcde7e1),
  decision key decisions/g2. Evidence: the same busy stretch recorded from the game at phone size
  in each framing (trimmed after a frame-by-frame pre-screen), rest-time stills on a phone and
  settled stills on the unfolded Fold. Measured standing heights on a 390x844 phone: Wide about
  33 and 45 px, Follow about 96 and 138 px, Close about 71 and 126 px.
- Changes: `home.camera` decided `follow`; Wide and Close are removed. The page promised
  one follow-up, shown to the owner before it goes live: in every framing the bottom third of a
  phone screen was mostly bare floor, so Follow is tuned to sit the dogs lower and larger.
- Supersedes: none.

### 2026-12-17: Tapping a dog opens nothing (G3 change)
- Asked: not asked at a gate; the owner's own request in chat on 2026-12-17, after playing the
  build with the G3 card in place.
- Options: none shown. The owner's words: "remove the dog menus that open when a dog is
  tapped, it breaks immersion".
- Chosen: no menu or card opens when a dog is tapped. Where outfits live now is built in
  Settings (a Wardrobe section) and waits on the owner's confirmation at the next G3 review
  artifact.
- Source: the owner's chat message, 2026-12-17.
- Changes: the dog's card is removed (`src/ui/hud/DogCard.tsx` and its tests and styles, the
  `dogCard` strings, and `GameActions.watchSceneTaps`). A tap on a dog still reaches the sim as
  `tap-dog`, so the dog notices the player in the world; every floor tap now reaches the dogs too (none is held back
  to put a card away), and the input layer's empty-tap signal is gone. Keyboard, switch and
  screen-reader players get focus-only "Pet <name>" and "Call <name>" buttons for each dog
  (`src/ui/hud/DogKeys.tsx`), hidden until focused. Nothing on screen reads a mood or want; the
  card's warm lines ("<name> seems content.", "<name> is ready for a snack.") stay as a
  description only screen readers read on each Pet button, so a player who cannot see the
  scene still learns what a sighted player reads from how the dog moves (`DogChip.mood` and
  `DogChip.want` stay for this alone). The trade-off: that description is heard only when a
  Pet button has focus; nothing is announced unprompted when a want rises, so the game never
  reaches out. Outfits move to a Wardrobe section in Settings
  (`src/ui/settings/WardrobeSection.tsx`, replacing the Outfits section). Where outfits live
  is an open G3 item with no switch, as there is only one option to show; the owner confirms
  it, or names another place, at the next G3 review artifact. The seasonal default (D20) is
  unchanged and a manual choice still wins. The first-run hint "Tap a dog to see how they
  are." is removed; the pet and Care hints stay. `docs/DESIGN.md` section 9, `docs/DEVICE-CHECKLIST.md`, the e2e smoke test and
  `scripts/gates/capture-home.mjs` (a Settings Wardrobe shot in place of the card shots) are
  updated.
- Supersedes: the card parts of "2026-12-15: HUD and navigation (G3)" (tapping a dog opens a
  small card; the focus-only "About <name>" buttons). The rest of that entry stands.

### 2026-12-17: Both dogs in the game (G5)
- Asked: are Loki's and Remy's new packs ready for the live site as they play in the game, and
  do the two dogs share the room well. Loki's card showed his mealtime (head in the bowl, then
  backing straight out) and his sit in an excited mood with the softened plume. Remy's card
  showed the four motions not reviewed before (curled-up nap, play bounce, look around, carry
  walk), noted that his nap was adjusted after round 6 and that one back paw sits a few
  millimetres into the floor in his approved sit. The third card showed a busy minute with a
  toy, a meal and another toy, the two dogs side by side without touching.
- Options: Loki: ready for the live site (recommended), another round first, keep today's rig
  for now. Remy: the same three. Together: they share the room well (recommended), another look.
- Chosen: Loki "Ready for the live site"; Remy "Ready for the live site"; together "They share
  the room well" (saved 2026-12-17 8:47 am). No feedback notes.
- Source: G5 review artifact "Both dogs in the game" (slug bdcf4725-de08-494b-978e-118648047671),
  decision key decisions/g5. Evidence: clips recorded from the built game at phone size on PR 18
  (the integration of #14 and #17 with the shared pieces and the body-shaped footprints) and
  checked by Claude with /watch; the PR 18 preview for the owner's phone.
- Changes: G5 is decided. PR 18 is merged, which switches both dogs to their Meshy packs on the
  live site (it also carries #14, #17 and Codex's refreshed grip reports, #19). Not yet checked
  on a real device: Remy rising from his curl, and everything in docs/DEVICE-CHECKLIST.md.
- Supersedes: none (closes the G5 rounds above).

### 2026-12-16: Meshy re-rig, round 7 (G5)
- Asked: use Loki's round 7 movement set (the rebuilt sit, with his round 5 eating, sniffing,
  picking up and lying down), another round first, or keep today's rig. His looser tail plume
  and higher paws-up were asked separately on their own page.
- Options: Loki: use this set (recommended), another round first, keep today's rig. Plume: use
  this plume (recommended), another look, leave the plume as it is.
- Chosen: Loki "Use this set"; Loki's tail plume "Use this plume" (plume saved 2026-12-16
  8:21 pm, sit saved 8:22 pm). No feedback notes.
- Source: G5 review artifacts "Loki's sit, round 7" (slug 996d922d-cf6c-486a-9952-174fb22c8a3f)
  and "Loki's tail plume, round 7" (slug 530bff04-eee5-4f02-af4d-f4a91d7aad7b), decision key
  decisions/g5 on each. Evidence: Codex's branch codex/g5-round-seven (commit 98c039a,
  artifacts/g5g and artifacts/g5g-plume), checked by Claude with /watch, with Remy's approved
  round 3 sit shown beside Loki's for comparison. The page noted that Loki's chest and front legs
  keep today's lower, relaxed lean, so from the side he sits lower and longer than Remy; the
  owner approved the sit as shown.
- Changes: Loki's movement set (the round 7 sit, his round 5 eating, sniffing, picking up and
  lying down, and the earlier approved rows) and the round 7 plume with the higher paws-up are
  approved to go into pack preparation alongside Remy's set. No pack has switched. Both packs
  still need phone-budget clip selection, the checks in the game with toys and outfits, and a
  phone preview before anything goes live; Remy's run still needs its floor-contact recheck
  around 19/60 s. When Loki's rig switches, the game side moves his bowl stand-off closer
  (Claude). G5 motion is approved for both dogs; the in-game gate follows.
- Supersedes: none.

### 2026-12-16: Meshy re-rig, round 6 (G5)
- Asked: per dog, use the round 6 movement set, another round first, or keep today's rig. Loki's
  softer tail plume was asked separately on its own page.
- Options: Remy and Loki: use this set (recommended), another round first, keep today's rig.
  Plume: use the softer plume (recommended), keep the current plume, another look.
- Chosen: Remy "Use this set"; Loki "Another round first"; Loki's tail plume "Another look"
  (movements saved 2026-12-16 3:40 pm, plume saved 3:41 pm).
- Owner's note on Remy (verbatim): "Remy is good".
- Owner's note on Loki (verbatim): "loki's hind legs in sitting position look unnaturally bent,
  use remy's sitting position as reference".
- Owner's note on the plume (verbatim): "Plume still looks too stiff and unaffected by gravity".
- Source: G5 review artifacts "Meshy re-rig review, round 6" (slug 160f17c6-5f5e-476f-9c48-801629dac9d7)
  and "Loki's tail plume, round 6" (slug 4d783b5d-98be-4edc-8c49-8c144ce9a4fb), decision key
  decisions/g5 on each. Evidence: Codex's branch codex/g5-round-six (commit 168ea7c,
  artifacts/g5f and artifacts/g5f-plume), checked by Claude with /watch.
- Changes: Remy's movement set (the round 6 eat, sniff and pick-up reaches with the round 5
  paws-up and lie, and the smoother run from round 4) is approved to go into pack preparation.
  No pack has switched. It still needs the phone-budget clip selection (the model is over the
  3 MB budget), the recheck of the run's floor contact around 19/60 s, and the checks in the
  game with a toy and outfits. Round 7 (Codex): Loki's sit rebuilt so his hind legs fold the
  way Remy's approved sit does, with the rump still resting on the floor; his plume made to
  hang and follow his movement under gravity with more visible give than the softer plume of
  round 6, which still read as stiff, shown again on its own page. Nothing else in Loki's rows
  drew a note, so his round 5 eating, sniffing, picking up and lying down stay as they are
  unless the work disturbs them.
- Supersedes: none.

### 2026-12-16: Meshy re-rig, round 5 (G5)
- Asked: per dog, use the round 5 movement set, another round first, or keep today's rig. Loki's
  tail plume (two tail controls) was asked separately on its own page.
- Options: Remy and Loki: use this set (recommended), another round first, keep today's rig.
  Plume: use the two tail controls (recommended), keep the current plume, another look.
- Chosen: Remy "Another round first"; Loki "Another round first"; Loki's tail plume "Another look"
  (artifact "Loki's tail plume, round 5", slug 2ff7ad0e-f091-4ca2-aeeb-f79f169aa04f, saved
  2026-12-16 1:27 pm). The two tail controls are not adopted yet.
- Owner's note on the plume (verbatim): "I want the tail plume to look more natural and affected by
  gravity, right now it looks too stiff and rigid".
- Owner's notes on Remy (verbatim): "round 5 whenever he bends his head down his neck unnaturally
  caves in at the top/back of his neck, loki's similar movement looks way more natural so can use
  that as a reference for what it should look like".
- Owner's notes on Loki (verbatim): "The round 5 sit still doesnt have Loki's rump close enough to
  the floor, it should be touching the floor to look more natural and relaxed similar to today's
  rig, but with the hind leg positioning fixed".
- Source: G5 review artifact "Meshy re-rig review, round 5" (slug f8f51457-05ba-4fb2-aabd-87e302080491),
  decision key decisions/g5, saved 2026-12-16 1:25 pm. Evidence: Codex's PR 10
  (codex/g5-round-five, artifacts/g5e, artifacts/g5e-plume), checked by Claude with /watch.
- Changes: round 6 (Codex): Remy's reaches (eat, sniff, pick-up) rebuilt so the top and back of his
  neck keep their shape as his head goes down, using Loki's matching reach as the reference;
  Loki's sit with the rump resting on the floor as in today's rig, with the hind legs positioned
  naturally; Loki's plume made to hang and follow his movement under gravity, loose rather than
  stiff (soft secondary motion that settles after he moves), in the sit and in the higher paws-up,
  then shown again on its own page. Nothing else in the round 5 rows drew a note (Remy's lie and paws-up, Loki's eat,
  sniff, pick-up and lie), so they are unchanged unless the work disturbs them.
- Supersedes: none.

### 2026-12-16: Remy's run, round 4 (G5)
- Asked: Remy's run on the Meshy rig: a smoother tail, today's run, or another refinement.
- Options: use the smoother tail (recommended), keep today's run, another refinement.
- Chosen: **use the smoother tail** (approved, no feedback). It covers the run only.
- Source: G5 review artifact "Remy's run, round 4" (slug a93793a5-d9df-454e-b9da-68ab1bec0a82),
  decision key decisions/g5, saved 2026-12-16 8:46 am. Evidence: Codex's branch codex/run-tail
  (artifacts/g5d/remy, screening note artifacts/g5d/SCREENING.md), checked by Claude with /watch.
- Changes: Remy's `carried_run` on the Meshy rig keeps the smoothed tail (assets-source/meshy/remy/
  combined-run-r4.glb); it ships when his rig is switched, which still waits for the owner's
  approval of his other motions (round 3 notes, logged above). Nothing in the game changes now.
  The run's contact check at 19/60 s (about 3 mm under the floor between two frames) is rechecked
  before in-game use.
- Supersedes: none.

### 2026-12-15: Meshy re-rig, round 3 (G5)
- Asked: per dog, switch with the round 3 set, keep today's rig, or another round first; and
  whether to add tail bones through Loki's plume.
- Options: Remy: switch with this set (recommended), another round first, keep today's rig.
  Loki: switch with this set (recommended), keep his current rig, another round first. Plume:
  add tail bones and show me (recommended), leave his tail as it is.
- Chosen: Remy "Another round first"; Loki "Another round first"; Loki's tail plume "Add tail
  bones and show me". The plume change comes back on its own page before anything else uses it.
- Owner's notes on Remy (verbatim): "Lying down round3 pose looks like he's floating above the
  ground slightly, also the (from his other side) lying down pose looks like his left hind leg
  is merging into his body, make it match the other hind leg , paws up hello round 3 pose the
  front paws are tilted downward too much, try making his paws point more upwards so that the
  pads on the bottom of his paws are facing up and visible to the hypothetical human he's saying
  hello to, rest of body looks mostly fine just make him stand up a bit straighter and try to
  make it look like he's a little wobbly to emphasize his attempts to balance on just his hind
  legs".
- Owner's notes on Loki (verbatim): "round 3 eating his head is angled unnaurally downward, his
  neck should be more outstretched like today's rig but just angled more down to meet the food
  bowl, if his front body needs to be angled downward more can bend his front legs a bit but his
  hind legs should be relatively straight as if standing, similar feedback for sniffing
  animation his head is bent too far unnautrally downward, make it more realistic and bend the
  front half of the body together rather than just the head, the sit position is a little better
  for round 3 but his rump is not touching the floor and his lower hind legs look off and
  unnatural still, and the back half of his body needs to generally be lower to the floor for a
  more natural looking sit. Round 3's lying down has a smoother animation but the pose itself
  looks off, he looks like he's sitting much higher off the floor especially the front of his
  body including the head, need to keep the distance from floor of today's rig to look like a
  more natural, comfortable and relaxed lying down pose, there is also an unexplained indent
  around his front leg's "wrists" near the paws where it should be more of a straighter leg
  shape similar to his standing poses. Picking up and putting down toy animation similar to the
  feeding animation has an unnatural bend to his neck".
- Source: G5 review artifact (Meshy re-rig review, round 3, slug 6c502a77-cf97-41df-8e7e-8b56be6d191f),
  decision key decisions/g5, saved 2026-12-15 8:56 pm.
- Changes: round 4 (Codex owns the 3D work, docs/HANDOFF-3D.md): Remy's lie lowered onto the
  floor and his far hind leg matched to the near one; Remy's paws-up with the paws turned up so
  the pads show, a little more upright, with a small wobble. Loki's eat, sniff and pick-up as a
  whole front-body reach (hind legs standing straight, front legs may bend a little) with the
  neck outstretched as today's; his sit with the rump on the floor, the back half lower and the
  lower hind legs natural; his lie as low as today's, head and chest at today's height, the
  wrist indent removed; two or more tail bones through his plume, then his higher paws-up and
  sit re-checked, on their own gate. Remy's eat, sniff, pick-up and run tail stay open as
  before.
- Supersedes: none.

### 2026-12-15: Meshy re-rig, round 2 (G5)
- Asked: per dog, switch with the round 2 set, keep today's rig, or another round first.
- Options: Remy: switch with this set (recommended), another round first, keep today's rig.
  Loki: switch with this set (recommended), keep his current rig, another round first.
- Chosen: Remy "Another round first"; Loki "Another round first".
- Owner's notes on Remy: lying down "looks even more off, the legs bend unnaturally inward and
  the rump/hind quarters area is too high for a relaxed sitting position"; paws-up hello "looks
  better for the legs pose but the paws look unnautrally low and look like theyr'e still in the
  stand position, the paws should be higher and closer to his face with the paws
  curled/angled downward"; sit: "rump and hindquarters don't look low enough/close enough to
  the ground and still look like he's in a crouched position because his rump isn't touching
  the floor".
- Owner's notes on Loki (verbatim): "His hindquarters look like they flip backwards
  unnaturally when he sits and his tail doesn't look close enough to the floor in the seated
  position In the resting position his hind legs look like theyr'e floating a little above the
  ground, and there is a weird disjointed shift in the angle of his hind legs that looks
  unnautral while crouching into the resting position, try using the /watch skill to audit his
  movement here, the eating pose has an unnautral bend in both his front and hind legs, his
  legs should be standing straighter and with his neck outstretched and angled slightly
  downwards to meet the food bowl, his sniffing animation has a slight bend in his front and
  hind legs that looks unnautral, should keep his legs relatively straight to keep it looking
  natural".
- Note: Loki's sit, rest, eat and sniff in round 2 were today's motions carried over, so these
  notes apply to today's game as well.
- Source: G5 review artifact (Meshy re-rig review, round 2), saved 2026-12-15.
- Changes: round 3 authors new sit, lie and paws-up for Remy and new sit, settle and rest, eat
  and sniff for Loki, after a frame-by-frame audit and study of the owner's videos.
- Supersedes: none.

### 2026-12-15: Meshy re-rig, round 1 (G5)
- Asked: per dog, switch to the Meshy rig, keep today's rig, or repair and look again.
- Options: Remy: keep today's rig for Dec 25 and switch in January (recommended), switch before
  Dec 25, keep today's rig for good. Loki: keep his current rig (recommended), repair and look
  again, switch with what passed.
- Chosen: Remy "Switch before Dec 25"; Loki "Repair and look again" (feedback round).
- Owner's notes on Remy: "standing at rest is better with today's rig, meshy's rig looks too
  bent or he's crouching"; walk: "meshy's rig has too much head movement and the ears aren't as
  floppy feeling as today's rig, body jiggle looks a bit more realistic than today's rig but
  today's rig has a good baseline movement"; lying down: "both today and meshy rigs look off
  ... front paws seem to widen when down and the hind legs are bent in an unnatural upright
  position, check the reference images for Remy sitting poses"; paws-up hello: "today's rig and
  meshy rig looks unbalanced and the back legs have an unnatural backward bend, it should look
  more like remy is balancing on his front legs trying to distribute his weight on only two
  hind legs"; yawn: "both today and meshy's yawn rigs don't look right at all, his snout just
  seems to elongate"; petted sitting and held sit (Meshy only): front paws "floating a little
  bit off the ground".
- Owner's notes on Loki (verbatim): "Overall Loki's today and meshy rig look too realistic, go
  with something closer to the cuter stylized look currently in ninchendog's production build
  as well as in remy daycare app game's production build. Today's rig walk animation looks
  better than the meshy rig, Paws up hello doesn't go high enough, consult remy's paws up hello
  pose".
- Source: G5 review artifact (Meshy re-rig review), round 1, saved 2026-12-15.
- Changes: round 2 repairs on the Meshy rigs: today's idle and walk carried onto them, new lie
  and paws-up poses from the owner's reference photos, paws planted on the floor, Loki's rump
  fur and flank fixed; round 2 renders come from the game engine in its own shading, not from
  Blender. The yawn is retired from both rigs until the face work (G8).

### 2026-12-15: Loki's mark redraw (G6b)
- Asked: which redraw of the chosen mark (an even snout, ears less round and flatter).
- Options: gentle, gently narrowed ears [recommended]; longer, narrower ears; longest ears
  with the head tilt kept.
- Chosen: none of the redraws. Loki's identity mark is the **original candidate krea-3,
  used as drawn**; the only change allowed is raising its subject alpha from 252 to 254 up
  to 255.
- Source: the owner's answer to the G6b artifact (`gates/g6b-mark/page`), relayed in the
  2026-12-15 build brief.
- Changes: `public/dogs/loki/mark.webp` made from
  `gates/g6-brand/candidates/loki-mark-krea-3.png` (alpha 252 to 254 raised to 255, resized
  to 512 px, lossless WebP), pinned by SHA-256 in `src/dogs/loki/mark.receipt.json` and
  `pack.mark`. The redraws are not used anywhere.
- Supersedes: the G6 mark card's "Notes on his mark" redraw request.

### 2026-12-15: Brand and first run (G6)
- Asked: Loki's identity mark; the app icon; the first run and sign-in.
- Options: mark: krea-4 clearest likeness [recommended], krea-1, higgsfield-1, krea-2,
  higgsfield-2, krea-3 softest drawing. Icon: both marks on mineral [recommended], both on
  paper, no dogs, a simple letter. First run: straight into the home [recommended], a short
  welcome first, sign in first.
- Chosen: mark krea-3 (then kept as drawn at G6b); **the app icon stays the plain letter**;
  **first run goes straight into the home**. Remy's identity mark is his approved mark from
  the earlier game (the 512 px colour web mark; its 1536 px identity master is the source).
- Source: the owner's answers to the G6 artifact (`gates/g6-brand/page`), relayed in the
  2026-12-15 build brief.
- Changes: `public/dogs/remy/mark.webp` (lossless WebP, every visible pixel identical to
  the approved mark) with `src/dogs/remy/mark.receipt.json`; `DogPack.mark` in both packs;
  marks shown on a mineral plate in each dog's card and in Settings (who's home, outfits),
  decorative (`alt=""`) because the name is always written beside them; marks kept for
  offline play. Icons and the first run were already built this way; nothing else changed.
  The sign-in card after the first care is not built yet.
- Supersedes: none.

### 2026-12-15: HUD and navigation (G3)
- Asked: how the dogs' wants show; getting around; care controls.
- Options: status: a chip for each dog [recommended], small meters, nothing on screen.
  Navigation: labelled tabs at the bottom [recommended], one Places button, places in the
  room. Care: four large labelled buttons [recommended], one Care button, drag from a shelf.
- Chosen (the owner's own picks, not the recommendations): **nothing on screen** (no chips,
  name pills or Pet buttons on the home; the dogs show what they would like through how they
  behave, with an occasional soft caption; tapping a dog opens a small card about that dog);
  **one Care button** that opens Food, Water, Toy and Call; **labelled bottom tabs only once
  other places exist** (none yet, so no tab bar now).
- Source: the owner's answers to the G3 artifact (`gates/g3-hud`), relayed in the
  2026-12-15 build brief.
- Changes: `hud.status` decided `none` and `hud.care` decided `drawer` in
  `src/config/gates.ts` (the `tray` option deleted). The chips and the four-button tray are
  gone; `src/ui/hud/Care.tsx` (the drawer), `DogCard.tsx` (opened by a tap on a dog through
  `GameActions.watchSceneTaps`, which reports a tap on the floor or a prop as null, so the card
  steps aside) and `DogKeys.tsx` (focus-only buttons for keyboard and switch users) replace
  them. The card opens near the top of the home with the outfit choice folded to one line,
  because at the bottom it covered both dogs under the closer cameras; a tap on the floor, Escape
  or its close button puts it away. Food and Toy show their choices in place of the drawer's four
  buttons, one row with Back, because a taller picker covered the floor where a hopeful dog sits.
  Opening Care or the food choice sends the sim's `care-open` intent.
  First-run hints teach stroking, tapping a dog and Care. No tab bar is built.
  `docs/DESIGN.md` section 9 rewritten; e2e selectors updated.
- Supersedes: none.

### 2026-12-15: Who they are (G1)
- Asked: a sheet per dog (foods, toy, nap spot, tricks, habits, moods, anything to leave
  out) and who's home today.
- Options: each sheet pre-filled from the brief and the documented habits; who's home: a
  quiet setting [recommended], ask when the game opens, always both.
- Chosen, in the owner's words as relayed:
  - **Remy:** "favourite food salmon, everyday kibble; favourite toy a plush macaron ball
    toy; favourite nap spot the couch, curled up in a ball; knows sit and paw; habits to
    include: loves attention and barks when he wants it; likes being chased with a toy in
    his mouth; growls when you touch his back paws; stands on his hind legs and leans on
    people when meeting them; likes sitting or lying on people's laps; leave out: shyness
    around people or other dogs, barking at strangers."
  - **Loki:** "favourite food chicken, everyday kibble; favourite toy his purple rubber
    chicken; nap spot the sunbeam by the window; knows sit; moods that are most him:
    curious, shy, cat-like, tricky; habits to include: barks at strangers; naps while
    touching a familiar person; runs away from Remy when Remy is excited and wants to play;
    begs for human food; wants to come along on trips; leave out: greeting strangers, and
    looking hurt, sad, angry or anything overtly negative."
  - **Who's home today:** a quiet setting (already built).
- Source: the owner's answers to the G1 artifact (`gates/g1-who-they-are`), relayed in the
  2026-12-15 build brief.
- Changes:
  - `MOOD_IDS` gains `shy` and `mischievous` (append only; "cat-like" and "tricky" read
    as mischievous, "curious" already existed). Shy is gentle and brief (ears eased back a
    little, tail level or higher with a small wag) and reachable only by a dog with boldness
    under 0.5, so never Remy. `docs/LOKI.md` sections 3 and 4.1 updated; how shy and
    mischievous show is marked there as proposed, awaiting the owner's confirmation.
  - **Every shy trigger, for the owner to approve or narrow** (revised after review): (1) a tap
    on a spot of floor not near one already tapped for that dog this session: a shy look of 1.5
    to 3 seconds from where it is, then it comes closer, curious, and sniffs; (2) the first toss
    this session of a toy the dog has not seen, never its own favourite and never the toys lying
    out from the start: a 2-second shy look. Nothing else: a call, a tap on the dog or a stroke
    always gets the same warm answer, however long it has been (an earlier draft made a call or
    tap shy after two minutes without the player; that was removed as a greeting that changes
    with time).
  - `TOY_IDS` gains `macaron` (a procedural plush macaron) and `SPOT_IDS` gains `sofa`
    (the earlier game's sofa against the left wall, seat at 0.35 m). Remy: favourite toy the
    macaron, nap spot the sofa, curled.
  - Habits are pack data (`DogPack.habits`), shown only when the dog's personality numbers
    fit. Remy: attention bark (one soft bark, then a hopeful sit; at most once a minute, the
    wait doubling while unanswered), keep-away with a toy, a paw grumble, the paws-up lean
    when greeting, and lap rest. Loki: begging when Care opens, play-flee from an excited
    invitation (trots off lightly, circles back, ends playful), and the touching nap.
    Barking at strangers and coming along on trips are stored for walks (January) and
    nothing reads them yet.
  - **The growl is softened.** `docs/LOKI.md` 8.5 lists growl as a red flag for both dogs,
    so the back-paw moment is one soft grumble on the existing synthetic `huff` cue, a paw
    tucked away, contentment at once, and the caption "<name> tucks those back paws away with
    a soft little grumble." (it describes what the dog does, never that the player did
    something wrong). A sound of his own would be an audio change and its own gate.
    Remy's attention bark uses the existing synthetic `bark` cue.
  - Tricks (Remy: sit and paw; Loki: sit) are recorded here for G9; tricks have no ids
    until January.
  - Left out as asked: Remy is never shy and never barks at strangers; Loki never greets
    strangers and never looks hurt, sad or angry (the existing allowlist already holds).
  - New habit captions (paws-up greet, lap rest, play-flee, touching nap) and the dog-card
    lines wait on the owner's read of the copy. Until then the four habit lines are held behind
    the G1 switch `captions.newHabits` (no line; "shown" in dev mode), and the shy and
    mischievous reading behind `dogs.newMoods` (held: something new reads as curious and teasing
    play as playful, and nothing makes a dog shy; "proposed" in dev mode). Proposed, a dog is shy
    at most twice a session, a spot it was pointed to stays known all session, a floor tap that
    only puts a dog's card away is not pointing, and a call, a tap on the dog or a stroke ends a
    shy look at once. The paw grumble is told at most once in five minutes, never to a dog lying
    down or napping; any other stroke on the back paws is a stroke along the back. Each habit moment is told once: the paws-up
    lean with the first greeting, lap rest as the dog settles against the player, the touching
    nap as it settles. The attention bark stops after three unanswered barks until the player
    next reaches out, so an open home never keeps calling.
- Supersedes: none.
