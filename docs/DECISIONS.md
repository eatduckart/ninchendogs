# Decisions

What is decided, what waits on a review gate, and the log where every new ruling is
recorded. A recorded ruling outranks a later prompt; to change one, the owner rules again
and a new log entry supersedes the old one (the old entry stays).

Decisions D1 to D31 were settled when the owner approved the plan on **2026-12-15**. Every
game-design and visual direction was deliberately left to a review gate (G1 to G19), run as
a fresh artifact; until a gate is decided its recommended option is built behind a switch in
`src/config/gates.ts` and nothing is locked (D7). Decisions D32 to D36 were settled on
**2026-12-20** for the Dec 24 push, and D37 to D40 on **2026-12-21** (both below); the rows they
replace keep their text.

## Settled on 2026-12-15

| # | Decision |
|---|---|
| D1 | Plan first; design and visual choices are review gates run as artifacts after approval |
| D2 | Audience: family and close friends; private link; short privacy note |
| D3 | Something playable by **Dec 25**; voice, walks, contests in January *(see D32: the release is now Dec 24)* |
| D4 | Claude opens PRs and merges them once CI is green and it has checked the preview *(see D34 for the Dec 24 push)* |
| D5, D6 | Dogs are modular **dog packs** added by the developer; roster of any size; no in-game dog creator |
| D7 | While a gate waits: keep building plumbing and the recommended option behind a switch; nothing locked; no paid generation on an unapproved direction |
| D8 | Dev mode: a hidden toggle in every build (7 taps on the version, or `?dev=1`), per device |
| D9 | Must-pass devices: Galaxy Z Fold6 (cover and unfolded) and a recent iPhone, browser and installed; desktop works, untuned |
| D10 | Own save per player; `householdId` in the data model from day one for a later shared mode |
| D11 | Dec 25: guest play and Google sign-in. Phone sign-in in January (needs Blaze and an SMS allow list) *(see D33: guest-only for the Dec 24 release)* |
| D12 | Real photos and video allowed as references only when hand-picked by the owner into `references/`. Claude may open and study them locally; they are never committed or copied elsewhere. Only dogs-only images, frames or crops are ever uploaded to a generation service, each logged; clips with people or voices stay local |
| D13 | No Analytics |
| D14 | Voice tricks respond to each player's **own words** (any language); tap controls always work |
| D15 | Players are adults and teens; the game stays child-safe (icons and short labels) *(see G21: icon-only controls drawn on the room)* |
| D16 | English only; all text in one strings file per language |
| D17 | **Loki's September rule carries over unchanged** (`docs/LOKI.md`) |
| D18 | Needs use a **comfort floor** for both dogs; absence costs nothing; care adds a boost |
| D19 | **Re-rig both dogs with Meshy's quadruped skeleton** and use its animation library |
| D20 | Loki's outfit keeps the seasonal default (Christmas sweater in December; a manual choice wins) |
| D21 | The re-rig is proven in parallel; the Dec 25 build runs on the current rigs until a Meshy rig is approved (cut-off about Dec 20) |
| D22 | Meshy rigs only; approved meshes, textures, painted eyes and sweaters untouched. Texture refinement is a separate January gate on copies |
| D23 | Missing motion: other library clips, then retarget the best existing clips, then author the rest in Blender on the shared skeleton. Never death or cower actions |
| D24 | No spending caps; existing balances only; every spend logged in a ledger; never buy credits |
| D25 | Dec 25 scope = **Care core** (home scene, both dogs, pet, feed and water, status chips, Loki's wardrobe, hints, settings, dev mode, guest save with Google sync, installable and offline). *Note: G3 (2026-12-15) replaced the status chips: nothing on screen, the dogs show what they would like, and a tap opens each dog's card (log below). Since 2026-12-17 a tap opens nothing and the wardrobe is a Settings section (log below).* *(See D32 for the Dec 24 date, D36 for the scope added to it and G27 for a second wardrobe.)* |
| D26 | The earlier project's Codex cross-review and non-Fable model rules do not apply; CI plus an independent review agent per PR *(see D34 for the Dec 24 push)* |
| D27 | Protect `main`: PRs only, green CI required (after the bootstrap commit) |
| D28 | Gates are small and grouped: one fresh artifact per topic, up to three related cards |
| D29 | Both dog models (no photos) may be uploaded to Meshy for rigging; every upload logged |
| D30 | Firestore in `us-central1` (permanent) |
| D31 | Dec 25 sound: the approved Home Again daypart tracks at quiet levels, soft touch and bowl effects, the existing synthetic dog cues used sparingly; nothing recorded from either dog |

## Settled on 2026-12-20

The owner settled these in the planning session of 2026-12-20 and approved the written plan
that carries them (log entries below). The rows they replace keep their text, with a note.

| # | Decision | Replaces |
|---|---|---|
| D32 | Release on **Dec 24** as a switch-gated train: `main` stays shippable, every new feature merges behind a switch, and a feature is on for Dec 24 only once the owner has accepted it on a phone. One freeze at **noon Eastern on Dec 24** for every kind of change; small fixes the owner asks for may land until 3 pm *(see D37: a second release follows by Jan 3)* | The Dec 25 date in D3 and D25 |
| D33 | Guest-only for the Dec 24 release: sign-in entry points switched off on the live and preview hosts; saves stay on the device with export and import; hosted sign-in stays on hold until the owner clears it | D11 for release day |
| D34 | The three-agent loop: Codex builds everything in three lanes; Claude is the primary reviewer and publishes the review pages; Gemini Neon gives a second opinion on risky pull requests; the builder merges by rule (`AGENTS.md`, `REVIEW.md`, `docs/REVIEW-LOOP.md`) *(see D38 for Claude's stability lane and D39 for the second reader, usage and merging)* | D4 and D26 for this push |
| D35 | The current 3D assets are locked byte-for-byte through the release; new shapes are built in code first, with low-poly Meshy placeholders only where a simple shape cannot do it; every new item has a stable id *(2027-01-02: the smaller dog's model changes once, with the owner's yes; log below)* | Nothing: D22 and D24 stand |
| D36 | Phase 2 is exactly the 15 backlog items, which pulls G14 and G15 forward; tricks, walks, contests, washing, keepsakes and phone sign-in stay January | The January timing of G14 and G15 |

## Settled on 2026-12-21

The owner settled these in the Claude session of 2026-12-21, evening, and approved the written
plan that carries them (log entries below).

| # | Decision | Replaces |
|---|---|---|
| D37 | **Two releases:** Dec 24 at noon Eastern, then a second one by **Jan 3**, frozen at noon that day and led by the wider room, the shop and the wallet. From the Dec 24 release on, the family site changes only by a release the owner approves; new work goes to a test address. No build that can write save shape 2 ships on Dec 24 | D32's single release and freeze; the direct path from `main` to the family site once the deploy change lands |
| D38 | **Claude has a stability lane** (tests, a robot player, CI and loop tooling, small corrections that start with a test); every feature stays with Codex. A correction of today's behaviour that starts with a test, only brings back approved behaviour, changes no bound, safeguard, locked asset, save shape or switch, and passes the pre-screen may go live without its own page; the owner gets a list the same day. *(One that changes nothing dog-facing needs none: see the entry)* | Codex building everything, and Claude only reviewing, in D34 |
| D39 | **Usage, the second reader and merging:** no usage stop and no paid use, one note near 95%, then the owner presses the reset; a second Claude model that does not see the first verdict gives the second opinion, and risky changes and any `claude/` change beyond the shared logs wait for it; any awake Codex lane may merge whatever meets the merge rule | The 85% floor, the Gemini second opinion, "absent or success" on risky paths, and each lane merging only its own (D34) |
| D40 | **When the owner is away:** after 3 hours without a reply, counted 8 am to 11 pm Eastern, Claude's suggested option goes ahead, only for work that is switched off and easy to undo. Never for how the dogs look or move, what the family sees, spending, or something the owner has on hold | Waiting without a limit on every `to=owner` question |

## Review gates

Each gate round is a fresh artifact: up to three cards, options side by side with the
recommended one pre-selected, trade-offs, what happens next, and Approve and Feedback.
Recommendations are in brackets.

### Before Dec 25

| Gate | Cards | Status | Switches |
|---|---|---|---|
| G1 Who they are | A one-page sheet per dog: traits to behaviours, favourite foods and toys, real tricks and habits, moods that were especially them, anything to correct or leave out [the brief plus the documented habits; Remy the picky eater, Loki the food lover, steady and determined]; a quiet "who's home today" choice (both, Remy, Loki) [in Settings, default both, no explanation shown] | **Decided 2026-12-15** (log below). Two follow-up proposals (shy/mischievous mood reading and four new habit captions) **stay held** until the owner confirms | `dogs.newMoods` (held), `captions.newHabits` (held) |
| G2 Home | Framing and camera [first recommended: a fixed portrait diorama, dogs filling the top 60%; the review page recommended Follow, which was chosen]; backdrop [a 3D room rebuilt on the cover-art composition: arched window, rug, beds, bowls, painted view]; who the player is on screen [an unseen hand] | **Decided 2026-12-17** (log below): Follow, keep this room, an unseen hand. **Follow-up decided 2026-12-19:** tuned Follow goes live, and for a toss the view eases out to the whole floor (`widen`). **2026-12-31 (logs below):** no zoomed-out view for a toss, for the drag or the Toy button (#172, `e0baf32`), and on screens wider than tall the follow view keeps a little more floor below the dogs (#176, `9683175`); the throw without the wider view was accepted on a phone the same evening (log below) | `home.camera` (decided), `home.tossView` (decided `widen`; `stay` kept as a dev-mode choice) *(2026-12-20: the deferred close-up is G20; the painted view and fixed daylight give way to G26 once accepted; "keep this room" stands for the interior, and its size is open again in G15; see the Dec 24 push below)* |
| G3 HUD and navigation | Status [picture "want" chips per dog, full meters one tap away]; navigation [labelled bottom tabs, home as the hub; unbuilt tabs hidden]; care controls [3 to 4 large labelled buttons] | **Decided 2026-12-15** (log below); **changed 2026-12-17**: tapping a dog opens nothing (the card is removed) and outfits move to a Wardrobe section in Settings. **Confirmed 2026-12-19** in [round B](../gates/dec25-20261219/g3-wardrobe/index.html). Wardrobe stays in Settings. *(2026-12-20: a tap or the start of a stroke on a dog opens the close-up and Wardrobe moves there as an icon (G20); the wordmark, Settings and Care become icon-only (G21); drag-to-throw joins the Toy button (G24); see the Dec 24 push below)* | `hud.status`, `hud.care` (both decided) |
| G4 Care loop | Petting, feeding and watering interactions; how wants show in each dog's character; what good care gives [a visible "attentive" boost]; the pantry before the shop exists [stocked] | Play **decided 2026-12-18**: toy tosses and fetch, resting faces to the room and a stroke that slides onto a dog (log below). **Everyday care decided 2026-12-19** in [round B](../gates/dec25-20261219/g4-care/index.html). Keep the touch, wake, asking and meal routines, a brighter look, all four foods and a glance with a caption for a full bowl. *(2026-12-20: petting moves into the close-up (G20); the bowl lowers with play (G23); rest turns reach the beds (G22); fetch gains invisible practice (G24); food gets its own looks and a pour (G25); see the Dec 24 push below. 2026-12-21: when a dog may face away is settled, log below. 2026-12-22: at its full bowl a dog held by a toy may finish its last turn nearer the toy, never over it, which takes the place of the step aside and the small step approved earlier that day; the facing limit counts while a dog stands at a bowl; the closer turn at a full bowl is approved (#142, merged 2026-12-24 once the hold had ended), and one brief drawn touch in it is accepted; a dog sets its first toy down before going after another, by the small fix (#145, merged 2026-12-24). 2026-12-23: a dog may turn a little before it sets a toy down, as a later correction; a held-up dog's heading and place are drawn steady, in the Dec 24 release (#149); the 1.2 s limit on two dogs pressing up against each other stays, and its test starts a new count once the held-up dog goes on to another kind of routine; on its way to a bowl a dog goes round toys lying about and may walk on past them when they hold it up, in the Dec 24 release (#150); how the dogs give way to each other is a January correction. 2026-12-24: one more review round for #150, which merged that day; the closer turn at a full bowl (#142), more trips to the water ending in a drink (#144) and one toy at a time (#145) merged that evening, once the hold had ended, for Jan 3. 2026-12-25: a dog leaving a bowl may step back past a toy behind it (#158, merged 2026-12-26), and a dog standing still may turn on the spot past a toy close beside it (#160, open); in both a paw or the body may briefly be over the toy; logs below)* | `care.boost`, `care.waterRefill` (both decided) |
| G5 Meshy re-rig | Per dog: side-by-side clips, current rig against the Meshy rig, close portrait framing; which library clips to keep; switch now, keep current or retry. His signature motions (paws-up greeting, sphinx rest, slow stroll) compared first | **Decided 2026-12-17**: both dogs approved in motion (Remy round 6, Loki round 7) and in the game; both packs integrated in PR 18 after PRs 14 and 17, with the in-game choices logged in PR 20 *(2026-12-20: "side by side without touching" gives way to the dogs going around each other (G22) once accepted; the approved packs stand)* | |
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

### Dec 24 push

Opened on 2026-12-20 (D32, D36; log entries below). Every switch starts provisional at
today's behaviour, with the new behaviour as its recommended option; `decided` changes only
after the owner's answer is logged here. Nothing about any look is decided yet. Looks that
show a dog go in order: key-pose stills, then a motion page, then the phone. Claude
pre-screens every capture against `docs/LOKI.md` section 8 and publishes batched pages
(with the 8:30 am and 5:30 pm Eastern runs, or sooner when the owner asks). A feature not accepted
by the freeze ships switched off and may follow on Jan 3 (D37).

| Gate | Cards (what the owner will be asked) | Status | Switches |
|---|---|---|---|
| G20 Close-up view | The view easing in on one dog after a tap or the start of a stroke, with only Back and Wardrobe icons and petting only there; the Wardrobe picker inside it; the stay: the dog settles while touched, returns to its own plans about 20 s after the hand lifts, and the camera goes with it until Back | Open; switch provisional at today's behaviour. One more try each for the camera and the stay (2026-12-21), and one more correction for the companion's turn (2026-12-22, logs below). Round 1 (key-pose stills) **answered with feedback 2026-12-22** (log below): the smaller dog's distance stands and the taller dog comes nearer in proportion; one more camera correction approved the same day, and a further camera-only one aiming at Jan 3 (2026-12-22, log below); round 2 open. **Wanted now, 2026-12-31** (log below): the owner asked for the closer view when a dog is tapped for petting, and the picture rules that held it back may give way. Built and merged switched off on 2027-01-01 (#186, #187, #188, #189). Its package passed the pre-screen that day, with three stills and five clips kept back (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8282481323). Round 2 (five stills, how near the view comes) went to the owner on the review page of 2027-01-01 am as one look card (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8282537694); the motion page and the phone step follow in that order. The close camera now slows gently to a stop as it arrives (#191, `12a7a84`), and its test also watches moving over to the other dog (#192, `8fd0679`); still switched off. Round 3 (nine clips filmed at `12a7a84`, in place of the earlier clips) passed the pre-screen on 2027-01-01 (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8284596214) and goes on a motion page once the stills are answered; the stills had no saved answer on the evening of 2027-01-01. **Decided 2027-01-02** (log below): the owner put the closer petting view into the January 3 release after being asked to try it on a phone; `home.closeUp` is `close-up` on `main` (#196, `adf168f`) and reaches the family with that release, which needs the owner's own yes to its commit. The stills page of 2027-01-01 am and the clips of round 3 need no answer of their own before the release (the building session's reading on the inbox); those clips were filmed before the cheek was closed (#194) and go on no page as they are. #197, open when this was logged, holds the review notes and a small repair to Refresh right after the close view, and waits for the owner (note `second-pr197-rule-2f2c8f8`) | `home.closeUp` (decided `close-up`; `room` and `close-up-expressions` stay listed) |
| G21 Scene controls | The icon-only wordmark, Settings and Care in three treatments side by side: plain ink, a thin paper outline [recommended], the outline plus an edge gradient. Drawer buttons keep their words | **Look approved 2026-12-21** (log below): the thin paper outline. Round 2 (the phone card) **answered with feedback 2026-12-22** (log below): a white fill in the icons and a dark inner fill in the wordmark. Round 3 **look approved 2026-12-22** (log below): paper-white icons and a dark fill, as built. **Accepted on a phone 2026-12-22** (log below): `hud.sceneControls` decided as `outline` (#141). A correction keeps the title and the icons dark in a browser that darkens pages (#183, `a45b52d`), approved by the owner on 2026-12-31 and seen right on the owner's phone the same evening (logs below) | `hud.sceneControls` (decided `outline`; `plates`, `plain` and `outline-scrim` stay until the January clean-up) |
| G22 Sharing the room | Before-and-after clips: toys on the floor no longer hold the dogs up; the dogs going around each other more closely, a brief brush allowed, heads apart; both dogs resting in either bed in turn, with the couch and sunbeam still favourites | Open; switches provisional at today's behaviour. Toys on the floor (`move.toys`) **on hold 2026-12-21** at the owner's word, to be picked up again after the Dec 24 release, aiming at Jan 3 (2026-12-22, log below); the part of it about a dog held up in a turn by toys is taken over by the turn past a close toy (#160), with no new work on #76 until that is on `main` and measured, when the rest of A1 is a new question to the owner (2026-12-25, log below); `move.sideBySide` stays on today's behaviour and waits for Jan 3; the beds are screened again under the facing rule (logs below) | `move.toys`, `move.sideBySide`, `rest.beds` |
| G23 Water bowl | The bowl lowering over about 5 minutes of play: short, frequent sips for the smaller dog and rare, long drinks for the larger; a little water kept in the bowl; a glance as the only cue | Open; switch provisional at today's behaviour | `care.waterBowl` (`steady` today, `lively` recommended) |
| G24 Throwing and fetch | Dragging a toy lying on the floor and letting go: a gravity arc to the nearest clear floor, no aim mark, the Toy button kept; a steadier landing; invisible practice that only rises, with both fetch endings kept | Open; `play.dragToss` is decided as `drag`, and only `play.tossFeel` and `play.fetchPractice` are provisional at today's behaviour. First of the new features for Dec 24; play with a toy by the window is fine; a dragged toy is picked up at once and thrown from the hand, with flick speed, while bounce, roll and softer furniture contact move to Jan 3 (2026-12-21, logs below). Round 1 (fetch and the toss) **answered with feedback 2026-12-22** (log below): usual play and the steadier arc picked, with a nearer view during fetch. Round 2 (picking up a toy by dragging) **look approved 2026-12-22** (log below). Round 3 (a little further with a flick) **look approved 2026-12-22** (log below). **Dragging accepted on a phone 2026-12-23** (log below): `play.dragToss` decided as `drag` (#148). The picks of round 1 and the nearer fetch view are open; the nearer view gets one fresh approach after the Dec 24 release, aiming at Jan 3 (2026-12-22, log below). A private try at starting the toys a little nearer the player, pictures first, follows the release (2026-12-23, log below). **No zoomed-out view for a toss, and no delay on a dragged throw, for Jan 3 (2026-12-31, log below)**: the correction merged as #172 (`e0baf32`) on 2026-12-31; the nearer view is set aside | `play.dragToss`, `play.tossFeel`, `play.fetchPractice` |
| G25 Food looks and pour | Four distinct food shapes in the bowl, then a one-second pour from a matching container | **Shapes and pour approved 2026-12-21** (logs below). **Shapes accepted on a phone 2026-12-22** (log below): `care.foodLook` decided as `pieces`. **Pour accepted on a phone 2026-12-22** (log below): `care.pour` decided as `pour` (#141) | `care.foodLook`, `care.pour` |
| G26 Outside the window, day and night | First a small step: the light follows the local clock, a lamplight patch at night, no stars or moon, a Settings choice to keep daytime. Then a 3D storybook garden in three looks on one page; one plain garden bird, held until approved; side lamps | **Stills approved 2026-12-21** (log below): follow local time from the start, pocket park. Rounds 3 and 4 **answered with feedback 2026-12-21** (log below): the evening lit by lamps alone, and the visiting bird as the pick. Rounds 5 and 6 **looks approved 2026-12-22** (log below): the gradual light, the evening and night lit by four lamps, and the bird. The lamp clips were held at the pre-screen that day, and the lamp look is **paused until after the Dec 24 release** at the owner's word (2026-12-22, log below); `local-clock-lamps` stays off every page and phone. **Light and garden accepted on a phone 2026-12-22** (log below): `home.daylight` decided as `local-clock` and `home.outside` as `pocket-park` (#141). Round 8 (the bird in the room by daylight, #143) **look approved 2026-12-23** (log below); `home.outsideLife` stays provisional at `still`, and how visits begin and end in play, the visit by lamplight and phone acceptance are open (inbox C53 to C55). The visitor **stays away through the Jan 3 release** at the owner's word (2026-12-23, log below): no further runs, films or phone card before then. The four-lamp look **stays paused through the Jan 3 release** at the owner's word (2026-12-24, log below): no lamp study, stills, films, page or phone card before then | `home.daylight`, `home.outside`, `home.outsideLife` |
| G27 A second wardrobe | An options page for the dog with no outfits yet: the kind of piece (a bow by one ear, a kerchief over the upper back, or a knit), four seasonal colourways, and whether to follow the seasons by default | Round 1 **answered with feedback 2026-12-21** (log below): the open-neck knit in the four fabrics, following the seasons, matched to the existing sweaters. Round 2 open; the wearable piece follows the release | |
| G28 Optional food prep | An always-optional "Prepare first" step on its own review page | **January** | |
| G14 Economy and shop (pulled forward) | A wallet that fills only from care the player starts and never shows on the home screen; a small shop sheet with five simple placeholder pieces; the currency name and the shop look on their own page | Open; switches provisional at today's behaviour. The wallet (#166), the shop's contract (#168) and the shop from the Care drawer (#169) are on `main`, switched off; one tap in dev mode tries the January set (#179). Round 1 (what the balance is called, and when the shop opens) went to the owner on the review page of 2026-12-31 pm as two look cards, with stills (log below). **Look approved 2026-12-31** (log below): the balance is called dollars, in words (#182), and the shop opens for January 3. **Accepted on a phone 2026-12-31** (log below), with the rest of the January set; the switches are decided on in #184, open when this was logged, after the first family release. **Decided 2027-01-01** (logs below): #184 (`71fe53d`) merged once the first family release was out, and its review notes are settled in #193 (`e2e0e01`); `economy.wallet` and `economy.shop` are `on` on `main` and at the test address, and reach the family with the January 3 release, which needs the owner's yes to its commit. Aims at Jan 3 (D37) | `economy.wallet`, `economy.shop` (both decided `on`) |
| G15 Interiors (pulled forward) | The room 30 cm wider on each side; arranging on a 30 cm grid with Turn, Put away and Bring out; at most 12 placed pieces until both phones are measured; the bowls, window, sunbeam and sofa stay fixed | Round 1 (two floor textiles) **answered with feedback 2026-12-21** (log below): keep the look, with a larger round mat. Round 2 **look approved 2026-12-22** (log below): 58 cm as the target for the round mat; the mat's place and phone acceptance open. `home.arrange` goes on no page or phone until the stand of 239 steps in the linen-box run reads within the limit of 210 and a clip of it has passed the pre-screen (inbox A116, point 3). The shared types for arranging are on `main` (#171, #174); arranging (#173), the rule that keeps a way past the bowls (#177) and the wider room (#178) are on `main`, switched off, and one tap in dev mode tries the set (#179). The condition of A116, point 3, was met on 2026-12-31: the stand of the named run reads 46 steps at most, and a clip of it passed the pre-screen (inbox: https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8265095051 and https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8265150441); the earlier stand was not corrected as such, play goes another way there now. Round 3 (the room's size, and placing pieces) went to the owner on the review page of 2026-12-31 pm as two look cards, with stills and two clip pairs (log below). **Look approved 2026-12-31** (log below): the wider room, and the room's own pieces move only once a piece has been bought. **Accepted on a phone 2026-12-31** (log below), with the rest of the January set; the switches are decided on in #184, open when this was logged, after the first family release. Review notes on the wider room (#180) and on the set (#181) are on `main`. Three fresh clips of the set (#181) went to the owner on the review page of 2027-01-01 am as one look card, with nothing new to decide. Switches provisional at today's behaviour until #184. **Decided 2027-01-01** (logs below): #184 (`71fe53d`) merged once the first family release was out, and its review notes are settled in #193 (`e2e0e01`); `home.room` is `wider` and `home.arrange` is `on` on `main` and at the test address, and reach the family with the January 3 release, which needs the owner's yes to its commit. Aims at Jan 3 (D37) | `home.room` (decided `wider`), `home.arrange` (decided `on`) |
| G29 Caption wording | Today's familiar lines, or more ways to describe eight familiar moments; opening Care keeps its usual line | Open, for Jan 3; the switch is provisional at today's wording. The words first, then a separate phone check. The reader is on `main` (#156). Round 5 (text only) went to the owner on the review page of 2026-12-26 am. **The words approved 2026-12-26** (log below): More varied wording. The phone card for `captions.variety` is on the review page of 2026-12-26 pm; phone acceptance open | `captions.variety` (`today` today, `varied` recommended) |
| G30 After a long stroke | Keep the usual response, or add a small wag after a long, slow stroke in the ordinary room | Open, for Jan 3; the switch is provisional at today's behaviour. Screened clips first, then a separate phone check. The switch is on `main` (#159), and so is the wag (#161, `7d3392f`). Motion round 2 passed the pre-screen and went to the owner on the review page of 2026-12-26 pm as a look card, with two standing pairs | `home.roomWag` (`today` today, `wag` recommended) |
| G8 round 3 Close-up expressions | A bright hello, the approved petting answer, the head following the hand, a small happy moment after a long slow stroke; eyes soften, mouths stay closed | Open; shown inside the close-up, behind `home.closeUp` | |

### Separate owner timing item (not a Dec 25 blocker)

- **Close-up view and daypart room lighting:** G2 (2026-12-17) deferred a close-up petting/face view and morning, midday and evening room light to a separate gate. Today, Home Again music already follows local device time (D31, `src/audio/daypart.ts`), while room light stays fixed warm daylight (`src/scenes/home/lighting.ts`). Confirm timing separately with the owner rather than pulling time from Dec 19–22 stabilization and real-device checks.
- **Timed on 2026-12-20:** the close-up is now G20 and day and night is G26, both in the Dec 24 push above.

### January

| Gate | Topic | Status |
|---|---|---|
| G7 | Washing | Open |
| G8 | Expressions (face controls, emotes, eyelids at close range) | Round 1 **decided 2026-12-17**: Loki's softer blink. Round 2 **decided 2026-12-18**: faces kept up where the eyes can be seen (logs below); the rest open. *2026-12-20: round 3, close-up expressions, is in the Dec 24 push above. 2027-01-01: a repaired copy of the smaller dog's model, closing one small opening in the coat on the cheek, may be prepared for the owner to approve from pictures (#194, open when this was logged; log below); the locked model stays as it is until then. 2027-01-02: the owner approved using it ("Yes, use it", log below); #194 (`a7038e2`) merged that day once both reviews and the pre-screen had passed, and its six stills went to the owner on the review page of 2027-01-02 am as one look card, with nothing new to decide* |
| G9 | Tricks and voice (trick list, teaching flow, hand signals with equal rewards; the own-word matcher chosen by a measured spike: MFCC plus DTW against a small speech-embedding model) | Open |
| G10 | Walks (route, presents, encounters, the old cast) | Open |
| G11 | Disc (a ground-level accuracy format for Loki) | Open |
| G12 | Agility | Open |
| G13 | Contests (three per local day, silent reset, honest placings with a warm ending, no demotion, original class names) | Open |
| G14 | Economy and shop (original currency names; basic supplies never run out) | Open. *Pulled forward 2026-12-20 (D36): see the Dec 24 push above* |
| G15 | Interiors | Open. *Pulled forward 2026-12-20 (D36): see the Dec 24 push above* |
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

### 2027-01-02: The closer petting view goes into the January 3 release (G20)
- Asked: "try the closer petting view on your phone and tell me whether it goes into the January 3 release."
- Options: none shown.
- Chosen: it goes in ("closer pettting view goes in jan 3 release, keep going through the night")
- Source: the owner's words in the building session of 2027-01-02, about 2 am Eastern; on the inbox at
  https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8301335923.
- Changes: `home.closeUp` is decided as `close-up` in `src/config/gates.ts` (#196, `adf168f`, merged 2027-01-02 after `verify` and both reviews): a tap on a dog comes closer for petting, for everyone, from the January 3 release, which still needs the owner's own yes to its exact commit. `room` and `close-up-expressions` stay listed, so dev mode can still show petting in the room. How far the answer reaches is the building session's reading on the inbox, not the owner's wording: it answers the phone step of G20, and with it the stills page of 2027-01-01 am and the nine clips of round 3 need no answer of their own before the release. Told to the owner with the question: only a tap comes closer and a stroke stays in the room; the livelier ears and the wag in the close view come with it; the other dog may pass in front for a moment, or stand behind with its toy. The owner did not say on which phone it was tried, and no phone result is recorded. The clips of round 3 were filmed before the cheek was closed (#194) and go on no page as they are. #197, open when this was logged, holds the review notes of #196 and a small repair to Refresh right after leaving the close view; its second review put to the owner whether that repair needs a yes of its own (note `second-pr197-rule-2f2c8f8`, https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8303571797). Gate row: G20.
- Supersedes: for G20, the order of stills, then motion, then the phone with a card for the switch: the phone answer came first, and those pages are not waited for. The two points that "2026-12-31: The throw and the January set are good on a phone, the first family release is to be put together, and the closer view for petting is wanted" left for the owner to confirm on the G20 pages (only a tap comes closer; the livelier ears and the small wag come with "Come closer") were told to the owner with this question; no separate confirmation is recorded.

### 2027-01-02: The model with the cheek closed may be used for everyone (D35, G8)
- Asked: "May the repaired model replace the smaller dog's current one for everyone?" Before it the owner saw three pictures of that model which an independent session had checked first (up close, the same face enlarged, the room), and was told that the speck shows in the family's game today and more easily in the closer view, that a few pixels in the dog's own shadow and the fine outline along that cheek change as well, and that each phone fetches the model once more, about 2.3 MB. The "before" pictures were described in words, not shown.
- Options: none shown.
- Chosen: "Yes, use it"
- Source: the owner's words in the building session, 2027-01-02, about 12:40 am Eastern, to a question put on 2027-01-01; on the inbox at
  https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8300015678.
- Changes: #194 (`a7038e2`), merged 2027-01-02 as a correction that is on at merge, with no switch. The smaller dog's model file is now the one with SHA-256 `3d963ee4d7deb49a3d29a144bd04bf8e84434387da7d50a3c3a931a48a91046b`, in place of the locked `b5bdd61990681ab0d59e2dd26c95cbdfb445a9de1d0aaf9f3a093dac00f59559`; `assets.lock.json`, the recipe and the generated manifest name it. Five small triangles close the opening in each of the two coats, and every earlier point, weight, shape, clip, bone and picture is the same (both reviews compared the two files). `verify`, both reviews and the pre-screen passed on head `fe6e271` (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8308146701). The six stills went to the owner on the review page of 2027-01-02 am as one look card, with nothing new to decide (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8308236807). What the answer does not cover, in the building session's wording on the inbox: any other change to a model, and the January 3 release, which needs the owner's own yes to its commit. It also settles the note `review-pr194-rule-d90a7c6`. Nobody has seen it on a phone yet. Gate row: G8.
- Supersedes: for this one file, the byte-for-byte lock of "2026-12-20: New 3D shapes and the asset lock (D35)"; the lock stands for every other asset and now holds the new file. It follows "2027-01-01: A repaired copy of the smaller dog's model may be prepared, to be approved from pictures (D35, G8)".

### 2027-01-01: A repaired copy of the smaller dog's model may be prepared, to be approved from pictures (D35, G8)
- Asked: "May I prepare a repaired copy of the smaller dog's model, closing just that tiny hole in the cheek, for you to approve from pictures?"
- Options: none shown.
- Chosen: "Yes, prepare it"
- Source: the owner's words in the building session of 2027-01-01, about 11:30 am Eastern; on the inbox at
  https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8285602670.
- Changes: none on `main`. The answer covers preparing the copy and before-and-after pictures, screened first; it does not cover merging it. The locked model (D35) changes only after the owner has approved the pictures, and the copy goes into the January 3 release only if that happens in time; the release does not wait for it. Background, from the inbox: the coat has one small closed ring of open edges on the cheek, in the oldest source as well, through which the dark sweater can show as a speck of about one pixel in the room and a few pixels close up (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8284596214, point 5). The copy is #194, open when this was logged. Both reviews of its first head asked for changes, and its merge waits for the owner's approval of the pictures, linked on a new head (the building session's note, not the owner's wording: https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8287964965). Gate row: G8.
- Supersedes: none. "2026-12-20: New 3D shapes and the asset lock (D35)" stands: this allows a copy to be prepared, and the locked file stays as it is until the pictures are approved.

### 2027-01-01: Refresh during a very first visit is put right, for everyone (S41)
- Asked: "May the Refresh fix in pull request 185 go in for everyone?" It followed S41 (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8271947587): during someone's very first visit, Refresh on the note about a fresh version did not load it, and only the next opening did.
- Options: yes, for January 3 (suggested); no, it stays as it is and the next opening brings the new version.
- Chosen: yes ("Yes, add the fix")
- Source: the owner's words in the building session of 2027-01-01, about 10:53 am Eastern; on the inbox at
  https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8284883635.
- Changes: #185 (`ca34793`), merged 2027-01-01 as a correction that is on at merge, with no switch: one tap and one reload, once the save is on the device. Nothing about the dogs, the look or the words changes. It is on the test address and reaches the family with the January 3 release, which still needs the owner's own yes to its commit. An earlier approval (S40) had been written by the session that asked; it was withdrawn before the owner was asked, after both reviews sent the point to the owner (notes `review-pr185-rule-e891e33` and `second-pr185-rule-e891e33`). The owner's yes is the approval of this correction. That a session does not approve a correction it asked for stays as the reviews read it; it is the reviewers' reading, not an owner ruling.
- Supersedes: none.

### 2027-01-01: a45b52d is the first family release (D37)
- Asked: the owner's yes to one commit for the first family release, `a45b52db388614d06d036f179066e0f7730b1401`, offered on the inbox on 2026-12-31 (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8271010507) and again in the building session that morning.
- Options: none shown beyond that commit.
- Chosen: "Release a45b52d"
- Source: the owner's words in the building session of 2027-01-01, about 10:46 am Eastern; on the inbox at
  https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8284714666.
- Changes: none in the code. Release run 53160980435 (https://github.com/eatduckart/ninchendogs/actions/runs/53160980435) put that commit on ninchendogs.com at about 11:09 am Eastern: the new throw, the camera correction, and the title and icons drawn as designed. The wallet, the shop, arranging, the wider room and the close view are off in it. The releasing session then read the label `a45b52d` and the channel `live` on the live address and opened the home with both dogs in a phone-sized browser; emulated only, no phone yet (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8285200075). The way back is the same run with `c0489fe`, safe for saves while the wallet has never been on. #184 (`71fe53d`) merged afterwards the same day and decides the January set on for the second release, which needs the owner's own yes to its commit. Gate rows: G14, G15.
- Supersedes: none. It carries out point 3 of "2026-12-31: The throw and the January set are good on a phone, the first family release is to be put together, and the closer view for petting is wanted"; the family site moves from `c0489fe` ("2026-12-24: c0489fe is the Dec 24 release, with nothing more to fix") to `a45b52d`.

### 2026-12-31: The title and the icons look right on the owner's phone (G21)
- Asked: whether the title and the icons look right on the phone, at the preview of #183 (head as first submitted).
- Options: none shown.
- Chosen: "Yes, they look right"
- Source: the owner's words in the building session of 2026-12-31, evening; on the inbox as id=title-ink-2026-12-31
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8270548092).
- Changes: none beyond #183 (`a45b52d`), which merged the same evening. Real device: the owner's phone and browser where the title and icons had been white. Gate row: G21.
- Supersedes: none.

### 2026-12-31: The throw and the January set are good on a phone, the first family release is to be put together, and the closer view for petting is wanted (D37, G2, G14, G15, G20, G21)
- Asked: nothing was asked; the owner said it in the building session after playing the test address.
- Options: none shown.
- Chosen: "I played it, only thing is the ninchendogs text and icons are all white and missing the black fill from previous builds, put the first family release together. Throw and january set is good, can we also build the further zoomed in mode when tapping a dog for pets? Ok with breaking existing guidelines"
- Source: the owner's words in the building session of 2026-12-31, about 8:20 pm Eastern; on the inbox as id=phone-2026-12-31
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8270085219).
- Changes: four things. (1) Phone acceptance of the throw without the wider view (#172) and of the January set: `economy.wallet`, `economy.shop`, `home.arrange` and `home.room` = `wider`. They are decided on in their own small pull request (#184, open when this was logged), for the release of January 3, after the first family release. (2) The title and the icons keep their dark fill, with `correction=approved`: #183 (`a45b52d`), merged 2026-12-31. (3) The first family release is to be put together with the four switches off; the owner still approves the exact commit before it runs. a45b52d was offered for that on the inbox (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8271010507) and had no answer when this was logged; nothing has been released. (4) The closer view when a dog is tapped for petting (G20, `home.closeUp`) is wanted now. It was built and merged switched off on 2027-01-01 (#186 `25e1459`, #187 `90c52fc`, #188 `5e74a57`, #189 `2bd0985`). How far "ok with breaking existing guidelines" reaches is Claude's reading on the inbox, told to the owner, not the owner's wording: the rules about the picture that held the close view back may give way (the zero-coverage bound for the other dog, a head or ears close to or past the screen edge, the facing limit in the close view), and what `docs/LOKI.md` says about the dogs themselves stays. #186 names each picture bound that gives way with its reading: the other dog covers half the head for 0.5 s or more in 25 of 480 measured visits, 0.9 s at most; the dog in view may face away for up to 4.5 s, 4.3 s at most measured; an ear may pass the edge briefly, none measured. Gate rows: G2, G14, G15, G20, G21.
- Supersedes: nothing outright. For the close view only, and only as far as that reading goes, it loosens the bounds kept by the 2026-12-22 entries for G20 below ("Every bound stays"). Two points of the build differ from earlier entries and are the builder's, to be confirmed by the owner on the G20 pages: only a tap comes closer, where "2026-12-20: The close-up view and the stay (G20)" has a tap or the start of a stroke; and the livelier ears and the small wag come with "Come closer", where they were planned as an option of their own.

### 2026-12-31: The wider home, and pieces that move after the first purchase (G15 round 3)
- Asked: how big the home is, and whether the room's own pieces may stay fixed until a piece has been bought; two look cards with stills and two clip pairs.
- Options: the room: Wider room (recommended), Today's room. Placing pieces: Yes, that is fine (recommended), Let them move from the start.
- Chosen: approved, with both recommended options: "Wider room" and "Yes, that is fine".
- Source: the owner's saved answer on the review page "ninchendogs review 2026-12-31 pm" (decisions/g15), 2026-12-31, 6:27 pm Eastern, confirmed in the building session with "feedback is in". On the inbox at
  https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8267996082.
- Changes: the look only: the home 30 cm wider on each side, and Room appearing in the Care drawer with the first bought piece. `home.room` and `home.arrange` stayed undecided until the phone check, which the owner gave the same evening (entry above). Gate row: G15.
- Supersedes: none.

### 2026-12-31: The shop's balance is called dollars, and the shop opens for January 3 (G14 round 1)
- Asked: what the balance is called, and when the shop opens; two look cards with two stills.
- Options: the name: Swatches (recommended), Thimbles, Tassels, Balance, and a field for a name of the owner's own. The opening: For January 3 (recommended), Later.
- Chosen: approved. The name is the owner's own, "dollars not swatches", which stands above the card's pre-selected Swatches. The opening: "For January 3".
- Source: the owner's saved answer on the review page "ninchendogs review 2026-12-31 pm" (decisions/g14), 2026-12-31, 6:26 pm Eastern, confirmed in the building session with "feedback is in". On the inbox at
  https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8267996082.
- Changes: the look only. The balance, the prices and the question say dollars in words, and one short line in the shop says that they come from caring for the dogs (#182, `c72e4d6`; the wording of the build is Claude's on the inbox, not the owner's). Nothing in the game asks for real money. `economy.wallet` and `economy.shop` stayed undecided until the phone check, which the owner gave the same evening (entry above). Gate row: G14.
- Supersedes: the plain word "Balance" in the shop as first shown.

### 2026-12-31: The review page for the January set is wanted tonight (G14, G15)
- Asked: nothing was asked; the owner said it in the building session.
- Options: none shown.
- Chosen: "keep going and get the review page ready tonight"
- Source: the owner's words in the building session of 2026-12-31, about 2:53 pm Eastern; on the inbox as id=page-tonight-2026-12-31
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8264008947).
- Changes: none in the game. It approves no look and no switch, and nothing goes to the family site by it. The page went out with the evening run of 2026-12-31 as "Review page 2026-12-31 pm" (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8267315911): G14 round 1 and G15 round 3, four look cards, built from the packages of #178 and #179 that had passed the pre-screen. Three clips of #179 were kept back by its screening; fresh ones are on #181, not yet screened when the page went out. Gate rows: G14, G15.
- Supersedes: none.

### 2026-12-31: The camera correction for wide screens goes into everyday play (G2)
- Asked: "may a small camera correction for wide screens go into everyday play, with no switch?" (inbox S39, which replaces S38: https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8260404633). The owner was shown what would change, only on a screen wider than tall, and the numbers on `main` and with the correction.
- Options: yes (suggested); no, with everyday play as it is and the wider room carrying the same rule for its own size only, behind `home.room`.
- Chosen: yes ("go with recommendations for camera")
- Source: the owner's words in the building session of 2026-12-31, about 12:54 pm Eastern; on the inbox as id=S39, with `correction=approved`
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8261522844).
- Changes: on screens wider than tall only, the follow view keeps 2% of the height more floor below the dogs (its safe line from 0.86 to 0.84 and its low line from 0.84 to 0.82; the 0.87 limit in the tests stays), and it goes by the pace a dog has now, so it starts back sooner when one trots to the front edge. A view held for a toss rests until a dog is at the edge, as before. Phones and the unfolded screen keep the same pictures. It merged as #176 (`9683175`) on 2026-12-31 after `verify`, both reviews and the pre-screen pass on d37ce8c (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8262421834). Still open with the owner, as separate questions (Claude's wording on the inbox): the Toy button and the wall option. Gate row: G2.
- Supersedes: none. It follows "2026-12-31: No zoomed-out view for a toss, and no delay when dragging to throw (G2, G24)" below, whose correction merged as #172 (`e0baf32`) the same day.

### 2026-12-31: No zoomed-out view for a toss, and no delay when dragging to throw (G2, G24)
- Asked: the owner raised it, in a side chat of the building session: "is the main session aware that I want to remove the zoom out behavior when dragging to throw an object, and that there should be no delay when dragging to throw the object?" The owner was then offered the wider view for the Toy button only.
- Options: no wider view for a drag, and keep it for the Toy button; no wider view at all.
- Chosen: no wider view at all ("I want to remove the zoomed out view completely"), in the Jan 3 release ("tell the main session I want it in the January 3 release").
- Source: the owner's words in a side chat of the building session, 2026-12-31; on the inbox as id=toss-view-2026-12-31
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8248216566).
- Changes: nothing on `main` yet. The correction is #172, on at merge and open when this was logged: `home.tossView` no longer widens, for the drag or the Toy button, and a dragged toy flies when it is let go. Its clips passed the pre-screen on 2026-12-31 (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8255859271). For the build (Claude's wording on the inbox, not the owner's): the camera keeps the ordinary follow view while a toy is chosen, dragged and thrown; every rule about where a toy may land or pass stays. Open with the owner: what a throw does when the floor in view has no clear spot; until answered, the toy lands at the nearest clear spot in view. Gate row: G24.
- Supersedes: "ease out for each toss" (`widen`) in "2026-12-19: The follow view, tuned, and tossing a toy in it (G2 follow-up)"; the tuned Follow of that day stands. The nearer view of "2026-12-22: One fresh approach to the nearer fetch view, after the Dec 24 release (G24)" is not needed for this and stays set aside (Claude's wording on the inbox).

### 2026-12-31: A stroked dog may stay standing over a toy until the hand lifts, and one more small fix for the turn past a toy (G4)
- Asked: "May I make that fix to 160, and may a dog you're stroking stay standing over a toy until your hand lifts?"
- Options: the two points together, as asked; the inbox record shows no list of options.
- Chosen: both ("Yes to both")
- Source: the owner's reply in a Claude session of 2026-12-31; on the inbox as id=second-pr160-rule-58dc4bd
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8247600154). It also answers the owner note `second-pr160-rule-58dc4bd`.
- Changes: under a hand, a dog may stay standing over a toy until the hand lifts, also with no other dog in the way; it then steps off, and it never sits or lies down there (Claude's wording on the inbox for the second half). #160 got one more head, b4441a1, for the point of the first review of 58dc4bd: a dog that stayed over a toy after the other dog had moved on. Both reviews and the pre-screen passed on that head on 2026-12-31 (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8255858638), and it merged as #160 (`1157c99`) the same day, to the test address.
- Supersedes: none. It adds to "2026-12-29: A dog may stand over a toy until the other dog is out of its way (G4)" below and to "2026-12-25: A dog may step back past a toy when leaving a bowl, and turn on the spot past a close toy (G4)".

### 2026-12-31: Claude builds and reviews the Jan 3 set, with no Codex (D37)
- Asked: nothing was asked; the owner said it at the start of a Claude session.
- Options: none shown.
- Chosen: "continue building ninchendogs for Jan 3rd but proceed with a temporary exception where you act as the builder/reviewer agent and no codex usage at all"
- Source: the owner's words in a Claude session of 2026-12-31, 2:18 am Eastern; on the inbox as id=continue-2026-12-31
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8247459241).
- Changes: none in the game. What it settles (Claude's wording on the inbox, not the owner's): lanes A, B and C stay paused, and no Codex chat is started; for this time Lane S builds the Jan 3 set on `claude/` branches; the merge rule is unchanged, and with no Codex lane awake the building session carries out merges that meet it; the two reviews stay separate sessions with different models and are never the session that built the change; every hold, bound and owner gate stands; new features merge switched off; the family site moves only with a release the owner approves.
- Supersedes: for Claude only, "2026-12-29: Every lane pauses until the owner says continue (D37)" below, which still holds for lanes A, B and C.

### 2026-12-29: Every lane pauses until the owner says continue (D37)
- Asked: nothing was asked; the owner said it in a Claude session.
- Options: none shown.
- Chosen: "finish any remaining lane's work and pause all scheduled claude checks and codex lanes until I say continue"
- Source: the owner's words in a Claude session of 2026-12-29, 11:20 pm Eastern; on the inbox as id=pause-2026-12-29
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8209765789).
- Changes: none in the game. Nothing new was started. The one piece in progress, #168, was finished and merged (`2859b09`); #166 had merged just before (`c6bb381`); #160 stayed held at 58dc4bd. No release run: the family site stayed on c0489fe. The review pages, pre-screens and routine reviews paused with the lanes.
- Supersedes: none. The owner's line of 2026-12-31 above ends it for Claude only.

### 2026-12-29: One more small fix for the wallet's pull request (G14)
- Asked: whether #166 "gets one more small fix or merges as it is, with the wallet still switched off".
- Options: one more small fix; merge as it is.
- Chosen: one more small fix ("166, gets one more small fix")
- Source: the owner's reply in a Claude session of 2026-12-29; on the inbox as id=review-pr166-rounds
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8207433181). It also answers the owner note `review-pr166-rounds`.
- Changes: one revision for the two small stroke-credit orders the note named, tests first, with no new scope. It merged as #166 (`c6bb381`) on 2026-12-29 after `verify` and both reviews. `economy.wallet` stays off.
- Supersedes: nothing. It lifts the stop after three review rounds for this pull request only.

### 2026-12-29: A dog may stand over a toy until the other dog is out of its way (G4)
- Asked: "**160:** may a dog stand over a toy, never sitting or lying on it, until the other dog moves out of its way? If so, I'll make one more try." Before that the owner was told that the wait has no limit, that it lasted 15.8 seconds in a staged scene, that waits over 5 seconds came up there in 10 of 600 runs against 5 today, and that in 20 hours of simulated play the longest after such a turn was 2.1 seconds, games aside.
- Options: as asked; the inbox record shows no list of options.
- Chosen: yes ("160, yes")
- Source: the owner's reply in a Claude session of 2026-12-29; on the inbox as id=review-pr160-rounds
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8207432896). It also answers the owner note `review-pr160-rounds`.
- Changes: nothing on `main` by itself. Standing over a toy while the other dog holds the way is allowed; sitting or lying over one because of the turn is not. For the build (Claude's wording on the inbox, not the owner's): only while the other dog is in the way; with no other dog there, the 2.5 s of the tests stands. #160 got one more try.
- Supersedes: none. It adds to "2026-12-25: A dog may step back past a toy when leaving a bowl, and turn on the spot past a close toy (G4)", build point 1.

### 2026-12-26: More ways to describe eight everyday moments, the words (G29 round 5)
- Asked: should eight familiar moments have more than one way of being described, with the 22 added phrases shown beside today's eight lines.
- Options: More varied wording (recommended); today's wording.
- Chosen: approved, "More varied wording". No written feedback.
- Source: the owner's saved answer on the review page "ninchendogs review 2026-12-26 am" (decisions/g29), 2026-12-26, 11:09 am Eastern. The page was words only and offered no switch. On the inbox:
  https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8097546905
- Changes: the 22 added phrases are approved as words, beside today's lines, which all stay. Opening Care keeps its one usual line, and the four habit lines on hold stay off. `captions.variety` stays undecided, provisional at `today`, until the phone check. Gate row: the words approved; phone acceptance open.
- Supersedes: none.

### 2026-12-25: A dog may step back past a toy when leaving a bowl, and turn on the spot past a close toy (G4)
- Asked: "May the dogs do both: step back past a toy when leaving a bowl, and turn on the spot past a close toy?" The two points as they were put to the owner just before that question: "**Leaving a bowl:** after being blocked for a second and a half, a dog may step back past a toy behind it. The longest freeze there drops from 33.5 seconds to 2.8."; "**Turning round:** a dog standing still may turn on the spot past a toy close beside it. Long stands with its back to you drop from 177 to 71 in 20 hours of simulated play. I haven't built this one yet." And for both: "In both, a paw or the dog's body may briefly pass over the toy. The clips are still screened before anything merges, and the family site doesn't change until you release."
- Options: the two points together, as asked; the inbox record shows no list of options.
- Chosen: both ("Yes to both")
- Source: the owner's reply in a Claude session of 2026-12-25, 11:10 pm Eastern; on the inbox as id=S35
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8084227167). It also answers the owner note `second-pr158-rule-d642aba`.
- Changes: two test-first corrections of today's game, on at merge, each with its own pull request, both reviews and a pre-screen pass. Point 1 merged as #158 (`cd3fc2c`) on 2026-12-26: a dog still inside a bowl's circle with a toy behind it is counted as held up, so it comes away from the bowl. Point 2 is #160, open. For the build (Claude's wording on the inbox, not the owner's): point 2 is for a turn on the spot only; every walk keeps to its rules of today, and a dog does not sit, lie down or come to rest over a toy because of it. It takes over the part of A1 (`move.toys`, #76) about dogs held up in a turn by toys; whether the rest of A1 is still wanted is a new question to the owner once this is on `main` and measured, and until then there is no new work on #76. The earlier limit for the turn onto the food (never over the toy) stays for that turn until the owner is asked about it by name. No switch, bound, asset or save shape changes.
- Supersedes: none. It adds to "2026-12-23: A dog may walk on past toys to reach a bowl, in the Dec 24 release (G4)", which covers a dog on its way to a bowl, and it takes over part of A1, which "2026-12-22: Toys on the floor is picked up again after the Dec 24 release (G22, A1)" had picked up again.

### 2026-12-24: The four lamps stay paused through Jan 3 (G26)
- Asked: "Should the four-lamp evening look pause through Jan 3, or should the builder try one fresh stills study?" It followed the builder's question C67: after two tries, shade across the eyes and a mark on a foreleg still showed in the near standing view by lamplight.
- Options: pause through Jan 3 (suggested); one fresh stills study with wider light from the same four wall lamps in other places.
- Chosen: pause through Jan 3 ("Pause for now")
- Source: the owner's reply in a Claude session of 2026-12-24, evening; on the inbox as id=C67
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8052582286). It also answers the owner note `q-C-C67`.
- Changes: no lamp study, stills, films, page or phone card before the Jan 3 release is out; how to go on afterwards is a new question to the owner. `home.daylight` stays decided as `local-clock`. Gate row: the lamp look paused through Jan 3.
- Supersedes: none. It follows "2026-12-22: The four lamps pause until after the Dec 24 release, and the visitor is filmed again by daylight (G26)". The look approved in "2026-12-22: The light in motion, the evening by lamplight and the bird (G26 rounds 5 and 6)" stands as a look.

### 2026-12-24: c0489fe is the Dec 24 release, with nothing more to fix (D37)
- Asked: the owner was told that #154, the deploy change, waits for their confirmation that the live build c0489fe is the Dec 24 release with nothing more to fix. The question had gone to the owner from the inbox as C66 (`to=owner`).
- Options: confirm c0489fe as the release; bring the release watch back (the two ways C66 named).
- Chosen: c0489fe is the release ("c0489fe is the release, nothing more to fix")
- Source: the owner's reply in a Claude session of 2026-12-24, 8:12 pm Eastern; on the inbox as id=C66
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8051825301). It stands in place of the release line asked for in C64-A.
- Changes: none in the game. The Dec 24 release is the build labelled `c0489fe`. It opened the merge of the deploy change, #154 (`91db2be`), that evening: from then on `main` publishes to the fixed test address, and the family site moves only by a release run the owner approves. The hold on other merges ended with the first green deploy run after it, that of #155 (`245491e`); #142, #144 and #145 merged afterwards, to the test address.
- Supersedes: none.

### 2026-12-24: A fourth review round for the toys by the bowls (G4)
- Asked: "May I upload the corrected toy fix for a fourth review round, and start the clip check again once the first review passes?" Three review rounds were used on #150, the correction for toys lying by the bowls, with two small points still open.
- Options: one more round; the pull request stays set aside until the owner decides (the default of the owner note).
- Chosen: one more round ("Yes, upload it")
- Source: the owner's reply in a Claude session of 2026-12-24, shortly after midnight Eastern; on the inbox as id=S33
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8021314341). It also answers the owner note `review-pr150-rounds`.
- Changes: none in the game by itself. #150 got one more round, on head 5350287, and the conditions of the answer of 2026-12-23 below stood: Dec 24 only if everything is done on that one head and merged before noon Eastern, otherwise Jan 3. Both reviews and the pre-screen passed on that head, and it merged as #150 (`942091d`) on 2026-12-24.
- Supersedes: nothing. It lifts the stop after three review rounds for this pull request only.

### 2026-12-23: A dog may walk on past toys to reach a bowl, in the Dec 24 release (G4)
- Asked: "May dogs walk on past toys to reach their bowl, may I make that one change to the 1.2-second test, and should the fix go into Thursday's release if it passes everything?" The question rested on these lines of the same message: "a dog that toys hold up for a second and a half on its way to a bowl may walk on past them, and sometimes its paws or body will be over one."; "it says two dogs may not stay pressed together for more than 1.2 seconds. One simulated moment now lasts 1.3. [...] it happens in about 1 in 200 sessions in both versions, and the live game's longest was 2.8 seconds against 1.5 with the fix. I'd let that test count two back-to-back waits separately, then fix how the dogs give way in January."; "If you'd rather keep the 1.2-second test exactly as it is, the toy fix waits for January."
- Options: yes to the walk past toys, the one test change and the Dec 24 release; the test stays exactly as it is and the correction waits for January.
- Chosen: yes to all three ("Yes to all three")
- Source: the owner's reply in a Claude session of 2026-12-23, 10:25 pm Eastern; on the inbox as id=S32
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8019030841). The message did not mention the earlier answer on S31.
- Changes: one test-first correction of today's game, on at merge, for food and water: on its way to a bowl a dog goes round toys lying about, and when they still hold it up for 1.5 s it walks on past them in one walk, at times with its paws or body over one. `heads.test.ts` keeps its limit of 1.2 s; the count starts again only when the dog that is held up goes on to another kind of routine, and nothing else in the test changes. It aimed at Dec 24 if one head had `verify`, both reviews, the pre-screen and the deploy and was merged before noon Eastern that day, otherwise Jan 3; it merged as #150 (`942091d`) on 2026-12-24. How the dogs give way to each other is its own correction, in January. No switch, asset or save shape changes, and A1 (`move.toys`, #76) is untouched.
- Supersedes: "2026-12-23: The 1.2 s limit on two dogs pressing up against each other stays, with its test (G4)", for how the test counts and for #150 waiting; the limit of 1.2 s itself stays.

### 2026-12-23: The 1.2 s limit on two dogs pressing up against each other stays, with its test (G4)
- Asked: "Should the 1.2 s limit stay as it is (my suggestion), or may the test count more loosely?" The question was about a test that keeps two dogs from pressing up against each other for more than 1.2 s, and one case of 1.30 s on the next head of #150, the correction for toys lying by the bowls.
- Options: the limit and the test stay as they are (suggested); the test counts more loosely.
- Chosen: the suggested option ("Stay as is")
- Source: the owner's reply in a Claude session of 2026-12-23; on the inbox as id=S31
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8010215114). It also answers the owner note `q-S-S31`.
- Changes: none in the game. `heads.test.ts` keeps its limit and its way of counting, and #150 waits until its head holds to both. This does not settle the release or the changed walk for #150 (inbox A195-S): those still need the owner's own answer.
- Supersedes: nothing.

### 2026-12-23: The steadier heading joins the Dec 24 release (G4)
- Asked: "May I push the shimmer fix to GitHub and open its pull request now, so that Codex can merge it for Thursday's release if it passes both reviews and the clip check by noon Thursday?"
- Options: Dec 24; Jan 3 (as first approved).
- Chosen: Dec 24 ("yes, put the shimmer fix in Thursday's release")
- Source: the owner's reply in the Lane S session of 2026-12-23; on the inbox as id=S29
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8000401051).
- Changes: the drawing-only correction approved on the inbox as S29 aims at Dec 24 in place of Jan 3: a heading that goes to and fro at each step is drawn steady, on at merge. On the way to the merge the drawn place was steadied too; that part is not in the owner's answer above: Claude approved it on the inbox as A192-S and carried it on in A193-S. Both reviews and the pre-screen stayed as conditions, and the simulation, switches, bounds, assets and recordings do not change. It merged as #149 (`2e5e53b`) on 2026-12-23. #142, #144 and #145 keep aiming at Jan 3.
- Supersedes: for this correction only, the Jan 3 aim of its first approval (inbox S29).

### 2026-12-23: The garden visitor stays away through Jan 3 (G26)
- Asked: "for January, should the garden visitor stay away through Jan 3 (suggested), or should the builder explore much rarer visits?"
- Options: stay away through Jan 3 (recommended); explore much rarer visits.
- Chosen: stay away through Jan 3 ("Stay away")
- Source: the owner's reply in a Claude session of 2026-12-23, morning; on the inbox as id=C56
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7995649443). It also answers the owner note `q-C-C56`.
- Changes: `home.outsideLife` stays undecided, provisional at `still`, through the Jan 3 release and out of the Dec 24 set. No further runs, game edits, films or phone card for the visitor before then; the look approved in round 8 is kept for later, and how to go on after Jan 3 is a new question to the owner. Gate row: the visitor paused through Jan 3.
- Supersedes: none. It follows "2026-12-23: The visiting bird in the room, by daylight (G26 round 8)".

### 2026-12-23: Dragging a toy to throw it, accepted (G24)
- Asked: after trying it on a phone, should dragging a toy to throw it be on for everyone, beside the Toy button?
- Options: Use the button or drag a toy (recommended); Use the Toy button.
- Chosen: approved, "Use the button or drag a toy". No written feedback.
- Source: the owner's saved answer on the review page "ninchendogs review 2026-12-23 am" (decisions/g24), 2026-12-23, 8:55 am Eastern. The card said that approving is the owner's acceptance on a phone. On the inbox at
  https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7995262055.
- Changes: `play.dragToss` is decided as `drag`: a toy lying on the floor can be picked up by dragging and thrown by letting go, with a little more distance for a quick flick, beside the Toy button. Gate row: drag-to-throw decided; the picks of round 1 and the nearer fetch view open.
- Supersedes: throwing by the Toy button only.

### 2026-12-23: The visiting bird in the room, by daylight (G26 round 8)
- Asked: should the little brown bird visit the sill in this room, shown as one whole visit at 1 pm with both dogs in the room.
- Options: A visiting bird (recommended); Keep the sill still.
- Chosen: approved, "A visiting bird". No written feedback.
- Source: the owner's saved answer on the review page "ninchendogs review 2026-12-23 am" (decisions/g26), 2026-12-23, 8:54 am Eastern. The page said that in play today a visit can also end at once with the bird in view, and that nothing is switched on by this approval. On the inbox at
  https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7995262455.
- Changes: the bird's look in the room by daylight is approved. `home.outsideLife` stays undecided, provisional at `still`, until the phone check. Gate row: the bird's look in the room by daylight approved; how visits begin and end in play, the visit by lamplight and phone acceptance open.
- Supersedes: none. It follows "2026-12-22: The light in motion, the evening by lamplight and the bird (G26 rounds 5 and 6)".

### 2026-12-23: A try at starting the toys nearer the player (G24)
- Asked: "May the builders try starting the toys a little nearer the player and show you pictures first: yes, or keep it as today?" The question said that on a computer screen about 1 in 4 tosses of the long squeaky toy finds no clear spot today, and that the change alters the opening picture of the room.
- Options: try it, pictures first (recommended); keep it as today.
- Chosen: the recommended option ("Yes")
- Source: the owner's reply in a Claude session of 2026-12-23; on the inbox as id=S23
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7980594672). It also answers the owner note `q-S-S23`.
- Changes: none in the game yet. A private try after the Dec 24 release, with before-and-after stills, held back and screened, for a review page. The new place itself is not approved: nothing changes in the game until the owner has seen the pictures and said yes.
- Supersedes: nothing.

### 2026-12-23: A little turn before a toy is set down (G4)
- Asked: "May a dog turn a little before setting a toy down: yes, or keep it as today?" The question said that in about 2 of every 100 simulated set-downs a head or an ear dips into the edge of the basket, a bowl or a bed for up to a second, that the turn took those from 99 to 27, and that slightly more set-downs would face away (857 to about 950).
- Options: turn a little first (recommended); keep it as today.
- Chosen: the recommended option ("Dog can turn a little")
- Source: the owner's reply in a Claude session of 2026-12-23; on the inbox as id=S19
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7980353575). It also answers the owner note `q-S-S19`.
- Changes: one test-first correction of today's game, on at merge, in its own pull request after the Dec 24 hold and after #142, #144, #145 and the correction of S20, with its reviews and its pre-screen. No bound, safeguard, asset, save shape or switch changes.
- Supersedes: nothing; it carries out the January work on set-downs named in "2026-12-22: The small fix for a stuck toy (G4)".

### 2026-12-22: The small fix for a stuck toy (G4)
- Asked: "Should I go back to the small stuck-toy fix, accepting that a dog's head may now and then dip over the basket or a bed until January?" The question named what the pre-screen had held the earlier head of #145 for: "an ear passing through the basket rim for about a second".
- Options: the small fix (recommended); one more try at a version that always finds room; drop the fix for now.
- Chosen: the recommended option ("Use the small fix")
- Source: the owner's reply in the Lane S session of 2026-12-22; on the inbox as id=S13
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7978247923).
- Changes: #145 goes back to its small version: a dog that carries a toy and goes after another sets the first one down first, as it sets a toy down at any other time. A correction of today's game, on at merge, after its reviews and pre-screen and after the Dec 24 hold. Room for the head in every set-down is January work (inbox S11).
- Supersedes: for #145 only, the pre-screen's hold for the basket's rim and the inbox answers A137-S, A141-S and A143-S.

### 2026-12-22: Work for Jan 3 may begin locally before the Dec 24 release (D37)
- Asked: "Want me to post on the inbox that all three lanes may start January work tonight, on this PC only, with nothing merged before Thursday's release?" The question named the shop, the wallet and the bigger room.
- Options: yes; otherwise January work waits for the release.
- Chosen: "Yes, post it"
- Source: the owner's reply in a Claude session of 2026-12-22; on the inbox as id=january-local-start
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7976593044).
- Changes: work for the Jan 3 release may begin in local branches and worktrees on this PC: no push, no pull request and no merge of it before the Dec 24 release is out and the hold in the merge rule has ended. Dec 24 work comes first. Nothing else is approved by it: no look, movement, switch, bound, spending or paid generation, and save shape 2 stays out of every build that ships on Dec 24. The holds on #76 (A13), the nearer fetch view (B57), the lamps (C49) and the visitor (C55) stay.
- Supersedes: none. For local work only, it reads "after any Dec 24 work" in earlier inbox answers as "once that lane has no Dec 24 work left".

### 2026-12-22: A brief drawn touch in the turn to its food (G4)
- Asked: "Is it OK for the bowl turn to go ahead with that one brief moment?" The question described it so: today, in 1 of 240 simulated play sessions, the larger dog's hind foot rests about half a centimetre into the end of the rope while it is held up at its bowl; with the turn, the foot goes in about 1 cm for a fifth of a second, then comes off about 2.5 seconds sooner.
- Options: take the turn as it is (recommended); hold it until the dogs' feet and the toys are measured as drawn.
- Chosen: the recommended option ("Yes, go ahead")
- Source: the owner's reply in the Lane S session of 2026-12-22; on the inbox as id=S12
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7976350424).
- Changes: none in code; #142 goes on through its reviews and its pre-screen. "Never over a toy" stays the rule, measured as now: a turn that starts a drawn touch, or takes one deeper than this, is a new question. Measuring the hind feet and the toys as they are drawn stays a later question of its own.
- Supersedes: nothing; it reads "2026-12-22: A dog may finish its last turn to its food near a toy (G4)" for this one case.

### 2026-12-22: The four lamps pause until after the Dec 24 release, and the visitor is filmed again by daylight (G26)
- Asked: "Should the lamps pause until after Thursday, with the bird refilmed in daylight?" It followed the builder's question C49: after two tries the faces in the near view by lamplight still did not read as clearly as in the approved stills.
- Options: in C49, keep the earlier approvals and the daytime default, leave the lamp option and the visitor off pages and phones, and pause (suggested); or a fresh direction from the owner after the Dec 24 hold, with fresh key poses and both screens first. Claude's answer added that the visitor could be shown sooner by daylight in a fresh package.
- Chosen: "Pause and refilm"
- Source: the owner's reply in a Claude session of 2026-12-22; on the inbox as id=C49
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7971977439). It also answers the owner note `q-C-C49`.
- Changes: no further lighting try, stills or films of the lamps before the release; how to go on afterwards is a new question to the owner. `local-clock-lamps` stays off every page and phone. The garden visitor gets a fresh package filmed by daylight, with both dogs in the room and its own pre-screen (#143). `home.outsideLife` stays on `still` and out of the Dec 24 set.
- Supersedes: none. The lamp look approved in "2026-12-22: The light in motion, the evening by lamplight and the bird (G26 rounds 5 and 6)" stands as a look; its motion page waits.

### 2026-12-22: Serving with a pour, accepted (G25)
- Asked: after trying it on a phone, should serving show the pour for everyone?
- Options: Pour into the bowl (recommended); Serve at once.
- Chosen: approved, "Pour into the bowl". No written feedback.
- Source: the owner's saved answer on the review page "ninchendogs review 2026-12-22 pm" (decisions/g25), 2026-12-22, 6:21 pm Eastern. The card said that approving is the owner's acceptance on a phone, and that the phone is where the pour is first seen in the room with both dogs. On the inbox at
  https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7971646812.
- Changes: `care.pour` is decided as `pour` (#141). Gate row: shapes and pour decided.
- Supersedes: serving at once.

### 2026-12-22: Light that follows local time and the pocket park, accepted (G26)
- Asked: after trying them on a phone, should the room's light follow the local clock for everyone, and should the pocket park be the view behind the window for everyone?
- Options: light: Follow local time (recommended), Daytime. Garden: Pocket park (recommended), Painted garden.
- Chosen: approved, "Follow local time", "Pocket park". No written feedback.
- Source: the owner's saved answer on the review page "ninchendogs review 2026-12-22 pm" (decisions/g26), 2026-12-22, 6:21 pm Eastern. The cards said that approving is the owner's acceptance on a phone, and that evening and night keep the earlier evening light until the lamp look is settled. On the inbox at
  https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7971646463.
- Changes: `home.daylight` is decided as `local-clock` and `home.outside` as `pocket-park` (#141). `home.outsideLife` stays provisional at `still`. Gate row: light and garden decided; the lamp look paused until after the Dec 24 release; the bird in the room and its phone step open.
- Supersedes: the fixed daytime light and the painted garden view.

### 2026-12-22: Outlined room controls, accepted (G21)
- Asked: after trying it on a phone, should the outlined icons become the room controls for everyone?
- Options: Outlined icons (recommended); Solid plates.
- Chosen: approved, "Outlined icons". No written feedback.
- Source: the owner's saved answer on the review page "ninchendogs review 2026-12-22 pm" (decisions/g21), 2026-12-22, 6:21 pm Eastern. The card said that approving is the owner's acceptance on a phone. On the inbox at
  https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7971646084.
- Changes: `hud.sceneControls` is decided as `outline` (#141): icon-only controls with a thin paper outline, paper-white icons and a dark-filled wordmark. Gate row: decided.
- Supersedes: the solid plates and labels as shipped.

### 2026-12-22: A little further with a flick (G24 round 3)
- Asked: should a quick flick at the end of a drag carry the aim a little further than a slow drag that ends at the same spot, shown as two pairs of short clips of the same visit and toy.
- Options: Add a little distance for a flick (recommended); Pickup only.
- Chosen: approved, "Add a little distance for a flick". No written feedback.
- Source: the owner's saved answer on the review page "ninchendogs review 2026-12-22 pm" (decisions/g24), 2026-12-22, 6:20 pm Eastern. On the inbox at
  https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7971645715.
- Changes: the flick is approved as a look, beside the pickup approved that morning. `play.dragToss` stays undecided, provisional at `button`, until the phone check. Gate row: the drag's looks (pickup and flick) approved; its phone acceptance, the nearer fetch view and the picks of round 1 open.
- Supersedes: none. It follows "2026-12-22: Picking up a toy to throw it (G24 round 2)".

### 2026-12-22: The facing limit counts while a dog stands at a bowl (G4)
- Asked: "Should the 3.5-second limit count while a dog stands waiting at a bowl, so that I remove my exception from PR 123 and send it back for review?"
- Options: yes, it counts; keep the exception that #123 had added.
- Chosen: "Yes, it counts"
- Source: the owner's reply in a Claude session of 2026-12-22; on the inbox as id=second-pr123-rule-a2147ac
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7956589804).
- Changes: the facing rule holds at a bowl too. A dog that stands on its visit to a bowl, in its turn or held up, counts; walking, eating and drinking stay free, as ruled on 2026-12-21. Part 4 of #123 came out again before it merged.
- Supersedes: none. It adds to "2026-12-21: Which way a dog faces (G4)".

### 2026-12-22: Toys on the floor is picked up again after the Dec 24 release (G22, A1)
- Asked: "Reopen 'Toys on the floor' after Thursday?", with the suggestion "Yes. Dogs ringed in by toys caused both robot-player stops, one lasting over 3 minutes."
- Options: yes, after the release (suggested); otherwise the hold stays.
- Chosen: the suggested option ("yes to close-up camera, fetch view, bowl turn, toys on the floor", said of B38, B57, the bowl turn and A13 together)
- Source: the owner's reply in a Claude session of 2026-12-22; on the inbox as id=A13
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7955333872).
- Changes: the hold on item A1 (`move.toys`, #76) ends once the Dec 24 release is out, and the item aims at Jan 3. Nothing changes on #76 before the release. `move.toys` stays on `walk-round`; the poses, then the motion, are screened afresh before the owner sees them. Gate row: G22.
- Supersedes: "2026-12-21: Toys on the floor is on hold (G22, A1)", from the release on.

### 2026-12-22: A dog may finish its last turn to its food near a toy (G4)
- Asked: "May a dog finish its last turn to its food within 3 cm of a toy, but never over it?", with the suggestion "Yes. The longest wait at a full bowl was 8 seconds with this, against 12 in today's game."
- Options: yes (suggested); otherwise the usual gap stays in that turn too.
- Chosen: the suggested option ("yes to close-up camera, fetch view, bowl turn, toys on the floor", said of B38, B57, the bowl turn and A13 together)
- Source: the owner's reply in a Claude session of 2026-12-22; on the inbox as id=bowl-turn
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7955333447).
- Changes: one test-first correction of today's game, on at merge after its pre-screen. A dog at its own bowl, held only in its last turn by a lying toy, may make that turn nearer than the usual 3 cm, and never over the toy. Every other turn and walk keeps the full gap.
- Supersedes: "2026-12-22: One small step at the bowl when a toy holds the turn (G4)" and "2026-12-22: One dog steps aside when both wait by a full bowl (G4)". Those rested on a reading that was not right (the cause was a toy, not the other dog); neither was built.

### 2026-12-22: One fresh approach to the nearer fetch view, after the Dec 24 release (G24)
- Asked: "Start fresh on the nearer fetch view after Thursday?", with the suggestion "Yes, also for Jan 3."
- Options: yes, after the release and aiming at Jan 3 (suggested); otherwise the nearer view stays held.
- Chosen: the suggested option ("yes to close-up camera, fetch view, bowl turn, toys on the floor", said of B38, B57, the bowl turn and A13 together)
- Source: the owner's reply in a Claude session of 2026-12-22; on the inbox as id=B57
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7955333071). It also answers the owner note `q-B-B57`.
- Changes: one fresh approach to the nearer fetch view and the camera correction it depends on, starting after the Dec 24 release and aiming at Jan 3, with every limit kept. `home.tossView` stays on `widen` until the owner has approved the view in clips and on a phone. Gate row: G24.
- Supersedes: none. It follows the feedback in "2026-12-22: Fetch, the toss and a nearer view (G24 round 1)".

### 2026-12-22: One more close-up camera correction, aiming at Jan 3 (G20)
- Asked: "Give the close-up camera one more correction?", with the suggestion "Yes, aiming for Jan 3."
- Options: yes, aiming at Jan 3 (suggested); otherwise the camera stays held.
- Chosen: the suggested option ("yes to close-up camera, fetch view, bowl turn, toys on the floor", said of B38, B57, the bowl turn and A13 together)
- Source: the owner's reply in a Claude session of 2026-12-22; on the inbox as id=B38
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7955332638).
- Changes: item B2, one test-first, camera-only correction, for a companion that covers the resting dog's head and for a head that passes the screen edge. It takes in the G20 round 1 feedback and aims at Jan 3, not Dec 24. Every bound stays. `home.closeUp` stays on `room`. Gate row: G20.
- Supersedes: for these cases only, the limit set in "2026-12-22: One more correction for the close-up camera (G20)".

### 2026-12-22: Paper-white icons and a dark wordmark (G21 round 3)
- Asked: which white fills the icons, and how dark the wordmark's inner fill should be, shown as stills by day and in the evening.
- Options: icons: Paper white (recommended), Plain white. Wordmark: Dark fill (recommended), Stronger fill.
- Chosen: approved, "Paper white", "Dark fill". No written feedback.
- Source: the owner's saved answer on the review page "ninchendogs review 2026-12-22 am" (decisions/g21), 2026-12-22, 9:45 am Eastern. On the inbox at
  https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7955616587.
- Changes: the outlined controls have paper-white icons and a dark-filled wordmark, as built. `hud.sceneControls` stays undecided, provisional at `plates`, until the phone check. Gate row: look approved; phone acceptance open.
- Supersedes: none. It answers the open round in "2026-12-22: Scene controls, filled icons and a dark wordmark (G21 round 2)".

### 2026-12-22: Picking up a toy to throw it (G24 round 2)
- Asked: does the toy going into the hand as the drag starts, then flying once, feel like picking it up to throw, shown as two short clips of the same visit and toy.
- Options: Use the button or drag a toy (recommended); Use the Toy button.
- Chosen: approved, "Use the button or drag a toy". No written feedback.
- Source: the owner's saved answer on the review page "ninchendogs review 2026-12-22 am" (decisions/g24), 2026-12-22, 9:42 am Eastern. On the inbox at
  https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7955616079.
- Changes: drag-to-throw is approved as a look, beside the Toy button. `play.dragToss` stays undecided, provisional at `button`, until the phone check. Gate row: the drag's look approved; its phone acceptance, the nearer fetch view and the picks of round 1 open.
- Supersedes: none. It answers the open look for dragging in "2026-12-20: Throwing and fetch (G24)".

### 2026-12-22: A larger round mat (G15 round 2)
- Asked: does a woven mat 58 cm across suit both dogs, shown with each standing on a sample of that size.
- Options: Keep 58 cm as the target (recommended); Try another fit.
- Chosen: approved, "Keep 58 cm as the target". No written feedback.
- Source: the owner's saved answer on the review page "ninchendogs review 2026-12-22 am" (decisions/g15), 2026-12-22, 9:42 am Eastern. On the inbox at
  https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7955615634.
- Changes: 58 cm is the size to aim for in a later room plan, which makes a clear space for the mat before it is offered. `home.arrange` stays undecided, provisional at `off`, until the phone check. Gate row: textiles' look and mat size approved; the mat's place and phone acceptance open.
- Supersedes: the smaller round mat of "2026-12-21: Two floor textiles (G15 round 1)".

### 2026-12-22: The light in motion, the evening by lamplight and the bird (G26 rounds 5 and 6)
- Asked: does the light change gently enough through the day, shown as four short clips; does the evening and night room feel right lit only by four wall lamps, shown as key-pose stills; and is the visiting bird kept, with no new media.
- Options: light: Follow local time (recommended), Daytime. Lamps: Use the four lamps (recommended), Keep daytime for now. Visitor: A visiting bird (recommended), Keep the sill still.
- Chosen: approved, "Follow local time", "Use the four lamps", "A visiting bird". No written feedback.
- Source: the owner's saved answer on the review page "ninchendogs review 2026-12-22 am" (decisions/g26), 2026-12-22, 9:41 am Eastern. On the inbox at
  https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7955614962.
- Changes: the gradual light, the lamp-only evening and night, and the bird are approved as looks. The switches stay undecided until the phone check: `home.daylight` provisional at `daytime`, `home.outside` at `painted`, `home.outsideLife` at `still`. Next: short clips of the lamp look, and the bird in the room with both dogs. Gate row: looks approved; lamp clips, the bird in the room and phone acceptance open.
- Supersedes: the brighter evening and night light of "2026-12-21: Light through the day and the garden look (G26 rounds 1 and 2)". It answers the open lamps round in "2026-12-21: A garden visitor and lamps for the evening (G26 rounds 3 and 4)".

### 2026-12-22: One more review round for the turn to the player past a toy (G4)
- Asked: "May I push the last corrections to the toy change (PR 123) and send it for one more review?"
- Options: push them for one more review; otherwise #123 stays held.
- Chosen: "Push for review"
- Source: the owner's reply in a Claude session of 2026-12-22; on the inbox as id=review-pr123-rounds
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7954951173).
- Changes: the hold on #123 was lifted for one more round from both reviewers; a further `changes` verdict would have gone back to the owner. #123 merged later that day (`STATE.md`).
- Supersedes: none.

### 2026-12-22: One small step at the bowl when a toy holds the turn (G4)
- Asked: may a dog held by a toy at its full bowl take one small step so it can turn and eat, in place of the step aside approved earlier the same day?
- Options: one small step, with the step aside built only if two dogs still wait on each other (recommended); keep the step aside.
- Chosen: the recommended option ("Yes dog may take a small step")
- Source: the owner's reply in a Claude session of 2026-12-22; on the inbox as id=S10
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7940455409).
- Changes: a correction of today's game, on at merge, after its pre-screen.
- Supersedes: "2026-12-22: One dog steps aside when both wait by a full bowl (G4)" as the first remedy; that one is now built only if still needed.

### 2026-12-22: Four foods, four shapes, accepted (G25)
- Asked: after trying it on a phone, should each food show its own shape in the bowl for everyone?
- Options: Individual pieces (recommended); A small heap.
- Chosen: approved, "Individual pieces".
- Source: the owner's saved answer on the review page "ninchendogs review 2026-12-22 1am" (decisions/g25), 2026-12-22, 1:22 am Eastern. The card said that approving is the owner's acceptance on a phone. On the inbox at
  https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7939685389.
- Changes: `care.foodLook` is decided as `pieces`. Gate row: shapes decided; the pour's phone step open.
- Supersedes: the small heap for every food.

### 2026-12-22: Fetch, the toss and a nearer view (G24 round 1)
- Asked: should fetch grow with play, and which timing reads better for a tossed toy, shown as short clips of the whole floor.
- Options: practice: Learn through play (recommended), Usual play. Landing: Steadier arc (recommended), Usual timing.
- Chosen: feedback. "Usual play", "Steadier arc", and "Let's reduce the zoom out during fetch, the current zoom out is too far which makes it hard to read the dogs and makes the objects even harder to read especially on phone".
- Source: the owner's saved answer on the review page "ninchendogs review 2026-12-22 1am" (decisions/g24), 2026-12-22, 1:22 am Eastern. On the inbox at
  https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7939685059.
- Changes: a nearer view during fetch, on a fresh page. `play.fetchPractice` and `play.tossFeel` stay provisional at today's behaviour; `home.tossView` stays `widen` meanwhile. Gate row: round 1 answered with feedback; round 2 open.
- Supersedes: the distance of the `widen` view decided 2026-12-19 (G2), once the owner accepts the nearer one on a phone.

### 2026-12-22: Scene controls, filled icons and a dark wordmark (G21 round 2)
- Asked: after trying it on a phone, should the outlined icons become the room controls for everyone?
- Options: Outlined icons (recommended); Solid plates.
- Chosen: feedback. "Outlined icons", and "In addition to outlines give the icons a white fill and for the nintendogs logo give it a dark inner fill to contrast with the white outline".
- Source: the owner's saved answer on the review page "ninchendogs review 2026-12-22 1am" (decisions/g21), 2026-12-22, 1:20 am Eastern. On the inbox at
  https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7939684502.
- Changes: the outline stays, with a white fill in the icons and a dark inner fill in the wordmark, on a fresh page. `hud.sceneControls` stays provisional at `plates`. Gate row: round 2 answered with feedback; round 3 open.
- Supersedes: the unfilled icons and wordmark of "2026-12-21: Scene controls, the look (G21 round 1)".

### 2026-12-22: How near the close-up comes (G20 round 1)
- Asked: does the close-up distance feel right, shown as four key-pose stills at phone size.
- Options: Come closer (recommended); Stay in the room.
- Chosen: feedback. "Come closer", and "Loki is a good close up distance but Remy doesnt have an equivalent closeness, make it more proportional to loki's distance".
- Source: the owner's saved answer on the review page "ninchendogs review 2026-12-22 1am" (decisions/g20), 2026-12-22, 1:17 am Eastern. On the inbox at
  https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7939684082.
- Changes: the smaller dog's distance stands; the taller dog's view comes nearer in proportion, on a fresh page. `home.closeUp` stays provisional at `room`. Gate row: round 1 answered with feedback; round 2 open.
- Supersedes: for the taller dog only, the 55 to 65% height share of item B2, once the owner confirms the new figure.

### 2026-12-22: One more correction for the close-up camera (G20)
- Asked: may the close-up camera have one more correction, covering the raised view past the other dog (B29) and the low sniff, close pairs and tall greeting (B30)?
- Options: approve it (recommended); keep it held.
- Chosen: "Approve it".
- Source: the owner's reply in a Claude session of 2026-12-22; on the inbox as id=B29 and id=B30
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7939682982).
- Changes: item B2, `home.closeUp`, which stays undecided until the phone check.
- Supersedes: B21's limit of one camera correction, for these cases only.

### 2026-12-22: One dog steps aside when both wait by a full bowl (G4)
- Asked: when both dogs wait on each other by a full bowl, may one calmly step aside so that the other eats first?
- Options: one steps aside, then has its turn (recommended); keep today's wait.
- Chosen: the recommended option ("go with suggested for two earlier questions", said of A92 and S9-2 together)
- Source: the owner's reply in a Claude session of 2026-12-22; on the inbox as id=S9-2
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7938505307).
- Changes: a correction of today's game, on at merge, after its pre-screen.
- Supersedes: for two dogs waiting on each other only, the rule in the code that a dog on its way to a meal never makes room.

### 2026-12-22: One more correction for the companion's turn in the close-up (G20)
- Asked: may the close-up have one more test-first correction, for the companion dog standing turned away about 4 seconds while the other is petted?
- Options: one more correction for the stands no toy holds, with the toy-held ones settled by the stability lane's toy work (recommended); keep it held.
- Chosen: the recommended option ("go with suggested for two earlier questions", said of A92 and S9-2 together)
- Source: the owner's reply in a Claude session of 2026-12-22; on the inbox as id=A92
  (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7938504982).
- Changes: item A5, `home.closeUp`, which stays undecided until the phone check.
- Supersedes: none.

### 2026-12-21: The close-up's motion clips may be made early (G20)
- Asked: whether the close-up's motion clips may be prepared while the owner reviews its stills.
- Options: allow it for the close-up until Thursday (recommended); keep the usual order.
- Chosen: allow it ("Pass it on", to "Should I pass on the early motion work for the close-up?")
- Source: the owner's reply in a Claude session of 2026-12-21, late evening; on the inbox as
  id=thursday-early-motion.
- Changes: motion clips may be built and filmed before the stills are answered, and are made again
  if the stills change. The order of the owner's approvals, every check and the switch stay as they
  are.
- Supersedes: "stills before motion" for the making of the clips only, and only for this item.

### 2026-12-21: The close-up and drag-to-throw make Dec 24, and what gives way (G20, G24)
- Asked: how the close-up petting view, and then drag-to-throw as well, can make the Thursday
  release; whether to put the close-up first with one more correction each for its stay (A83) and
  its camera (B21); whether to approve the cuts, with Lane C taking the instant pickup.
- Options: approve both corrections and put the close-up first, with an exception to the Dec 22 noon
  cut-off; approve the cuts.
- Chosen: "we need this in the thursday release", then "Approve, close-up first"; "drag-to-throw
  needs to make Thursday too, what can we drop to make this happen", then "Approve the cuts".
- Source: the owner's replies in a Claude session of 2026-12-21, late evening; on the inbox as
  id=A83, id=B21 and id=thursday-cuts for each lane.
- Changes: Lane A finishes the close-up stay only, Lane B the close-up camera, stills and controls,
  Lane C the instant pickup. Flick speed joins only if the pickup is in review by the evening of Dec
  22. Bounce and roll, softer furniture contact, toys resting on a bed or the couch, the close-up
  expressions, the wag, the shop sheet, bed choice, the wider room, the new save format and varied
  captions move to Jan 3. What is not ready stays off.
- Supersedes: the Dec 22 noon cut-off, for the close-up only; and the timing in the entries below on
  flick speed, on bounce, roll and furniture contact, and on toys resting on a bed or the couch (G24).

### 2026-12-21: A dragged toy goes into the hand as the drag starts (G24)
- Asked: when a toy is dragged, should it always disappear into the player's hand as the drag starts
  and be thrown from there, even when it could hop straight from where it lies?
- Options: on every drag (recommended); leave the toy in place until a safe throw starts, keeping a
  clear direct hop.
- Chosen: on every drag ("Yes to all three", said of B21, B23 and A83 together)
- Source: the owner's reply in a Claude session of 2026-12-21, evening.
- Changes: item B5, `play.dragToss`; settles the first open point of G24-drag-1. The switch stays
  undecided until the phone check.
- Supersedes: for a dragged toss only, the rule that a toy never vanishes from a spot in view.

### 2026-12-21: Toys may rest on a bed or the couch (G24)
- Asked: when a throw meets a dog bed or the couch, should toys always roll off onto the floor?
- Options: always roll off (recommended); let them rest there.
- Chosen: let them rest there ("Let them rest there")
- Source: the owner's reply in a Claude session of 2026-12-21, evening.
- Changes: step 4 of the throwing work (G24-drag-3): a toy may come to rest on a bed or the couch
  where a dog can fetch it.
- Supersedes: none.

### 2026-12-21: Bounce, roll and softer furniture contact join the throwing work now (G24)
- Asked: the owner raised it, after trying drag-to-throw on a phone.
- Chosen: "add bounce and roll now too, and make the collision more realistic with other furntiure
  and objects, for example the dog beds and couch completely block the throw paths of the toys"
- Source: the owner's message in a Claude session of 2026-12-21, evening.
- Changes: after the instant pick-up and flick speed, a landing toy bounces and rolls, and furniture
  is met softly and no longer rules a throw out. How it looks is not decided: clips, then the phone.
- Supersedes: in "2026-12-20: Throwing and fetch (G24)", the part that set the ball's bounce and
  roll aside until after the release.

### 2026-12-21: Flick speed joins drag-to-throw now (G24)
- Asked: should flick speed wait until after Dec 24, as planned?
- Options: wait until after Dec 24 (recommended); add it now.
- Chosen: add it now ("Add it now")
- Source: the owner's reply in a Claude session of 2026-12-21, evening, after trying the drag on a
  phone.
- Changes: item B5, `play.dragToss`: the speed of the flick shapes the throw, after the instant
  pick-up of G24-drag-1.
- Supersedes: in "2026-12-20: Throwing and fetch (G24)", only the part that set flick-speed throws
  aside until after the release.

### 2026-12-21: A dragged toy is picked up at once (G24)
- Asked: the owner raised it, after trying drag-to-throw on a phone and seeing the toy sometimes
  roll toward the camera first.
- Chosen: "I think the toy moving towards me is the unrealistic part, it just needs to instantly
  disappear from view as if grabbed by the user and immediately thrown to match the
  flicking/dragging motion"
- Source: the owner's message in a Claude session of 2026-12-21, evening; on the inbox as
  id=G24-drag-1.
- Changes: item B5, `play.dragToss`: a dragged toss leaves out the visible roll toward the player;
  the throw starts from the hand at once. The Toy button keeps today's behaviour. This is feedback,
  not an acceptance: the switch stays on `button`.
- Supersedes: for a dragged toss only, the rule that a toy never vanishes from a spot in view.

### 2026-12-21: One more try for two dogs resting on a wide screen (G22)
- Asked: on a wide screen a dog resting in one bed can cover the other's face; may the beds work
  (item A3) have one more try?
- Options: one further test-first try for the wide view, all other views kept (recommended); leave
  it held.
- Chosen: one more try ("give lane A another try")
- Source: the owner's answer in a Claude session of 2026-12-21, evening; on the inbox as id=A78.
- Changes: one more try for Jan 3. `rest.beds` stays on today's value and every bound stays.
- Supersedes: none.

### 2026-12-21: One try at a toy that does not move (G22)
- Asked: a dog lowers its nose to push a toy out of its way, and sometimes the toy does not move;
  today it can try again every few seconds. Is it okay for a dog to leave a toy alone after one try,
  as part of the hello?
- Options: yes, one try (recommended); keep today's repeated tries.
- Chosen: one try ("Yes, one try")
- Source: the owner's reply in the Claude session of 2026-12-21, evening.
- Changes: `Mind.nosed` in the simulation, on at merge in #111. A new call or another activity
  allows one more try.
- Supersedes: none.

### 2026-12-21: The opening hello goes live before the long stand is corrected (G4)
- Asked: the pre-screen held two of the eleven clips of #111, because a called dog can stay beside a
  toy for about 20 seconds; today's game does this about as often. Should the opening hello go live
  first, with the long stand beside a toy following in its own fix?
- Options: yes, the hello first (recommended); hold the hello until both are ready.
- Chosen: the hello first ("Hello goes first")
- Source: the owner's reply in the Claude session of 2026-12-21, evening.
- Changes: #111 may merge once its reviews and its pre-screen pass, with the long stand left to the
  change for blocked turns.
- Supersedes: none.

### 2026-12-21: Two floor textiles (G15 round 1)
- Asked: do the corrected runner and the woven round mat look settled, shown with both dogs standing
  on them.
- Options: Keep this look for testing (recommended); Another round.
- Chosen: feedback. "Keep this look for testing", and "floor textiles lok good but the round one is
  too small, make it bigger to fit Remy's size".
- Source: the owner's saved answer on the review page "ninchendogs review 2026-12-21 pm"
  (decisions/g15), 2026-12-21, 6:27 pm Eastern.
- Changes: the textiles keep their look; the round mat grows to fit the larger dog, and a fresh page
  shows it. `home.arrange` stays `off`. Gate row: round 1 answered with feedback; round 2 open.
- Supersedes: none.

### 2026-12-21: A garden visitor and lamps for the evening (G26 rounds 3 and 4)
- Asked: a quiet visitor on the outer sill by day and at night, with no dog in frame; and the
  evening and night room with and without two wall lamps, as key-pose stills.
- Options: visitor: A visiting bird (recommended), Keep it still. Lamps: With the two wall lamps
  (recommended), Without the lamps.
- Chosen: feedback. "A visiting bird", "With the two wall lamps", and "The room is too well lit for
  only two lamps, adjust the lighting effects so that the lamps are the sole light sources, add more
  lamps to the side walls if it is too dimly lit".
- Source: the owner's saved answer on the review page "ninchendogs review 2026-12-21 pm"
  (decisions/g26), 2026-12-21, 6:26 pm Eastern.
- Changes: the direction is lamp-only light in the evening and night bands, with more lamps on the
  side walls if needed; a fresh page shows it as key-pose stills. The bird is the owner's visitor
  pick, to be confirmed on that page. `home.daylight` stays provisional at `daytime` and
  `home.outsideLife` at `still`. Gate row: rounds 3 and 4 answered with feedback; a fresh lamps
  round open.
- Supersedes: none.

### 2026-12-21: Serving with a pour (G25 round 2)
- Asked: should serving show the food container tipping and the pieces pouring into the bowl over
  about a second, shown as close studies of the four containers with no dog in frame.
- Options: Pour into the bowl (recommended); Serve instantly.
- Chosen: approved, "Pour into the bowl".
- Source: the owner's saved answer on the review page "ninchendogs review 2026-12-21 pm"
  (decisions/g25), 2026-12-21, 6:25 pm Eastern.
- Changes: the serving look is the one-second pour from the four containers (PR 73). `care.pour`
  stays provisional at `instant`; `decided` becomes `pour` only once the owner accepts it on a phone
  (D32). Gate row: shapes and pour approved; phone acceptance open for both.
- Supersedes: none. It answers the open pour look in "2026-12-20: Food looks and the pour (G25)".

### 2026-12-21: Review pages carry switch cards for the phone step (D34)
- Asked: the evening review page kept every card look-only, so nothing recorded that a look had been
  accepted on a phone. Should the next page carry switch cards for looks the owner has tried on a
  phone?
- Options: yes, add them (recommended); the owner tells Claude directly.
- Chosen: yes ("Yes, add them")
- Source: the owner's reply in the Claude session of 2026-12-21, to the evening gate-batch summary.
- Changes: from the next batch, a look that is approved and on `main` gets a card keyed by its
  switch, with the option ids of `src/config/gates.ts`, asking the owner to try it in dev mode under
  Gates first. An approval of such a card is the phone acceptance: it is posted as `Answer <gate id>
  <switch key>=<value>` and Lane A sets `decided` from it. First: `hud.sceneControls` (G21) and
  `care.foodLook` (G25). Cards that only show a look stay as they are and flip nothing.
- Supersedes: none. It adds to D32 and to "2026-12-21: The loop after its first-night audit (D34)".

### 2026-12-21: Two releases, and what leads each (D37)
- Asked: how to use the extra room until Jan 3; whether the family's site should change only when
  the owner releases; which new feature comes first for Dec 24, after the corrections to everyday
  behaviour; what leads the Jan 3 release; which small additions to everyday play to build.
- Options: keep Dec 24 and add a Jan 3 release (recommended), push more into Dec 24, or move the
  family release later; a release step from the Dec 24 release on (recommended), starting now, or
  keep updating live; fetch and drag-to-throw first (recommended), the close-up, or evening light
  and garden; the shop, wallet and bigger room, teaching a trick (recommended), or a first walk; any
  of three additions, or none.
- Chosen: "Keep Dec 24, add a Jan 3 release (Recommended)"; "Yes, from Thursday's release
  (Recommended)"; "Fetch and drag-to-throw (Recommended)"; "Shop, wallet, bigger room"; "Both dogs
  eat from one serving", "Long pets pay off" and "More varied captions"; then, asked whether a small
  wag as the hand lifts was still wanted: "Yes, add the wag (Recommended)".
- Source: the owner's selections in the Claude session of 2026-12-21, evening, and the plan approved
  there; posted to each lane:
  https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7930968239 (lane A), 7930968605
  (lane B) and 7930969022 (lane C).
- Changes: freezes at noon Eastern on Dec 24 and Jan 3; anything not in review by noon on Dec 22
  aims at Jan 3, drag-to-throw by noon on Dec 23; planned after 3 pm on Dec 24, `main` deploys to
  a fixed test address and the family site moves by a release run. Until that change is on `main`
  and has reached the test address, nothing else merges from noon on Dec 24 but the owner's small
  fixes; planned about Dec 29, a small release that reads save shape 2 and still writes shape 1.
  The three additions each get a switch for Jan 3: one serving still means one dog at a time
  (2026-12-19), "Long pets pay off" became a small wag as the hand lifts, and clips of both go to
  the owner first. `AGENTS.md`, `docs/BUILDER-BRIEF.md` and `docs/REVIEW-LOOP.md` say the same. No
  switch changes.
- Supersedes: adds to "2026-12-20: Release on Dec 24 as a switch-gated train (D32)", whose single
  freeze and direct path to the family site it replaces.

### 2026-12-21: Claude's stability lane and corrections that start with a test (D38)
- Asked: whether Claude should also build; whether small corrections to the game the family has
  today may go live once they pass every check (turning to the player while petted, trips to the
  water ending in a drink, both dogs coming to the opening hello).
- Options: a stability lane (recommended), stability plus features, or reviewer only; these and ones
  like them (recommended), only these three, or not before Dec 24.
- Chosen: "Yes, a stability lane (Recommended)"; "Yes, these and ones like them (Recommended)". Asked
  later that evening whether small fixes that change nothing in how a dog looks, moves or sounds, what
  is written about a dog, or how the camera shows one can skip the clip screening: "Yes, they can skip".
- Source: the owner's selections in the Claude session of 2026-12-21, evening, and the plan approved
  there, which also holds the new sentence for `docs/LOKI.md` section 11 word for word. On the inbox:
  id=plan-1221 (the plan's words) and id=S6 (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7936793553).
- Changes: `docs/LOKI.md` section 11 gains that one sentence. The conditions are in
  `docs/BUILDER-BRIEF.md` section 1; `inbox-answers` may approve a correction that meets them all
  (`correction=approved`). `gate-batch` lists the open and the merged ones for the owner each
  evening, and one that merges later the same evening gets a note of its own. Already approved,
  each its own pull request in Claude's lane: the opening hello, the water visits (A19), the turns
  (A16, A26), and recovery: one automatic retry when graphics are lost, no blank room if that
  happens while the save opens, late resizing, and a load limit that counts only silence. After
  Dec 24: the rest of the two-tab save case, storage that reopens by itself, the music track
  offline (A56) and a chase that stalls by the window. Recorded runs a correction moves get dated
  new recordings, with the earlier values in the pull request.
- Supersedes: Codex building everything (D34), for this lane only; adds to "2026-12-20: The
  three-agent loop, merging, lanes, review pages and CI (D34)".

### 2026-12-21: Usage, the second reader, and who may merge (D39)
- Asked: what happens when the weekly Claude allowance is nearly full; how the rest of the Codex week
  is spent; who gives the second opinion; who may merge a change that has passed everything.
- Options: press the reset with no paid use (recommended), let paid credits carry on, or keep a small
  reserve; core game first with two builders (recommended), the same plus existing credits, or keep
  everything going; a separate Claude check (recommended), Gemini using credits, or one review; any
  awake Codex chat (recommended), Codex chats and Claude, or keep it as it is.
- Chosen: "Press the reset, no paid use (Recommended)"; "Keep everything going, we have [...]
  usage credits if needed" (the amount is left out here); "A separate Claude check (Recommended)";
  "Any awake Codex chat (Recommended)".
- Source: the owner's selections in the Claude session of 2026-12-21, evening, and the plan approved
  there. Pull request 100 (the credits setting) was closed by the owner, unmerged, on 2026-12-21.
- Changes: no review stops at a usage figure; one owner note near 95%. The saved task
  `review-second` (Fable 5.2, with Opus 5.5 while Fable's own weekly limit is above 90%) sets
  `review/second`, and the Gemini loop rests once that task has done one real review. Risky heads,
  and `claude/` heads beyond the shared logs, merge only with `review/second` success. Three Codex
  lanes keep going; the Codex credits already on the account are used only if the week runs out,
  and none are bought. Working details settled with the plan: each task waits for its own work; two
  contract pull requests may be open when they share no file; three ready ones that share no file
  may merge back to back; switched-off work does not wait for a pre-screen. The merge rule is
  printed in `AGENTS.md`, `docs/BUILDER-BRIEF.md` and `docs/REVIEW-LOOP.md`.
- Supersedes: "2026-12-21: The second-opinion loop may use AI credits (D34)" (`main` never carried
  that setting); "2026-12-21: Lane A may merge another lane's passed contract (D34)"; the 85% floor
  and the Gemini second opinion in "2026-12-20: Reviewer roles swapped (D34)".

### 2026-12-21: When the owner is away (D40)
- Asked: what should happen when a builder question has had no owner answer for a while; when the
  owner can check the game on a phone.
- Options: use Claude's suggestion after 3 hours (recommended), use it right away, or always wait;
  Tuesday and Wednesday evening (recommended), Wednesday evening only, or whenever something is
  ready.
- Chosen: "Use Claude's suggestion after 3 hours (Recommended)"; "Whenever something is ready".
- Source: the owner's selections in the Claude session of 2026-12-21, evening, and the plan approved
  there, whose summary of the ruling is the D40 row above.
- Changes: the readiness check lists the questions that have waited 3 hours; `inbox-answers` posts
  `ANSWER ... after=3h` when the suggestion may go ahead and `WAITS` when it stays with the owner. A
  later owner answer replaces either. Each phone check comes as a note with one short page.
- Supersedes: none; adds to "2026-12-21: Builder questions go to Claude through the inbox (D34)".

### 2026-12-21: Which way a dog faces (G4)
- Asked: when it is wrong for a dog to have its back to the player; whether a dog playing with the
  ball by the window is fine; whether getting into bed counts as walking.
- Options: only when it should mind you (recommended), keep the limit everywhere, or no number and
  judge by eye; it reads as play (recommended), keep play off that spot, or show the clips first;
  yes until it has settled (recommended), or the limit applies.
- Chosen: "Only when it should mind you (Recommended)"; "Yes, it reads as play (Recommended)"; "Yes,
  until it has settled (Recommended)".
- Source: the owner's selections in the Claude session of 2026-12-21, evening, and the plan approved
  there; the rule as posted to the lanes:
  https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7930968239.
- Changes: the owner's ruling: the bound of 110 degrees for 3.5 s counts while the player pets or
  calls a dog, and while a dog stands about or rests. It does not count while a dog walks, eats,
  drinks or plays, by the window too. A dog standing at the window without a toy still counts under
  `docs/LOKI.md` 8.4. Getting into a bed counts as walking until the dog has settled. Once settled,
  it faces the player's side. For checks (Claude's wording, not the owner's): measure to
  `viewerPoint`, and treat watching a toss as standing about. `docs/BUILDER-BRIEF.md` section 8
  carries it. The beds (A3) are screened again under it and open behind `rest.beds`; the two window
  clips of pull request 66 are fine. No switch changes.
- Supersedes: none; adds to the G4 ruling of 2026-12-18.

### 2026-12-21: The waiting inbox questions (A15, A18, A42, A44, A50, B8)
- Asked: whether three features that stopped after two tries get another (the close-up camera, B8;
  the close-up's companion at a taken resting place, A18; side by side, A15); whether previews of
  finished pull requests may be removed (A50). The plan put A42 and A44 to the owner.
- Options: a further try for the close-up only (recommended), for all three, or for none; remove
  previews now and automatically (recommended), only this once, or let them expire.
- Chosen: "Yes for the close-up only (Recommended)"; "Yes, now and automatically (Recommended)"; A42
  and A44 approved with the plan.
- Source: the owner's selections in the Claude session of 2026-12-21, evening, and the plan approved
  there; https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7930968239 (lane A) and
  7930968605 (lane B).
- Changes: A18 and B8 each get one more try as their option 1 describes, with every bound unchanged;
  later further tries are Claude's to grant when the previous one was measurably closer. A15:
  `move.sideBySide` stays on `today` and waits for Jan 3. A42: pull request 91 is on at merge once its
  pre-screen passes. A44: pull request 94 keeps two open tabs' counts apart, tests first, then
  merges; keeping the earlier copy exportable follows after Dec 24. A50: previews go when their pull
  request closes, with those a page or a phone run uses kept by a `KEEP-PREVIEW` line. No switch
  changes.
- Supersedes: none.

### 2026-12-21: The second-opinion loop may use AI credits (D34)
- Asked: the second-opinion loop fell under its weekly allowance floor on 2026-12-21 and its allowance does not renew until after the release, so risky and `claude/` pull requests had no second opinion. Claude set out the choices; the owner asked how to buy credits and have the loop use them, and whether to switch the setting on.
- Options: run the second opinion on the tool's other model allowance at no cost; go without; buy AI credits and let the loop use them.
- Chosen: buy credits and use them ("I want to buy some google ai credits"; "yes use g1credits").
- Source: the owner's words in the Claude session of 2026-12-21.
- Changes: `useG1Credits` is `true` in the loop's two session settings files (`scripts/review-loop/config/`, and the installed copies), with the deny rules unchanged; `docs/REVIEW-LOOP.md` and the loop's README say so. The floors still apply unless the owner starts the loop with `REVIEW_MIN_WEEK=0` and `REVIEW_MIN_5H=0`. Buying the credits is the owner's own step, with auto-reload the owner's choice. No switch changes.
- Supersedes: "AI credits stay off" in `docs/REVIEW-LOOP.md` (the floors line). D24, which covers paid generation, is not touched.

### 2026-12-21: Toys on the floor is on hold (G22, A1)
- Asked: inbox question A13. After both behaviour tries on A1, the second review of #76 raised three more cases (a wait at the bowl facing away, a seat above a floor toy, an earlier resting place). Should Lane A get one more try limited to those three cases?
- Options: one more try limited to the three cases (suggested); hold A1.
- Chosen: "Hold A1".
- Source: the owner's words in the Claude session of 2026-12-21, posted to the inbox: https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7919664144
- Changes: A1 is on hold: no third try and no further source change on its branch. #76 stays in draft with its captures held back. `move.toys` stays provisional at `walk-round` and is not offered on a review page. Picking A1 up again is the owner's call. Lane A carries on with the rest of its queue.
- Supersedes: none. "2026-12-20: Sharing the room (G22)" stands; its floor-toy part waits.

### 2026-12-21: Four foods, four shapes (G25 round 1)

- Asked: should each food have its own shape in the bowl (round kibble pellets, chunky salmon pieces, pale shredded chicken, flat round biscuits), shown close in the bowl and in the room.
- Options: Individual food shapes (recommended); The current heap.
- Chosen: approved, "Individual food shapes".
- Source: the owner's saved answer on the review page "ninchendogs review 2026-12-21 am" (decisions/g25), 2026-12-21, 11:00 am Eastern.
- Changes: the bowl look is the four individual shapes. `care.foodLook` stays provisional at `heap`; `decided` becomes `pieces` only once the owner accepts it on a phone (D32). The containers and the pour go to their own page (round 2). Gate row: shapes approved, phone acceptance open; pour page open.
- Supersedes: none. It answers the open look for shapes in "2026-12-20: Food looks and the pour (G25)".

### 2026-12-21: Light through the day and the garden look (G26 rounds 1 and 2)

- Asked: should the light in the room follow the local clock (four times of day, near and whole floor); if so, how a first visit begins; and which garden in depth sits behind the arched window, each by day and at night.
- Options: light: Follow local time (recommended), Keep daytime. Start: Follow local time from the start (recommended), Start in daytime. Garden: Pocket park (recommended), Cottage garden, Quiet courtyard.
- Chosen: approved, "Follow local time", "Follow local time from the start", "Pocket park".
- Source: the owner's saved answer on the review page "ninchendogs review 2026-12-21 am" (decisions/g26), 2026-12-21, 10:59 am Eastern.
- Changes: the stills for the clock-following light and the pocket park are approved. Next is a motion page for the light changing, then both on a phone. `home.daylight` stays provisional at `daytime` and `home.outside` at `painted`; `decided` becomes `local-clock` and `pocket-park` only once the owner accepts them on a phone (D32). With the light on, a first visit follows local time and Settings keeps the daytime choice. Gate row: stills approved; motion page and phone acceptance open; bird and side lamps open.
- Supersedes: none. It answers the open looks for C4a and C3 in "2026-12-20: Outside the window, day and night (G26)".

### 2026-12-21: A first wardrobe, the piece and its fit (G27 round 1)

- Asked: which kind of piece the first wardrobe is built around, whether the four seasonal fabrics stand, and whether the outfit follows the seasons.
- Options: piece: Bow by one ear (recommended), Upper-back kerchief, Open-neck knit. Colours: Use these four (recommended), Adjust one or more. Season: Follow the seasons (recommended), Choose by hand.
- Chosen: feedback. "Open-neck knit", "Use these four", "Follow the seasons", and "Try to match Loki's sweaters for the 3d model and fit".
- Source: the owner's saved answer on the review page "ninchendogs review 2026-12-21 am" (decisions/g27), 2026-12-21, 10:58 am Eastern.
- Changes: the direction is an open-neck knit in the four fabrics, following the seasons, with its 3D shape and fit matched to the existing sweaters. A fresh round 2 page shows the fitted knit in key poses before anything reaches the game. The existing sweater meshes stay untouched. No switch yet. Gate row: round 1 answered with feedback; round 2 open.
- Supersedes: none. It answers the open direction in "2026-12-20: A second wardrobe (G27)"; the wearable piece still follows the release.

### 2026-12-21: Scene controls, the look (G21 round 1)

- Asked: which treatment makes the wordmark, the gear and the Care hand easiest to find while leaving the room clear, shown side by side at five screen sizes with the first hint and the open drawer.
- Options: Plain ink; Thin paper outline (recommended); Outline with edge shading. An optional line-thickness field with a finer-line sample.
- Chosen: approved, "Thin paper outline". Line thickness empty.
- Source: the owner's saved answer on the review page "ninchendogs review 2026-12-21 am" (decisions/g21), 2026-12-21, 10:57 am Eastern.
- Changes: the look for controls drawn on the room is the thin paper outline at the thickness drawn. `hud.sceneControls` stays provisional at `plates`; `decided` becomes `outline` only once the owner accepts it on a phone (D32). Gate row: look approved, phone acceptance open.
- Supersedes: none. It answers the open look in "2026-12-20: Scene controls (G21)".

### 2026-12-21: The serving pour may merge while the greeting-angle question waits (G25)

- Asked: should the serving-pour pull request (#73) go ahead while the greeting-angle question waits? Claude's pre-screen found #73's own captures clear and held back one earlier preview still, from the ordinary greeting already on main, in which a turned face's near eye reads partly narrowed while the lids measured open (docs/LOKI.md 8.3). Inbox answers C4 (point 5) and C5 (point 4) made #73 wait for the owner's word.
- Options: let it go ahead (recommended); hold it for now.
- Chosen: let it go ahead ("Let it go ahead")
- Source: the owner's reply in the Claude session of 2026-12-21, to the morning gate-batch summary.
- Changes: #73 may merge under the merge rule on its reviewed head. `care.pour` stays provisional at `instant` and is offered only after the G25 pages are answered. The greeting-angle observation stays the owner's own open question: its still stays held back, and nothing about the greeting, the lids or the models changes.
- Supersedes: for #73 only, point 5 of inbox answer C4 and point 4 of inbox answer C5. Everything else in those answers stands.

### 2026-12-21: Lids ease open on a still clock, no review page
- Asked: Lane B's screening of B2 found, on unchanged `main`, that a clip's own lid pose can hold while the sim clock stands still. Claude asked the owner whether to see the correction on a review page first.
- Options: a review page first; treat it as a correction that goes in on Claude's pre-screen.
- Chosen: "Treat it like F4, no review page needed".
- Source: the owner's words in the Claude session of 2026-12-21, posted to the inbox at 09:28 UTC: https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7907638225
- Changes: a correction, not a new look, handled like F4 under D36: on at merge, on Claude's pre-screen of the held-back captures (#72). The approved blink is unchanged while the clock runs. No switch.
- Supersedes: none.

### 2026-12-21: The loop after its first-night audit (D34)
- Asked: an audit of the builder and reviewer loop so far, with improvements where needed
  ("goal is autonomy, efficiency, and when my input is needed I am notified and able to act in
  a timely fashion to keep the loop going")
- Options: the audit's recommended changes as one set (recommended); leave the loop as set up
- Chosen: the recommended set ("Apply the changes")
- Source: the owner's chat messages of 2026-12-21; the audit ran nine read-only auditors, two
  independent re-reviews of merged pull requests and three verifiers, and three more checkers
  read the change before it was saved
- Changes: `scripts/review-loop/claude-ready.mjs` (a readiness check with no model turn, each
  scheduled task's first command) and `config/primary-high-paths.txt`; `REVIEW.md` (the verdict
  is decided by rule number, not by a tool's grade; three evidence lines; what Claude reads);
  the four saved task prompts, printed in `docs/REVIEW-LOOP.md` (whole-diff reads, the rule
  files from `main`, looks and large changes to the higher-effort review, owner notes, page
  answers twice an hour, the `PRESCREEN` line, the usage tool named in the floor step);
  `docs/BUILDER-BRIEF.md` (owner notes from a lane, the pre-screen line before an on-at-merge
  correction merges). No cadence, model or permission setting was changed by this work; each
  task's new first command relies on the Auto mode the tasks already run in. Still with the
  owner: whether merges wait for each deploy run to start, whether additive contract changes
  may share a pull request, and whether the 85% floor stands while usage credits are on.
- Supersedes: none; adds to "Builder questions go to Claude through the inbox (D34)"

### 2026-12-21: Lane A may merge another lane's passed contract (D34)
- Asked: not asked at a gate; Lane A asked in its chat whether it could merge a contract pull
  request that had passed and was holding the one open contract slot while its own lane rested
- Options: wait for the lane that opened it; let Lane A merge it under the merge rule
- Chosen: Lane A merges it ("Standing rule from now on: you may merge another lane's contract PR
  when the rule passes on its current head and it is blocking your queue. Every other PR stays
  with the lane that opened it")
- Source: the owner's message in Lane A's chat on 2026-12-21, as read from the chat log during
  the audit
- Changes: `docs/BUILDER-BRIEF.md` section 3 (Contracts)
- Supersedes: none

### 2026-12-21: Builder questions go to Claude through the inbox (D34)
- Asked: how the builders can keep working and ask Claude when needed, after the owner had
  relayed three builder questions by hand in one evening
- Options: questions on the inbox issue answered by a scheduled Claude task (recommended); a
  builder asking the Claude command-line tool directly (set aside: no shared record, and three
  lanes could drain the Claude allowance)
- Chosen: the inbox route ("how do I get codex to work autonomously and if needed ask claude
  instead of me having to ask claude every time", then "Set it up")
- Source: the owner's chat messages of 2026-12-21
- Changes: `docs/BUILDER-BRIEF.md` section 1 (the `QUESTION` format, the table of what Claude
  may answer, a narrower stop list); `docs/REVIEW-LOOP.md` (the `inbox-answers` task, Opus 5.5
  at high every 10 minutes, its rules, and the log copy in `gate-batch` step 9). Everything
  that changes an approved look, a ruling, the scope or the date, loosens a safeguard or bound,
  or touches paid generation, a locked asset, the sign-in hold or phone acceptance stays the
  owner's. Lane C still needs the owner's "continue" after each pull request.
- Supersedes: none; adds to "Reviewer roles swapped (D34)"

### 2026-12-21: Review tasks run round the clock (D34)
- Asked: whether the two review tasks should keep their midnight to 6 am rest
- Options: keep the rest; run round the clock
- Chosen: round the clock ("Keep the review tasks running overnight too")
- Source: the owner's chat message of 2026-12-21
- Changes: the hour range came out of the cron lines of `review-routine` and `review-risky`
  (`docs/REVIEW-LOOP.md` step 1.4); `gate-batch` keeps 8:30 am and 5:30 pm
- Supersedes: the "paused overnight" line of the usage rules in `docs/REVIEW-LOOP.md`

### 2026-12-20: Builder lanes after the Codex mode change (D34)
- Asked: not asked at a gate; a correction once the owner opened the Codex app and found that
  `/goal` no longer exists. Persistent is the only mode that keeps a chat working by itself,
  and its infinity button shows on `gpt-6.3-astra` only.
- Options: none shown.
- Chosen: Lane A `gpt-6.3-astra` in Persistent mode, unchanged. Lane B `gpt-6.3-astra` in
  Persistent mode, open from the start and waiting for F3 by itself. Lane C `gpt-6.2-sol` as
  an ordinary chat at high effort, opened by the owner once F3 has merged, with "continue"
  sent each time it stops after a pull request. (Agreed with the owner in a side chat and
  relayed in summary; the owner's exact words were not passed on.)
- Source: a side chat of the planning session, 2026-12-20, relayed to the main session.
- Changes: `docs/REVIEW-LOOP.md` step 2 and `docs/BUILDER-BRIEF.md` section 1 name the new
  modes. Usage: after Lane A's first two pull requests the owner checks Settings, Usage; if
  the allowance is draining fast, Lane B is paused, not Lane A. Recovery is the chat's resume
  button or `codex resume --last`. No switch changes.
- Supersedes: the lane modes in "The three-agent loop, merging, lanes, review pages and CI"
  below (Lane B `gpt-6.2-astra` and Lane C `gpt-6.2-sol`, each with `/goal` at high).
  Everything else in that entry stands.

### 2026-12-20: Reviewer roles swapped (D34)
- Asked: not asked at a gate; the owner's own ruling in a side chat after the plan was
  approved, once the trade-off was set out: the Gemini polling loop is a home-made script not
  yet run end to end, its headless verdict is unverified, Gemini's allowance is the tightest
  and that reviewer can run nothing, while Claude has a real `/code-review` command and can
  post commit statuses.
- Options: none shown.
- Chosen: the roles swap ("swap the roles and tell the main session").
- Source: the owner's words in a side chat of the planning session, 2026-12-20, relayed to
  the main session.
- Changes: Claude is the primary code reviewer of every ready head commit: one comment whose
  first line is `REVIEW primary head=<sha> verdict=<pass|changes>` and the commit status
  `review/primary`. Claude also keeps the `docs/LOKI.md` pre-screen of every capture, the
  review pages, the merge audit and this log. Gemini Neon (the Antigravity CLI loop in
  `scripts/review-loop/`, installed at `~/review-loop`) gives a second opinion on heads that
  touch the risky-path list (`scripts/review-loop/config/risky-paths.txt`) and on every
  `claude/` pull request: status `review/second`, comment marker
  `REVIEW second head=<sha> verdict=<pass|changes>`. On a `claude/` pull request
  `review/primary` comes from a scheduled Claude review session that did not write the
  change, as for any other pull request, and while the loop runs its `review/second` must
  also be success. With `REVIEW_ROLE=cover` the loop also
  covers routine heads when Claude's allowance is at its floor, marking those verdicts
  `by=gemini`. Merge rule, on the same head commit: `verify` success and `review/primary`
  success; `review/second` absent or success, never pending or failure (pending over 90
  minutes: the builder moves on and the owner is told); the newest deploy run on `main` green
  or still running; then `gh pr merge <n> --merge --match-head-commit <sha>`. Three `changes`
  verdicts on one pull request set `review/primary` to `error` for the owner; a verdict is
  carried forward (` carried=<sha>`) when a new head only merges `main`. Claude does not
  stand in under Gemini's markers; when Gemini's allowance runs low the loop picks nothing up
  and risky pull requests go ahead on Claude's review alone, with the owner told. "keep in
  mind gemini's 5 hour limit too" still applies to the loop. Docs: `AGENTS.md`,
  `REVIEW.md`, `STATE.md`, `docs/BUILDER-BRIEF.md`, `docs/REVIEW-LOOP.md`,
  `docs/HANDOFF-3D.md`.
- Supersedes: the reviewer part of the same day's answer 26 (in "2026-12-20: The three-agent
  loop" below). That answer stays in the interview record as history.

### 2026-12-20: Release on Dec 24 as a switch-gated train (D32)
- Asked: answer 1, a release train where `main` stays shippable, every new backlog feature
  merges behind a switch, and only features accepted on a phone by the freeze are on for
  Dec 24; answer 6, a freeze at 6 pm Eastern on Dec 23 with a six-phone run on Dec 22 and two
  batched review pages a day; answer 25, whether the risky kinds of change (movement rules,
  the save format, shared contract types, loading and offline) stop at 6 pm on Dec 23;
  answer 35, what may land after noon on Dec 24.
- Options: answer 1: Yes, switch-gated train (recommended), Fixed must-ship list, Fixes only
  on Dec 24. Answer 6: Yes, that rhythm (recommended), Review as each is ready, Later freeze
  (noon on Dec 24). Answer 25: Yes, two-step freeze (recommended), One freeze at noon, Share
  on Christmas morning. Answer 35: Yes, switch-off or fallback only (recommended), Small
  fixes allowed until 3 pm, Nothing after noon at all.
- Chosen: answer 1 "Yes, switch-gated train (Recommended)"; answer 6 "Later freeze"; answer
  25 "One freeze at noon"; answer 35 "Small fixes allowed until 3 pm". From the owner's
  backlog message: "land ninchendogs in a game-ready state by December 24th (moved up 1 day
  from original release date)", "Not all backlog items have to be feature-complete",
  "prioritize game stability and core gameplay loop".
- Source: the owner's answers in the planning session of 2026-12-20 (chat), answers 1, 6, 25
  and 35.
- Changes: every new feature sits behind a switch in `src/config/gates.ts` whose provisional
  value is today's behaviour and whose recommended value is the new one (queue item F3 adds
  them all); `decided` changes only after the owner's answer is logged here, and a feature is
  on for Dec 24 only once the owner has accepted it on a phone (dev mode, Gates tab, on the
  live site or a PR preview). While a switch is undecided the recorded values in
  `src/sim/defaultTrace.test.ts` stay unchanged. Calendar (Eastern): six-phone run Dec 22;
  noon Dec 22 checkpoint (anything not yet in review is merged switched off); second pass on
  the evening of Dec 23 with the candidate set switched on, its live build label recorded as
  the fallback; owner answers by 10 am Dec 24; last push about 11 am and last merge at noon;
  the release pass from noon; small fixes the owner asks for until 3 pm; the family link that
  evening. Docs: `AGENTS.md`, `STATE.md`, `docs/BUILDER-BRIEF.md`.
- Supersedes: the Dec 25 date in D3 and D25 (settled 2026-12-15; both rows stay, with a
  note). No log entry is replaced.

### 2026-12-20: Phase 2 is the backlog (D36)
- Asked: answer 2, does phase 2 mean exactly the 15 backlog items, with voice tricks, walks,
  contests, washing, keepsakes and phone sign-in still waiting for January; answer 3, the
  backlog changes seven approved things (Wardrobe stays in Settings; tapping a dog opens
  nothing; a stroke in the room view pets a dog; toys are tossed from the Toy button; "keep
  this room" with its painted window view; shop and interiors wait for January; water is a
  pour with a caption and never runs low): log each backlog item as a new ruling that replaces
  the earlier one, while both G1 holds, the approved dog models, the blink, the faces-up gaze
  and the Follow camera stay untouched?
- Options: answer 2: Yes, the backlog only (recommended), Backlog plus first tricks, Backlog
  plus a first contest. Answer 3: Yes, log all seven (recommended), Go through them one by
  one, Keep the old rulings.
- Chosen: answer 2 "Yes, the backlog only (Recommended)"; answer 3 "Yes, log all seven
  (Recommended)".
- Source: the owner's answers in the planning session of 2026-12-20 (chat), answers 2 and 3.
- Changes: the 15 items and where each is logged: drag-to-throw and fetch (G24); food looks
  and the pour (G25); the close-up with expressions (G20, G8 round 3); the floorboards and the
  window sill (queue item F4, on at merge, no gate: they are fixes); the scene controls
  (G21); the dogs going around each other and past nearby objects, the beds and the toys on
  the floor (G22); the wider room, shop and arranging (G14, G15); a second wardrobe and
  Wardrobe in the close-up (G27, G20); the outside world, in 3D (G26); the water bowl (G23);
  prep minigames (G28, January). Both G1 holds, both approved dog models, the blink, the
  faces-up gaze and the Follow camera stay untouched. Tricks, walks, contests, washing,
  keepsakes and phone sign-in stay January.
- Supersedes: the January timing of G14 and G15 in the review-gate table (rows kept, with a
  note). Answer 3 approves the seven replacements; each is named in its own entry below.

### 2026-12-20: Guest-only for Dec 24 (D33)
- Asked: hosted Google sign-in is still on hold yet the live Settings screen offers the
  button; for Dec 24, guest play only, with sign-in entry points switched off on the live
  site, saves kept on the device with export and import, and sign-in returning once the
  owner clears the hold?
- Options: Yes, guest-only for Dec 24 (recommended), I'll clear the hold now, Leave it as it
  is.
- Chosen: "Yes, guest-only for Dec 24 (Recommended)".
- Source: the owner's answers in the planning session of 2026-12-20 (chat), answer 4.
- Changes: queue item F2, on at merge (no switch): sign-in is not offered on the live and
  preview hosts (the Settings section and the one-time card); a device already signed in
  keeps its save whole and can still sign out; export and import stay. The privacy wording
  and `docs/DESIGN.md` section 9 change in the same pull request.
- Supersedes: D11 for release day (settled 2026-12-15; the row stays, with a note). The G6
  entry "2026-12-19: When to offer sign-in" stands and applies again when sign-in returns.

### 2026-12-20: Where the five room and movement issues were seen (planning)
- Asked: where were the five room and movement issues seen (the floorboards that stop short,
  the flashing sill, the dogs getting in each other's way, the beds unused, the toys in the
  dogs' path)?
- Options: Fold6 cover screen, Fold6 unfolded, iPhone, Desktop browser (no recommendation).
- Chosen: "Seems like its all screens, specifically tested on desktop and fold6 cover
  screen".
- Source: the owner's answers in the planning session of 2026-12-20 (chat), answer 5.
- Changes: these lead the queue (F4, A1, A2, A3) and each is checked at 390 x 844, at 340
  and 360 wide (the Fold cover screen) and on desktop. They are the owner's observations,
  not a recorded device run; no real-device result exists yet.
- Supersedes: none.

### 2026-12-20: The three-agent loop, merging, lanes, review pages and CI (D34)
- Asked: answer 7, who merges; answer 26, reviewer details (Gemini Neon at High for routine
  pull requests and XHigh for risky ones, Claude stepping in if the allowance runs out, and
  Claude's auxiliary role: a `docs/LOKI.md` pre-screen of every review page and capture plus
  a contract and save-safety review of risky pull requests); answer 29, the work split;
  answer 30, a faster CI; answer 31, who publishes review pages; answer 32, whether the
  review status is honoured by rule or made a required check; answer 33, how many builder
  chats.
- Options: answer 7: Builder merges, as described (recommended), Claude merges, I merge.
  Answer 26: Yes, as described (recommended), XHigh on every PR, Both review every PR.
  Answer 29: Yes, split as described (recommended), Codex builds movement too, Codex builds
  everything. Answer 30: Yes, split verify first (recommended), Leave CI as it is. Answer 31:
  Yes, Claude publishes (recommended), Builder publishes, Pages as soon as ready. Answer 32:
  Yes, by rule with an audit (recommended), Make it required in GitHub. Answer 33: Two lanes
  (recommended), Three lanes, One chat.
- Chosen: answer 7 "Builder merges, as described (Recommended)"; answer 26 "as described,
  keep in mind gemini's 5 hour limit too"; answer 29 "Codex builds everything"; answer 30
  "Yes, split verify first (Recommended)"; answer 31 "Yes, Claude publishes (Recommended)";
  answer 32 "Yes, by rule with an audit (Recommended)"; answer 33 "whatever lane is fastest,
  also advise on codex models for each lane to maximize token use and efficiency".
- Source: the owner's answers in the planning session of 2026-12-20 (chat), answers 7, 26,
  29, 30, 31, 32 and 33.
- Changes: the ruling in force (with the swap logged above): Codex builds every code change
  on `codex/<topic>` branches in three lanes (Lane A `gpt-6.3-astra` in Persistent mode;
  Lane B `gpt-6.2-astra` and Lane C `gpt-6.2-sol`, each with `/goal` at high). Claude is the
  primary reviewer (`review/primary`), publishes the review pages and audits each merge
  (the live build label equals the head of `main`); Gemini Neon gives the second opinion on
  risky pull requests (`review/second`; `gemini-4-neon-high` by default and
  `gemini-4-neon-xhigh` for the paths in `scripts/review-loop/config/xhigh-paths.txt`). The
  builder merges under the merge rule, kept by rule: GitHub protection is unchanged and
  `verify` stays the only required check. Pull requests open as drafts and are marked ready
  only after `verify` is green and the preview is walked. The builder owns the contracts, one
  contract pull request open at a time. Owner answers go to the pinned issue "Builder inbox:
  owner answers"; Lane A sets the matching `decided` lines in one small pull request per
  batch. Queue item F1 splits `verify` into parallel jobs feeding the same required check,
  the first change to land. The builder prepares captures and a short request; Claude
  pre-screens them, publishes one batched page about 9 am and 6 pm Eastern, reads the answer
  and logs it here. Claude writes no game code unless the owner asks. Docs: `AGENTS.md`,
  `REVIEW.md`, `docs/REVIEW-LOOP.md`, `docs/BUILDER-BRIEF.md`, `scripts/review-loop/`.
- Supersedes: D4 and D26 for this push (settled 2026-12-15; both rows stay, with a note), and
  the sharing rules in `docs/HANDOFF-3D.md` section 5 for this push. The reviewer part of
  answer 26 (Gemini as primary, Claude as auxiliary) is itself replaced by "2026-12-20:
  Reviewer roles swapped" above.

### 2026-12-20: Which work comes first (planning)
- Asked: answer 8, after fixes, movement and the HUD declutter, which lane wins when lanes
  compete; answer 27, the looks lane order (outfit options page; food shapes and the pour;
  the 3D garden with its three looks; day and night lighting with side lamps; the bird);
  answer 34, whether a small first step of day and night moves up, right after the touch
  items and ahead of the shop lane.
- Options: answer 8: Touch first (recommended), Loop closure first, Looks first. Answer 27:
  Yes, that order (recommended), Day and night earlier, Looks before the shop lane. Answer 34:
  Yes, small step moved up (recommended), Keep the order, Move it ahead of everything in
  touch.
- Chosen: answer 8 "Touch first (Recommended)"; answer 27 "Yes, that order (Recommended)";
  answer 34 "Yes, small step moved up (Recommended)".
- Source: the owner's answers in the planning session of 2026-12-20 (chat), answers 8, 27
  and 34.
- Changes: Lane A: F1, F2, F3, F4, F5, A1, A2, A3, A5, A4, A6, A7 to A10. Lane B, from when
  F3 has merged: B1, B2, B3, B4, B5, D1, D2. Lane C, from when F3 has merged: C1, C4a, C2,
  C3, C5 and C4b. Order and definitions of done: `docs/BUILDER-BRIEF.md`.
- Supersedes: none.

### 2026-12-20: Sharing the room (G22)
- Asked: three movement changes, each shown as before-and-after clips before it is switched
  on: toys lying on the floor stop holding the dogs up; the dogs may go by each other more
  closely; both dogs take turns resting in either bed as well as on the rug, with the couch
  and sunbeam still favourite nap spots and the beds allowed to grow slightly.
- Options: Yes, all three (recommended: a small visible gap, bodies never overlapping);
  Looser (option text: "Same, but a brief brush between the dogs or against furniture is
  acceptable if it keeps them moving."); Beds after the release.
- Chosen: "Looser passing". The ruling is the option text the owner picked: "a brief brush
  between the dogs or against furniture is acceptable if it keeps them moving".
- Source: the owner's answers in the planning session of 2026-12-20 (chat), answer 9.
- Changes: queue items A1 (`move.toys`: toys leave the hard check and the way-round grid,
  each with its own size; the nose-aside before a meal or a rest stays; a toy in the air
  still keeps clear of both dogs), A2 (`move.sideBySide`: drawn bodies measured first;
  footprints decide between the dogs; flanks may touch at walking pace and never overlap;
  heads stay apart; no dog is moved, turned or stopped by a brush) and A3 (`rest.beds`: rest
  turns across the rug, a free bed and the favourite spot; the beds may grow slightly to fit;
  stepping in never shows a back to the viewer for long). Nothing is decided about how any of
  it looks yet: each switch stays provisional at today's behaviour until the owner answers
  the G22 review page, and the recorded sim traces stay unchanged until then.
- Supersedes: "2026-12-17: Both dogs in the game (G5)" for "side by side without touching"
  (the approval of both packs stands); "2026-12-18: Toy play and resting faces to the room
  (G4, play)" for where a tired dog rests (the rug alone); and the rule that a toy lying on
  the floor is always walked round (`src/sim/toyBodies.ts`; "2026-12-18: Toy play and
  resting faces to the room (G4, play)"). The old entries stay as history.

### 2026-12-20: Scene controls (G21)
- Asked: the wordmark, Settings and Care lose their plates and labels (screen readers still
  hear the names; Care keeps its touch size), with a thin paper-coloured outline on each icon
  and three treatments side by side on one review page (plain ink, thin outline, outline plus
  an edge gradient); Food, Water, Toy and Call inside the drawer keep their words.
- Options: Yes, outline + 3-way page (recommended), Gradient as the default, Drawer icon-only
  too.
- Chosen: "Yes, outline + 3-way page (Recommended)". The owner's backlog item asked to
  "Adopt this button policy moving forward for game ui to feel less visually cluttered".
- Source: the owner's answers in the planning session of 2026-12-20 (chat), answer 10, and
  the owner's backlog message (item 5).
- Changes: queue item B1, `hud.sceneControls` (`plates` today and provisional; `plain`,
  `outline` recommended, `outline-scrim`): icon-only Settings and Care with accessible names;
  Care stays 56 px tall; hover guarded for touch; a 3:1 check against the brightest and
  darkest scene; one first-run hint that names Care. The policy covers controls drawn on the
  room (the wordmark, Settings, Care, and Back and Wardrobe in the close-up); drawer buttons,
  pickers, sheets, cards and the caption keep words and plates. Pointer notes are in
  `docs/DESIGN.md` sections 2, 7 and 9; the full rule text lands with B1. Nothing is decided
  about the look yet: plates and labels stay as shipped until the owner answers the
  three-way page.
- Supersedes: D15's "icons and short labels" (settled 2026-12-15; the row stays, with a note)
  and `docs/DESIGN.md` sections 2, 7 and 9, for controls drawn on the room only. The rest of
  "2026-12-15: HUD and navigation (G3)" stands.

### 2026-12-20: The water bowl (G23)
- Asked: answer 11, a full bowl that lasts about 8 minutes of play with both dogs home; the
  smaller dog visits often for short sips, the larger seldom for long drinks; a little water
  stays in the bowl; a dog that fancies a drink when it is low glances at the bowl, then at
  the player; every visit starts with a full bowl and time away changes nothing. Answer 12,
  which line the guide shows when the bowl is low.
- Options: answer 11: Yes, about 8 minutes (recommended), Slower, about 12 minutes, Faster,
  about 5 minutes. Answer 12: Getting low (recommended: "The water bowl is getting low."),
  Could use a top-up, No line, the glance only.
- Chosen: answer 11 "Faster, about 5 minutes"; answer 12 "No line, the glance only".
- Source: the owner's answers in the planning session of 2026-12-20 (chat), answers 11 and
  12.
- Changes: queue item A4 (two pull requests), `care.waterBowl` (`steady` today and
  provisional, `lively` recommended): an optional `DogPack.drink`; only a sip lowers the
  level; a hidden tab or time away changes nothing; the level is never saved and every visit
  opens with a full bowl; a visit under way ends in a drink; a glance of at most 1.5 s, a few
  per bowl; a focus-only description of the level on the Water button. The Dec 19 refill
  caption ("Fresh water is in the bowl.") stays, and no line is written for a low bowl.
  Nothing is decided about how it looks yet: the switch stays provisional at today's
  behaviour until the owner answers the G23 review page.
- Supersedes: "2026-12-19: Everyday care (G4)" for water as a pour into a bowl that never
  runs low. Its refill caption and glance stand; the old entry stays as history.

### 2026-12-20: The close-up view and the stay (G20)
- Asked: answer 13, a tap or the start of a stroke on a dog eases the camera in; the only
  controls are a Back icon and a Wardrobe icon (Care put away until Back); strokes pet only
  in this view; the hidden-until-focused Pet key stays for keyboard, switch and screen-reader
  players. Answer 28, how the dog behaves while the player is touching it in the close-up.
- Options: answer 13: Yes, as described (recommended: the view eases back to the room if the
  dog sets off), Camera stays with the dog (option text: "The view keeps following the dog
  until Back. Needs a new 'settle with the player' behaviour so the dog does not leave
  mid-stroke; noticeably larger."), Only a tap enters. Answer 28: Yes, settles while touched
  (recommended: about 8 seconds after the hand lifts), Stays until Back, Longer pause (option
  text: "Same as recommended, but the dog waits about 20 seconds after your last touch before
  wandering.").
- Chosen: answer 13 "Camera stays with the dog"; answer 28 "Longer pause". From the owner's
  backlog message: "There should be no pet button, petting can only be done using the finger
  or mouse while in this further zoomed in view" (item 3) and "Adjust both remy and loki's
  wardrobe feature to only be accessible via an icon button in closeup petting mode instead
  of settings" (item 8).
- Source: the owner's answers in the planning session of 2026-12-20 (chat), answers 13 and
  28, and the owner's backlog message (items 3 and 8).
- Changes: queue item B2 (two pull requests), `home.closeUp`: a camera layer beside the
  unchanged director; a tap or the start of a stroke enters; Back and Wardrobe icons only,
  with Care put away until Back; strokes pet only there; a napping dog wakes brightly on
  entry; breathing shows throughout; the blink keeps its 8 s ceiling; a tap still sends the
  warm notice; the Pet key enters the close-up and gives one slow stroke; a cut under reduced
  motion; hints and cards wait. Queue item A5: while touched the dog settles with the player
  and returns to its own plans about 20 s after the hand lifts, the camera going with it
  until Back; it is never held in place against its own wishes, and a walk away answers only
  the other dog's crowding, never the hand. Queue item B3: Wardrobe moves out of Settings to
  an icon with an inline picker in the close-up, shown only when the pack has outfits, with
  keyboard entry kept. The Follow camera is untouched. Nothing is decided about how the view
  or the dogs look in it yet: the switch stays provisional at today's behaviour until the
  owner answers the G20 review pages.
- Supersedes: "2026-12-17: Tapping a dog opens nothing (G3 change)" (a tap now opens the
  close-up; still no card or menu); "2026-12-19: A place for outfits (G3)" (Wardrobe stays in
  Settings); "2026-12-18: Toy play and resting faces to the room (G4, play)" for strokes that
  pet in the room view; and "2026-12-17: How the home is framed (G2)" for the deferred
  close-up. The old entries stay as history.

### 2026-12-20: Close-up expressions (G8 round 3)
- Asked: close-up expressions for Dec 24 from the rigs as they are: a bright hello, the
  approved petting answer, the head following the hand, a small happy moment after a long
  slow stroke (a wag and a little bounce; no sparkles); eyes soften but do not fully close and
  mouths stay closed; fully closing eyes, an open happy mouth and a tongue go on the
  post-release 3D list.
- Options: Yes, that set (recommended), Let eyes ease shut, No new poses yet.
- Chosen: "Yes, that set (Recommended)".
- Source: the owner's answers in the planning session of 2026-12-20 (chat), answer 14.
- Changes: queue item B4, inside the close-up (`home.closeUp`): four answers from existing
  controls; lids within today's approved amount and kept moving. The post-release items are
  in `docs/HANDOFF-3D.md`. Nothing is decided about how the expressions look yet: they go to
  key-pose stills, then a motion page, then the phone, and nothing shows until the owner
  answers.
- Supersedes: none. G8 rounds 1 and 2 (the blink and the faces kept up) stand.

### 2026-12-20: Throwing and fetch (G24)
- Asked: answer 15, drag-to-throw: press a toy lying on the floor, drag and let go; a gravity
  arc; it lands on the nearest clear floor (never onto a dog, no aiming mark); the Toy button
  stays; flick speed, bounce and roll follow after the release. Answer 16, fetch outcomes: an
  invisible practice value that only rises with games played, plus the brighter mood after
  care, make a return a little more likely and tidier; both endings stay for both dogs; no
  level, count or comparison is shown anywhere.
- Options: answer 15: Yes, drag beside Toy button (recommended), Drag only, Bounce and roll
  now. Answer 16: Yes, invisible practice (recommended), Leave endings as approved, Add a
  third ending.
- Chosen: answer 15 "Yes, drag beside Toy button (Recommended)"; answer 16 "Yes, invisible
  practice (Recommended)".
- Source: the owner's answers in the planning session of 2026-12-20 (chat), answers 15 and
  16.
- Changes: queue item B5, `play.dragToss`: only a toy lying on the floor can be dragged;
  aimed arcs go through the clear-path rule unchanged; the toy is never drawn over a dog.
  Queue item A6, `play.fetchPractice` (practice from the saved `plays`, a return chance
  capped below certainty, both endings kept) and `play.tossFeel` (a steadier landing). Set
  aside for after the release: the ball's bounce and roll, flick-speed throws, a third
  ending (`docs/HANDOFF-3D.md`). Nothing is decided about how throws and fetches look yet:
  each switch stays provisional at today's behaviour until the owner answers the G24 review
  page.
- Supersedes: "2026-12-15: HUD and navigation (G3)" for the Toy button as the only way to
  toss (the Toy button stays); "2026-12-18: Toy play and resting faces to the room (G4,
  play)" for the fetch mix, refined (both endings stay). The old entries stay as history.

### 2026-12-20: Food looks and the pour (G25)
- Asked: each food gets its own shape in the bowl (round kibble pellets, chunky salmon pieces,
  pale shredded chicken, flat round biscuits; nothing bone-shaped) and serving shows a
  one-second pour from a matching container (a plain paper bag for kibble, a small prep bowl
  each for salmon and chicken, a tin for biscuits); skipped under reduced motion or when a dog
  is already at the bowl; the dogs set off at once as today.
- Options: Yes, shapes and pour (recommended), Shapes only, Dogs wait and watch.
- Chosen: "Yes, shapes and pour (Recommended)".
- Source: the owner's answers in the planning session of 2026-12-20 (chat), answer 17.
- Changes: queue item C2 (two pull requests), `care.foodLook` then `care.pour`: code-built
  shapes with stable item ids (D35); the pour ends early if a dog comes within reach; a soft
  shadow under the container. Nothing is decided about the look yet: both switches stay
  provisional at today's behaviour until the owner answers the G25 review page.
- Supersedes: none. The four foods in one picker ("2026-12-19: Everyday care (G4)") stand.

### 2026-12-20: Optional food prep in January (G28)
- Asked: prep minigames as an always-optional "Prepare first" step with its own review page
  in January, and nothing for Dec 24 (making it required would undo the Dec 19 choice "A
  stocked pantry: keep all four handy")?
- Options: Yes, optional, in January (recommended), Optional v0 by Dec 24, Required each
  time.
- Chosen: "Yes, optional, in January (Recommended)".
- Source: the owner's answers in the planning session of 2026-12-20 (chat), answer 18.
- Changes: nothing for Dec 24. G28 is a January gate; the step is on the set-aside list in
  `docs/HANDOFF-3D.md`.
- Supersedes: none. The Dec 19 pantry ruling ("2026-12-19: Everyday care (G4)") stands.

### 2026-12-20: Outside the window, day and night (G26)
- Asked: answer 19, a real low-poly garden behind the glass in the same storybook cel look,
  three looks on one page (the pocket park rebuilt in depth, a cottage garden, a quiet
  courtyard), one small plain garden bird that perches for a few seconds every few minutes,
  silent and never near a dog, off until its clips are approved, the butterfly after the
  release. Answer 21, the garden sky and the light through the window follow the device's
  local clock. Answer 22, the night look. Answer 34, the small first step moved up.
- Options: answer 19: Yes: garden, 3 looks, one bird (recommended), Garden only for Dec 24,
  Bird and butterfly both. Answer 21: Yes, follow the local clock (recommended: the room
  stays warmly lit so both dogs keep their approved colours, with a Settings choice to hold
  it at daytime), A short in-game day, Day and evening only. Answer 22: Yes, lamplight at
  night (recommended), A few quiet stars, Keep the sunbeam spot dim. Answer 34: as in
  "Which work comes first" above.
- Chosen: answer 19 "A but make sure there's a day night cycle as well"; answer 21 "Follow
  local clock, don't worry about dogs keeping their approved colors focus on realistic
  lighting, for evening scene just add some soft non-overhead lightings to create a warm
  scene"; answer 22 "Yes, lamplight at night (Recommended)"; answer 34 "Yes, small step moved
  up (Recommended)".
- Source: the owner's answers in the planning session of 2026-12-20 (chat), answers 19, 21,
  22 and 34.
- Reading of answer 21, recorded here: scene lights follow the clock and may tint the dogs
  realistically; dog materials are not edited; the `docs/LOKI.md` section 8 pre-screen and a
  review page still apply, and a draft where a dog reads as unwell is held back.
- Changes: queue item C4a, `home.daylight`: one shared day-part function for light and music
  with a night band; a fixed-hour dev hook for every capture and test; scene lights only; the
  painted view retinted per day-part; at night a deep dusk-blue sky with no stars or moon, a
  few warm lit windows on the far buildings and a soft lamplight patch where the sunbeam lies
  by day; the clock never touches mood, wants or greeting; a Settings choice to keep daytime;
  both dogs screened in each light. Queue item C3, `home.outside`: the 3D garden in three
  looks, with sight-line tests for every framing. Queue item C5, `home.outsideLife`: one plain
  brown garden bird that comes and goes sideways; no dog reacts. Queue item C4b, under
  `home.daylight`: soft side lamps (wall, sill or table lamps only). The butterfly follows the
  release. Nothing is decided about any look yet: each switch stays provisional at today's
  behaviour, so Dec 24 ships with today's daylight unless the owner accepts the G26 pages.
- Supersedes: "2026-12-17: How the home is framed (G2)" for the painted view and fixed
  daylight; "keep this room" stands for the interior. This also times the separate owner item
  above. The old entry stays as history.

### 2026-12-20: Room, wallet, shop and arranging (G14, G15)
- Asked: room, shop and arranging, built last and switched on only if accepted by the
  freeze: the room 30 cm wider on each side; a wallet that fills only from care the player
  starts (never while away, never shown on the home screen); a small shop sheet with five
  simple placeholder pieces; arranging by tapping a piece and then a floor square on a 30 cm
  grid, with Turn, Put away and Bring out; at most 12 placed pieces until both phones are
  measured; the bowls, window, sunbeam and sofa stay fixed; if it misses the freeze it ships
  switched off and becomes the first January update.
- Options: Yes, build last, dark until accepted (recommended), Smaller for Dec 24, Wider room
  only.
- Chosen: "Yes, build last, dark until accepted (Recommended)".
- Source: the owner's answers in the planning session of 2026-12-20 (chat), answer 20.
- Changes: queue items A7 (layout as data and the wider room, `home.room`), A8 (pieces and
  arrangement), A9 (save shape 2), A10 (the wallet, `economy.wallet`), D1 (the shop sheet,
  `economy.shop`) and D2 (arranging, `home.arrange`). Rules: one tally that only rises; owned
  pieces are never taken back; the spendable amount is derived and never below zero; food and
  water never cost anything; a purchase opens arranging; storage opens from the arranging
  menu; only bought pieces can be put away; a piece in use waits until the dog steps off; the
  currency name and the shop look have their own page. The save-shape pull request stays open
  until after the release unless the shop is expected on. Nothing is decided about any look
  yet: each switch stays provisional at today's behaviour until the owner answers the G14 and
  G15 pages.
- Supersedes: the January timing of G14 and G15 (review-gate table); "2026-12-17: How the home
  is framed (G2)" for the room's size only. The old entry stays as history.

### 2026-12-20: A second wardrobe (G27)
- Asked: outfits for the dog with none yet: an options page for Dec 24 (the kind of piece: a
  bow by one ear, a kerchief over the upper back, or a knit; four seasonal colourways; whether
  to follow the seasons by default), drawn over engine renders with no paid generation until
  a direction is picked; the wearable piece right after the release.
- Options: Yes, options page now (recommended), Also a simple piece by Dec 24, After the
  release.
- Chosen: "Yes, options page now (Recommended)". From the owner's backlog message: "Give Remy
  ability to wear outfits as well similar to Loki, with his own seasonal set of clothing
  designs to start, give me some options to review." (item 8).
- Source: the owner's answers in the planning session of 2026-12-20 (chat), answer 23, and
  the owner's backlog message (item 8).
- Changes: queue item C1, for the first review batch: engine stills from the capture tool,
  with a code-built bow and kerchief drawn in a capture-only harness and the knit shown as a
  labelled flat sketch; no paid generation. The wearable piece follows the release
  (`docs/HANDOFF-3D.md`). Nothing is decided about the look yet; no switch until a piece is
  built.
- Supersedes: D25's single wardrobe (settled 2026-12-15; the row stays, with a note). The
  seasonal default (D20) stands.

### 2026-12-20: New 3D shapes and the asset lock (D35)
- Asked: lock both dog models, the blink lids, the sweater and the sofa byte-for-byte through
  the release; build new shapes in code wherever a simple shape reads well; low-poly Meshy
  placeholders only where a simple shape cannot do it; each with a stable item id.
- Options: Yes, code shapes first (recommended), Meshy for every new shape, Meshy for shop
  pieces only.
- Chosen: "Yes, code shapes first (Recommended)". From the owner's backlog message: "If
  necessary to save time and tokens lock all current 3d assets and direct any 3d assets
  generated moving forward to use low poly meshy placeholder models that can be textured and
  refined later with meshy."
- Source: the owner's answers in the planning session of 2026-12-20 (chat), answer 24, and
  the owner's backlog message.
- Changes: queue item F5: a committed lock list and a test for `public/dogs`, `public/props`,
  `public/decoders` and `public/audio`. New shapes are code-built with stable item ids. No
  paid generation is planned; if one is ever needed: a ledger entry and the owner's go-ahead
  first, one submission, existing balances. The post-release list and the placeholders to
  refine are in `docs/HANDOFF-3D.md`.
- Supersedes: none. D22 and D24 stand.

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
