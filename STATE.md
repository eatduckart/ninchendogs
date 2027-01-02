# State

The one live record of where ninchendogs stands. Newest entry first. When a step lands, add
a dated entry: what changed, checks run (by evidence class: automated, emulated, real
device), what was not checked, and the next action. Earlier entries stay as history.

## Goal

A game-ready build on the owner's phone by **2026-12-24** (D32), released as a switch-gated
train: `main` stays shippable, and the Care core already there (the home scene with both
dogs, petting, feeding and watering, hints, settings, dev mode, a guest save with export and
import, installable and offline) goes out with each of the 15 backlog items (D36) that the
owner has accepted on a phone by the freeze at noon Eastern on Dec 24. Release day is
guest-only (D33). Voice tricks, walks, contests, washing and keepsakes follow in January.
Until 2026-12-20 the goal was the Care core with Google sync by 2026-12-25 (D3, D25); the
entry of that date records the change.

## Entries

### 2027-01-02 · The small opening on the cheek is closed (G8) ([#194](https://github.com/eatduckart/ninchendogs/pull/194), `a7038e2`)

Both coats of the smaller dog are whole below the eye, so the sweater no longer shows through as a speck. One locked entry changes, with the owner's yes.

- Automated: the pack contract, a fingerprint over everything earlier, `verify`.
- Emulated: no speck in 8,989 pictures of play that had it in 408 before.
- Real device: not yet.

Log note: this is the entry from the description comment for head `fe6e271` (https://github.com/eatduckart/ninchendogs/pull/194#issuecomment-8300025054); the text at the top of the pull request was written for an earlier head. The owner's yes is on the inbox (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8300015678). The package's six stills passed the pre-screen on 2027-01-02 (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8308146701), and the merge followed half a minute later.

### 2027-01-02 · Come closer to a dog at a tap (G20) ([#196](https://github.com/eatduckart/ninchendogs/pull/196), `adf168f`)

`home.closeUp` is decided as `close-up`, for the January 3 release. Petting in the room stays in dev mode, and a stroke in the room works as before.

- **Automated** — Type check, lint, the full suite (4,184 passed, 2 skipped), and about 41 hours of robot play.
- **Emulated** — The browser specs in Chrome on three profiles, eleven night cases, and a visit at three screen sizes.
- **Real device** — Not recorded for this build.
- **Not checked** — Safari, and a long stay in the close view on a phone.

Log note: the entry is the one at the top of the pull request. Its last head, `7a765af`, brought one browser test up to date and changed no game code. [#197](https://github.com/eatduckart/ninchendogs/pull/197), open when this was logged, holds the review notes of this change.

### 2027-01-01 · Refresh works during a very first visit ([#185](https://github.com/eatduckart/ninchendogs/pull/185), `ca34793`)

Correction S41, approved by the owner. A page opened before there was a worker now loads the new version at one tap, after the save is confirmed. Other pages are unchanged.

- **Automated** — Type check, lint, the full suite.
- **Emulated** — Four first-visit cases passed in Chrome on the built bundles; the earlier update and offline cases before the last notes.
- **Real device** — Not yet.
- **Not checked** — Phones and Safari's engine.

### 2027-01-01 · Open the shop, arranging and the wider room for January 3 ([#184](https://github.com/eatduckart/ninchendogs/pull/184), `71fe53d`)

Items A7 to A10, D1 and D2. The four switches of the January set are decided on after the owner's phone answer. Earlier options stay in dev mode. A December save keeps every count and starts with 10 dollars. Going back to the first family release loses nothing.

- **Automated** — Type check, lint and the full suite passed (4,030 passed, 2 skipped).
- **Emulated** — The browser specs passed on three profiles in Chrome, and one save went through the three real builds, forward and back.
- **Real device** — The owner played the set in dev mode before this change.
- **Not checked** — This build on phones, Safari and hosted sign-in.

Log note: the pull request dated its own entry 2026-12-31, the day it was written; it merged on 2027-01-01, once the first family release (`a45b52d`) was on the family site. [#193](https://github.com/eatduckart/ninchendogs/pull/193) (`e2e0e01`), merged the same day, settles the small notes of both reviews of this change: the tests written for December's home name it as their room, the browser case for January allows for a dog playing by itself while the machine takes longer and looks for the placed piece on a visit without a network, and a few words in comments, the dev note and `docs/DESIGN.md` are brought up to date. Nothing changes for a player. It carried no entry of its own ("it belongs with the entry of pull request 184").

### 2027-01-01 · The close camera slows gently to a stop, behind `home.closeUp` (G20) ([#191](https://github.com/eatduckart/ninchendogs/pull/191), `12a7a84`)

The last of the camera's turn no longer finishes in one picture as it comes close or moves over to the other dog. Off: today's game.

- Automated: 4,154 tests; RECORDED unchanged.
- Real device: not yet.

Log note: [#192](https://github.com/eatduckart/ninchendogs/pull/192) (`8fd0679`), merged the same day, changes one line of this change's test, so that it also watches moving over to the other dog; no game code changes. It carried no entry of its own ("it belongs with the entry of pull request 191"). Its package, nine clips filmed at `12a7a84`, passed the pre-screen that day (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8284596214).

### 2027-01-01 · Small notes on the close view settled, behind `home.closeUp` (G20) ([#189](https://github.com/eatduckart/ninchendogs/pull/189), `2bd0985`)

A tap on the dog in view begins its stay again; the other dog stops making way once the visit is over; a second quick tap never moves over; the line about the way back stops its time while the page is hidden and is read out once per page load. Off: today's game.

- Automated: 4,147 tests; 25 sessions match `main` with the switch off; RECORDED unchanged.
- Real device: not yet.

### 2027-01-01 · A toy can be lifted as soon as the close view has gone (G20) ([#188](https://github.com/eatduckart/ninchendogs/pull/188), `5e74a57`)

After a close view (`home.closeUp`, still switched off) a toy can be lifted as soon as the close camera has gone, also while the room camera is still following the dogs. Before, a drag waited until the room camera was at rest. With a button throw on its way, the lift still waits until the room camera rests. The close camera takes about 1.3 s to go back (1.9 s at most in 60 made-up starts; a review's brisker walks gave up to about 2.3 s), and a toy cannot be lifted in that time.

- Automated: typecheck, lint and 4,144 tests; RECORDED unchanged.
- Emulated, real device: not yet.

Log note: the pull request carried no "State entry"; this one is written from its description.

### 2027-01-01 · A tap on a dog brings the camera close, behind `home.closeUp` (G20) ([#186](https://github.com/eatduckart/ninchendogs/pull/186), `25e1459`)

A tap comes closer to one dog for petting; a tap beside it, Back, Escape or the phone's way back returns. The dog keeps its eyes open under the hand, leans into it and wags softly after a while. Meals, water and throws come first, and the two dogs keep clear of each other. Off: `room` is today's game.

- Automated: 4,139 tests and the browser smoke test; 25 sessions match `main` with the switch off; RECORDED unchanged.
- Emulated: a walk through the built page on five screens; twelve clips and eight stills.
- Real device: not yet.
- Left open: the other dog can be in front for a moment (0.5 s or more in 25 of 480 visits, 0.9 s at most); a drag right after Back can wait for the room camera (its own small contract step comes next); Wardrobe beside Back and the new expressions come later.

Log note: the drag right after Back was settled the same day by #187 and #188, above and below.

### 2027-01-01 · Let the view say when the close camera has finished ([#187](https://github.com/eatduckart/ninchendogs/pull/187), `90c52fc`)

One optional line in the `GameView` contract (`src/engine/types.ts`): `closeViewDone?(): boolean`. It says whether the last frame drawn was the room's own view. Nothing read it at its merge, so play was the same; #188 uses it. Implementers and test fakes updated in the same pull request.

- Automated: typecheck, lint and the full suite; RECORDED unchanged.
- Emulated, real device: nothing to see.

Log note: the pull request carried no "State entry"; this one is written from its description.

### 2026-12-31 · Keep the title and the room controls dark when a browser darkens pages ([#183](https://github.com/eatduckart/ninchendogs/pull/183), `a45b52d`)

The title, Settings and Care keep their dark ink in a phone browser that darkens pages by itself. The page is always drawn in its light colours and now says so in a way such a browser respects (`color-scheme: only light`, in the style sheet and in a `meta` line for the first paint). The colours themselves do not change. A correction, on at merge, approved by the owner on 2026-12-31 (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8270085219, point 2). It changes nothing about a dog.

- Automated: typecheck and lint; 381 tests of `src/design`, `src/ui` and `src/config`; the new case on the built bundle in installed Chrome at the phone, iPhone and desktop sizes.
- Emulated: the test address and the family site with automatic darkening on, before and with the rule added.
- Real device: the owner saw the pull request's preview on the phone and browser where the title had been white: "Yes, they look right" (https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8270548092).

Log note: the pull request carried no "State entry"; this one is written from its description and the inbox.

### 2026-12-31 · Call the shop's balance dollars ([#182](https://github.com/eatduckart/ninchendogs/pull/182), `c72e4d6`)

Item D1, G14. The balance, prices and question say dollars in words, and one line says they come from caring for the dogs. Both switches stay off.

- **Automated** — Type check, lint and the full suite passed (4,000 passed, 2 skipped).
- **Emulated** — The shop and arranging checks passed on the built bundle in Chrome at phone and desktop size.
- **Real device** — Not yet.
- **Not checked** — Physical phones, Safari and a screen reader.

### 2026-12-31 · Settle the review notes on the wider room, switched off ([#180](https://github.com/eatduckart/ninchendogs/pull/180), `fb999c7`)

**The wider room (A7, G15), notes from its reviews.** Still switched off.
- A dragged toy lands where the player let go: a low lob into view is taken only when it lands at most 30 cm further off than the clear flight.
- On screens wider than tall the wider room keeps 3% more floor below the dogs. 1,200 runs of corner tosses keep their feet above the line.
- Automated: typecheck, lint, 3,988 tests; 25 sessions of today's room as on `main`; 1,000 pairs of robot sessions with everything on.
- Not settled: two readings just over one robot rule's limit in the wider room (seeds 70249 and 70773, a gesture waiting its turn), and one long wait of both dogs by the water (seed 70178).
- Emulated: none. Real device: none.
- For January: the room's answers as layout fields, in a contract pull request of its own.

### 2026-12-31 · Keep the January set steady on release day, and wait for the save before a reload ([#181](https://github.com/eatduckart/ninchendogs/pull/181), `83751bc`)

**Notes of the January set (G14, G15).** Trying the set, going back to today and entering dev mode wait for the save before the game loads again, and the tests hold on the day the four switches are decided.
- Automated: typecheck, lint, 3,995 tests, Playwright on the built bundle.
- Real device: none.

### 2026-12-31 · Try the January set with one tap in dev mode ([#179](https://github.com/eatduckart/ninchendogs/pull/179), `38ab0a4`)

**One tap for the January set (G14, G15).** Dev mode's Gates tab turns the wallet, the shop, arranging and the wider room on together, and "Back to today" off again, with everything earned, bought and placed kept. The robot player and the night play the same set as `jan3`.
- Automated: typecheck, lint, 3,982 tests, Playwright on the built bundle.
- Real device: none. Hold A116, point 3, stands.

Log note: the hold stood when this entry was written. The clip of the named run passed the pre-screen before the merge, and the condition of A116, point 3, is recorded as met in `docs/DECISIONS.md` (G15).

### 2026-12-31 · Offer the home 30 cm wider on each side, switched off ([#178](https://github.com/eatduckart/ninchendogs/pull/178), `f1dd14f`)

**The wider room (A7, G15), switched off.** The home can be 30 cm wider on each side behind `home.room`; with `today` every step and camera number is as before.
- Automated: typecheck, lint and 3,978 tests; 600 robot sessions in the wider room, and 600 more with everything on and pieces placed, keep every rule.
- Emulated: pairs of stills and clips at 390 x 844 and 884 x 1104, day and evening.
- Real device: none.
- Not settled: on a 1280 x 800 screen, 2 of 120 runs of nothing but corner tosses take a dog's feet up to 3.5 px past the line kept for them (seeds 61 and 112).
- Not checked: phones, reduced motion in a browser.

### 2026-12-31 · Keep a dog's feet above the caption line on wide screens ([#176](https://github.com/eatduckart/ninchendogs/pull/176), `9683175`)

When a dog heads for the front edge on a screen wider than tall, the follow view starts back sooner and keeps a little more floor below the dogs (a correction to the follow camera, on at merge). Phones and the unfolded screen keep the same view.

- Automated: 0 of 280 corner-toss runs over the line on three wide sizes, where 104 were. A wide screen joins the flying-toy checks.
- Emulated: five before and after pairs in headless Chrome.
- Real device: not yet.
- Left open: in the wider room 2 of 120 runs still pass the line by up to 0.004; a dog's feet can still come into the caption line for a moment, more so in windows lower than about 770 px; on phones a dog can graze a side edge for 0.1 to 0.2 s after corner tosses, in about 1 run in 20.

### 2026-12-31 · Offer a place for a piece only where a dog can still walk by ([#177](https://github.com/eatduckart/ninchendogs/pull/177), `d7322d1`)

With `home.arrange` on, a place for a piece is offered only if one dog can still walk by behind another that stands at a bowl. With it off, nothing changes. On `main` no square goes away in the usual room; in the wider room one square beside the second bed is no longer offered.

- Automated: three new tests in `src/scenes/home/arrangement.test.ts`; typecheck, lint on the two changed files, and 3,884 tests passed with 2 skipped. Robot readings on the wider room's branch, stands facing away over 6 s in 60 sessions a square: 33 with a box on that square, 2 to 6 on the others; after the rule, 500 fresh pairs read 43 in the usual room and 44 in the wider one.
- Emulated: nothing for this change; it takes a square away and draws nothing.
- Real device: nothing.
- Not checked: the usual room's long stands are as before; what a dog does between two pieces away from the bowls was read only through those sessions.

Log note: this pull request has no "State entry" heading, so the entry is put together from its description.

### 2026-12-31 · Arrange the room in the running game, behind its switch ([#173](https://github.com/eatduckart/ninchendogs/pull/173), `1db1417`)

**Arranging the room (D2, G15), switched off.** A piece can be placed, turned, put away and brought out in the running game behind `home.arrange`, and the save keeps the arrangement.
- A piece just bought comes to hand as the shop closes. The Care drawer keeps one row with Room and Shop.
- Automated: typecheck, lint, 3,881 tests, Playwright on the built bundle; robot rules hold across live changes of the floor plan.
- Emulated: buy, place and reload at three sizes; every step at six sizes from 320 x 568 to 1280 x 800, night and enlarged text in headless Chrome, with touch and with the keyboard alone.
- Real device: none.
- Emulated too: clips of opening, placing, turning, a piece in use, putting away and play around two pieces, passed by the pre-screen at `3cc6aeb`. One of the eight no longer matches and is kept off any page.
- Not checked: phones, screen readers, forced colours. Hold A116, point 3, stands.

### 2026-12-31 · Keep the ordinary view for a toss, and throw a dragged toy at once ([#172](https://github.com/eatduckart/ninchendogs/pull/172), `e0baf32`)

The camera no longer eases out to the whole floor while a toy is chosen, dragged or thrown (the owner, on at merge). A released drag goes with the next step, where it took 42 to 149 frames in the middle and 207 at most; the Toy button waits for the camera to rest, 0.47 s at most. The held view gives way when a dog reaches the edge, so both dogs stay in the picture.

- Automated: a delay pin at 60 and 120 Hz, button and drag runs in the follow view; the tests that described the wider view changed with it.
- Emulated: the game itself in headless Chrome, before and after pairs at 390 x 844 and 884 x 1104.
- Real device: not yet.
- Known cost: throws land farther from the aim, and a drag finds no clear way in up to 7% of throws and the button in 15 to 21%. The rule for a throw with no clear spot is with the owner.
- Left open: taking out the unused easing in the camera and the two contract files.

### 2026-12-31 · Builder questions Claude answered (6:40 pm on Dec 26 to 11:23 pm on Dec 29 Eastern)

Copied from the inbox issue: each `ANSWER ... by=claude` posted since the previous log pull
request (#167) was put together, from 6:40 pm Eastern on Dec 26 through 11:23 pm Eastern on Dec 29 (12 answers).
Passed on to the owner (`to=owner`): none. Carried `correction=approved`: none. Carried `after=3h`: none. Three owner notes were posted in this time: `lane-A-night-1`, `usage-2026-12-30` and `second-pr160-rule-58dc4bd`; the owner answered the third on 2026-12-31 (`docs/DECISIONS.md`). The owner's pause of 2026-12-29 and the line that ended it for Claude on 2026-12-31 are in `docs/DECISIONS.md` too. No builder question has been asked since the pause.

- Lane C · C79 (follows january-local-start) · whether two short browser checks of the approved caption wording may run on the shared PC beside two long measurements · option 1: run them now, one browser at a time, as a disposable guest, only while the two scripts count steps and the load stays under about 60% with 4 GB free; reported as emulated; `captions.variety` stays undecided · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8106580009)
- Lane A · A230 (follows A229) · a first section 8 reading in ordinary play on unchanged dddc291: just after a meal one dog's head is outside its head space for 10 to 11 steps and crosses the other dog's leg, in two scripted sessions · option 1: the ordinary-play cases go to Lane S (A230-S) and A2 keeps its A15 hold; the cause first, then a test; no correction is approved, no try and no captures · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8111774393)
- Lane S · A230-S (follows A230) · the same, for Lane S · find the cause of the two crossings by reading and a local test only, after #160 and S36; a lead about the kept head space as the meal ends is to be confirmed or ruled out; ask on the inbox before any change · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8111774623)
- Lane A · A231 (follows A204) · four readings over their ceilings in one scheduled night run on 38b6187 · option 1: Lane S takes the readings (A231-S) and Lane A keeps the two water cases for the A207 comparison after #160; a stopped night run is not a deploy run and does not hold merges; no rerun, and no change to limits or switches · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8207943374)
- Lane S · A231-S (follows A231) · the same, for Lane S · add the night readings of four runs to A204-S, reading only: waits against 3.6 s, stands turned away against 135 s, a toy held against 65 s and a toy in the air against 7 s; a test and a question first if one shows on `today`; no ceiling, game change or rerun · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8207943703)
- Lane A · A232 (follows A203) · the two Chromium drink-reload cases ran out of time again on b9632b7 · no local check is needed: the next scheduled run on the same commit passed all 24 and kept 1 of 1 for both drinks; the 20 min limit, waits and checks stay; a lower count comes to the inbox at once · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8207944024)
- Lane C · C80 (follows C79) · whether the review page of 2026-12-26 pm holds a saved G29 phone answer · option 1, done: the page was read and holds none; the card stays open and `captions.variety` stays undecided; a later answer is picked up by the page run · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8207944340)
- Lane B · B91 (follows B89) · whether the G30 look card has an answer, and whether its phone step needs S36 first · option 1: the usual order, and the phone step does not wait for S36; the page holds no saved G30 answer, so nothing starts; `home.roomWag` stays undecided on `today` · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8207944615)
- Lane B · B92 (follows B90) · the first step of D1 after #166 merged · option 1: a small contract pull request first, on its own: an optional shop reading on the HUD and one action that declines without touching a save; both reviews, no PRESCREEN line; ask again before wiring · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8209202129)
- Lane A · A233 (follows B92) · which lane builds the B92 contract · option 2: it stays with Lane B; Lane A keeps the contract queue clear and opens no contract that shares a file with it · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8209243535)
- Lane A · A234 (follows A224) · a note of the primary review of #166, not blocking: with earning on, a copy joined while the save opens can start a stroke interval late · option 1: one private, read-only check on unchanged c6bb381 in disposable guests, earning on and off; no fix is approved; `economy.wallet` stays off · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8209326885)
- Lane B · B93 (follows B92) · what may go into the next D1 step once #168 merges · neither option starts: the owner's pause of 2026-12-29 came just after the question and names B93 as waiting; only #168 is finished; the question comes back under a new id once the owner says continue · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8209778805)

### 2026-12-31 · Leave a Pet key behind with the home it was pressed in ([#170](https://github.com/eatduckart/ninchendogs/pull/170), `9d720a7`)

A Pet key pressed just before a change of who is home no longer ends a hand's stroke in the new home (S36, on at merge). Before, the contact was cut for 1 to 4 steps with a moving hand, and the stroke counted twice.

- Automated: five new shell tests, two key times among them; three earlier expectations of #161 updated.
- Emulated: the game itself in headless Chrome at 390 x 844, one before and after pair for each dog. A dog under a resting hand walked 41 to 44 cm on before; now it stays until the hand lifts.
- Real device: not yet.
- Not checked: a real touch, sound, the preview, how often it happens in play.

### 2026-12-31 · Turn past a close toy rather than stand with its back turned ([#160](https://github.com/eatduckart/ninchendogs/pull/160), `1157c99`)

**Turning past a close toy.** A dog standing with its back to the viewer, its turn held by a toy close by, turns round past it and ends clear of it. Automated: over 120 sessions, stands over 3.5 s 180 to 97, over 6 s 52 to 10; time over any toy 2,680 to 2,477 s. Emulated: fourteen clips screened by their maker; the independent pre-screen is on the inbox. Real device: not yet.

### 2026-12-31 · Share one name for a piece and its copy ([#174](https://github.com/eatduckart/ninchendogs/pull/174), `8f308ce`)

None needed: the feature's own entry in #173 covers it.

### 2026-12-31 · Open the shop from Care and keep each piece bought, behind its switches ([#169](https://github.com/eatduckart/ninchendogs/pull/169), `7d87742`)

Item D1. With `economy.wallet` and `economy.shop` on, Shop comes last in the Care drawer. Each confirmed purchase adds one piece and its price to the save. A change of visit needs a fresh question and press. The storage line waits until the device holds the piece and shows only in the visit it was bought in. Both switches stay off.

- **Automated** — Type check, lint and the full suite passed (3,619 passed, 2 skipped).
- **Emulated** — The new shop checks passed on the built bundle in Chrome at phone and desktop size, with the layout measured from 320 to 884 wide at ordinary and double text size.
- **Real device** — Not yet.
- **Not checked** — Physical phones, Safari, a screen reader and signed-in sync between two devices.

### 2026-12-31 · Describe arranging the room in the shared types ([#171](https://github.com/eatduckart/ninchendogs/pull/171), `83cb2e8`)

**The shared shapes for arranging the room.** `HudModel.canArrange` and `arranging`, `GameActions.arrange` and three optional view calls. Nothing answers yet; `home.arrange` stays off. Automated: typecheck, lint and 382 related tests.

### 2026-12-29 · Add a shop visit and a single offer to the UI contract ([#168](https://github.com/eatduckart/ninchendogs/pull/168), `2859b09`)

Lane B · D1 shop contract · `c9c791b`. The HUD can keep or clear a visit's shop reading. The offer describes one piece at the price and count shown. Both action implementations decline it without changing a save. The shop is still disconnected and both G14 switches are off.

**Automated.** Typecheck, lint, the production build and git diff --check passed. All 178 focused tests passed. The complete local suite passed 3,522 tests across 201 files, with three skips. [CI](https://github.com/eatduckart/ninchendogs/actions/runs/52677725604) passed on `c9c791b`, including the rules emulator, phone, iPhone-sized and desktop smoke tests, `verify` and `preview`.

**Emulated.** In Chrome 159, walked the hosted preview `710e520` and local production build `c9c791b` at 390 × 844, 340 × 780, 360 × 780 with reduced motion, 884 × 1104 and 1280 × 800. The preview merge of `c6bb381` and `c9c791b` has the same git tree as this head. Settings showed each build label, Guest play on the preview and the local sign-in notice on localhost. No Google sign-in button. Checked return focus through Settings, Care and Toy, all four toy buttons, both keyboard Pet actions, 44 px targets, horizontal fit and reload. The shop stayed absent. No console or page errors.

**Real device.** Not yet.

**Not checked.** Purchases, arranging, installed apps and phones. The sheet waits under B93.

### 2026-12-29 · Count player care in the shared wallet behind its switch ([#166](https://github.com/eatduckart/ninchendogs/pull/166), `c6bb381`)

A10 for G14. A home earns one provisional credit per completed player action, with a 20-second active-play interval for each dog's strokes. `economy.wallet` stays off. The sample is confined to the sandbox. A complete read is needed for a balance or purchase. A requested import brings its payments. The reader must reach the family first by owner approval.

- **Automated** — CI verify, preview, typecheck, lint, build, 3,517 unit tests and 102 emulator checks passed. Three opt-in skips. The two review cases now give 8 and 2 in both slots. The different-dog controls give 9.
- **Emulated** — Preview `f857a5f` in Chrome at 390, 340, 360, 884 and 1280 wide and in WebKit at 390. Both engines agreed after two-tab reload and sandbox reset. The 1,008 storage cases and 18 offline round trips passed. The earlier WebKit observation in A225 remains unexplained.
- **Real device** — No new result.
- **Not checked** — Owner phones, installed apps, hosted rules or sign-in, shop integration, final amounts and family release.

### 2026-12-26 · Builder questions Claude answered (8:48 am to 5:18 pm Eastern)

Copied from the inbox issue: each `ANSWER ... by=claude` posted since the previous log pull
request (#164) was put together, from 8:48 am through 5:18 pm Eastern on Dec 26 (27 answers).
Passed on to the owner (`to=owner`): none. Carried `correction=approved`: none. Carried `after=3h`: none. Two owner notes from the review tasks were posted in this time, `review-pr160-rounds` and `review-pr166-rounds`; the answers B88 to B90 below treat #160 and #166 as set aside for the owner.

- Lane B · B86 (follows B85) · how to order the private G30 runs as `main` moves, with #163 merged and the writer coming · option 1: draw the unchanged local head first, with its own two B80 proofs, then all 14 `main` references; look at the writer and #160 before starting them and pin to that merge or a later commit; fresh readings and references if the writer merges once they have started; if #160 merges, bring `main` in and follow B79, point 2; everything stays held back · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8094565426)
- Lane A · A213 (follows A155) · a note from the primary review of #165: at 80dc171 a visit whose first device read was interrupted can show the provisional balance and take a purchase · option 1: no balance and no new purchase until the visit has read its own complete record; the read counts as complete only once `acceptStored` finishes; `resumeGuest` withholds again until the next complete read; a sandbox begun while storage is unavailable stays held until a reset; tests first; A38 and A159 stand for credits · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8095875422)
- Lane A · A214 (follows A153) · a requested import during a capacity hold that fits the accepted visit, but not the join with the copy on display · option 2: keep declining the file whole, as A144 and A212 have it; taking it could make shown Care counts go down, which A79, point 4 avoids; today's message stays true; pinned with tests and no behaviour change · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8095875762)
- Lane A · A215 (follows A214) · a visit edit during a capacity hold that adds nothing to the copy on display (a hint already shown, or Care for a new roster entry on a full record) is not queued · option 2: keep it as it is and name the limit in the body; play cannot reach either case today; pinned with tests that ordinary Care still counts, a retry with room stores it once and both originals stay whole · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8095912475)
- Lane A · A216 (follows A213) · a possible first 8.8 flag with earning switched on only: after A213, ten timing cases of the wallet (item A10) give a stroke at 1,200 active steps no credit · option 1: in item A10 only, credits get their own check, while the balance and purchases keep A213's; care may earn under A38 after 20 s of active play while storage is simply unavailable; none in a separate visit, a held sandbox, a newer record or a capacity hold (A159); each credit joins once at the first complete read · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8096237864)
- Lane A · A217 (follows A216) · a separate first 8.8 flag in a private trial of the switched-on wallet: after a capacity hold on the first retry, the same care ends one credit higher than it should · option 1: tests first, then keep the later of the two steps when the interval is seeded, in item A10 only; the case gives 11, not 12; amounts, limits, earlier assertions and care counts stay unchanged · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8096744126)
- Lane A · A218 (follows A153) · three notes from the primary review of #165 at 78004e4 about a capacity hold: cleared storage before a retry, a retry that finds a different guest, and a late edit · option 1, tests first, inside #165 only: a retry after cleared storage sends this guest's own complete record and never the copy on display; a different guest is not adopted, with a comment and a test; for a late edit A79, point 4 applies and the whole copy on screen is kept; the balance stays "not ready" and sync stays held · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8096892222)
- Lane A · A219 (follows A216) · a first 8.8 issue in the private wallet integration over #165 at 1aadf21: care that arrives while an ordinary retry is opening ends at 8 earned, where the same care after the retry ends at 10 · option 1: in item A10 only, tests first, eligible actions wait on every reopening, as on the first read; the active clock and each dog's later step are kept (A217); each credit joins once, after any number of retries; the 16 cases give 10 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8097535114)
- Lane A · A220 (follows A219) · the same shortfall when a connected guest returns with unsaved edits: the return has no opening status, so care in that window ends at 8, not 10 · option 1: in item A10 only, tests first, a pending guest return waits as in A219 until its complete read; the wait ends on the balance, not on the status; `observed` stays at the view from before the return · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8097707817)
- Lane B · B87 (follows B86) · #166 (item A10, a draft) and #161 add imports at the same place in `src/shell/game.ts`: which takes the shared lines first · option 1: #166 first, then item D1, then G30; the running private proof may finish, and no `main` references start; once #166 is on `main`, G30 pauses and D1's first step is asked under a new id; `main` then comes into #161 as a new head; #161 stays a draft, held back · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8098576391)
- Lane A · A221 (follows A220) · three stroke-credit cases that the primary review of #166 at d238cf8 found by reading, all with the wallet on · option 1, tests first, inside #166 only: a fourth case from the review's point 2 is added (a guest returning while storage is still unavailable); the expected totals are 9, both credits, and 9; only what this visit queued itself is set aside, and a real tie still defers (A52); A38's wait ends at the complete read; switched off, saves and writes stay identical · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8099210750)
- Lane C · C78 (follows C77) · whether S35 allows a dog to stand still over a toy for 15.82 s while it looks for a way off, seen on #160 at 9394e23 · option 1: hold #160 at 9394e23, and Lane S corrects this before merge; S35 allows only a brief pass, however seldom this comes up; no lane merges that head, and round 4 is not screened; a longer wait would need the owner's word, asked only if Lane S finds no brief way · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8099315081)
- Lane S · C78-S (follows C78) · the same, for Lane S · correct #160 once more before it merges; `close-toy` round 4 is withdrawn with 9394e23; test first on Lane C's scene with both dogs and on the tighter scenes; aim for the 2.5 s the tests already ask for; no bound or existing test loosens, and a longer wait is the owner's to allow; then the readings again, fresh clips, `verify`, both reviews and a new `PRESCREEN` line · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8099315353)
- Lane A · C78-A (follows C78) · the same, for Lane A · do not merge #160 at 9394e23, even with green reviews or a `PRESCREEN` pass line for that head: Lane S corrects it first (C78-S); a later head may merge under the full merge rule with its own pass line; nothing else of Lane A's waits for this · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8099315586)
- Lane B · C78-B (follows C78) · the same, for Lane B · do not merge #160 at 9394e23, even with green reviews or a `PRESCREEN` pass line for that head: Lane S corrects it first (C78-S); a later head may merge under the full merge rule with its own pass line; nothing else of Lane B's waits for this · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8099315834)
- Lane A · A222 (follows A221) · a timing question from the second review of #166: whether a visit that already holds its complete guest record keeps earning through a later storage interruption · option 1, inside #166, tests first: yes, through an ordinary interruption; a balance that shows while storage is unavailable means the record is complete, and only then is the 1,200-step wait skipped; a first opening or a returning guest waits as in A38 until its complete read; A159's holds stand · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8099510290)
- Lane A · A223 (follows A222) · three new shared-interval cases with earning on, from the primary review of #166 at c84468d · option 1, tests first, inside #166, after the second review: the expected totals are 9, 1 and 1; the read is used only to withhold credit; `observed` stands in when `base` is null, for the same guest only; a different guest starts afresh; a third `changes` from one reviewer stops #166 for the owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8100780673)
- Lane A · A224 (follows A223) · two adjacent orders that need a decision before a new head of #166: a stroke during Try again after another tab earned, and a file loaded during opening · option 1, in the same revision, tests first: 8 and 9; the interrupted read is compared with the incoming record as well as seeding; only what the file itself adds can start an interval, from the step it was loaded; holds, separate visits and newer records follow A159 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8101035187)
- Lane A · A225 (follows A224) · whether one clear repeat is enough before #166 goes ready, after a single offline navigation stop seen in private WebKit tabs across two updates · option 1, privately, as in A101 and A102, with #166 a draft meanwhile: run the exact order five times each on three pairs of builds, recording the worker state, caches and both records; any repeat of the stop or any difference is asked on the inbox with the figures; all clear, it goes in the body as unsettled and emulated only · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8101888724)
- Lane B · B88 (follows B87) · with #166 at `review/primary` error and #160 set aside, both waiting for the owner, whether Lane B has independent work · option 1: resume G30 alone, privately, in place of B87's order for that time only; `main` references pinned to dddc291, with the same local head 46ea851; stop and return to B87 if the owner lets #166 continue; ask before pushing to #161, which stays a draft, held back · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8102463435)
- Lane A · A226 (follows S28-A) · whether to establish the ordinary-play reading of S28-A on unchanged `main` while #166 and #160 wait · option 1: measure on dddc291, privately, and post the figures before any further step; add scripted and robot numbers 1 to 16 in full and report the two sets apart; draw every step; measure front and rear in walk, trot, idle, sit and lie, as item A2 asks first · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8102463766)
- Lane A · A227 (follows A226) · what exactly the "scripted person" input of S28 is · option 1: reuse Lane S's own untracked script from its scratch folder, copied and never edited; the scripted and robot inputs, the depth measure and the joining of short gaps are spelled out in the answer · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8102652974)
- Lane A · A228 (follows A227) · which numbers lead, now that the game draws every actor through `poseSteadier` while S28's stage used the raw step pose · option 1: both readings, kept apart; the second, which feeds today's drawing rule, leads for what is drawn today, and the first is only for comparing with S28; the unchanged scripts stay byte-identical for the b7db562 controls · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8102727385)
- Lane A · A229 (follows A226) · one unexpected number on unchanged dddc291: in a private set-up pose, one pack lying down with a side look has a head vertex 17.21 mm outside its head space · option 1: check it read-only and carry on with the controls and measurements; not a section 8 flag yet (one dog, a set-up pose, nothing touching); tell apart the target, the timing and the vertices; say whether ordinary play can reach it, and list each excess over 15 mm in the sessions · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8102744674)
- Lane B · B89 (follows B88) · the private G30 comparisons of 46ea851 against dddc291 are complete: whether to push that head to draft #161, and whether it may merge while both holds stand · option 1: push 46ea851 unchanged, and yes, it may merge under the usual rule; the `PRESCREEN` line holds the owner's page, not the merge; orders are set for #166 being let go on or merged, and for #160 merging first (B79, point 2, repeated before the owner's page if #161 is already in); `home.roomWag` stays undecided · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8103762905)
- Lane A · B89-A (follows B89) · the same, for Lane A · only once the owner lets #166 go on: if #161 is on `main` by then, bring `main` into #166 with the next head, keeping both sets of imports in `src/shell/game.ts`; that is a new head, with `verify` and both reviews again; until the owner answers `review-pr166-rounds`, #166 stays as it is · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8103763270)
- Lane B · B90 (follows B89) · whether one independent check of the existing shop sheet props is useful while #166 and #160 wait · option 1: run it in an ignored harness on the unmounted sheet at 24f5c3e with test data only, without and with a fresh key per visit; report which cases the key covers and what else a visit needs; no tracked edits, mount, captures, push or page · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8104655875)

### 2026-12-26 · Add an optional small wag after a long, slow pet in the room ([#161](https://github.com/eatduckart/ninchendogs/pull/161), `7d3392f`)

Lane B · G30 room response · `46ea851`. A confirmed long, slow room stroke can add a small wag behind `home.roomWag`, provisional `today`. A new stroke lets an existing response ease out and counts its own time. Ambiguous contacts after a change of group stay quiet. In the standing sample, 23 of 165 long, slow strokes per input produced added motion. The four seated examples changed at most six source pixels per frame. Both reviews and the separate motion pre-screen cleared 46ea851. The switch remains undecided.

**Automated.** On the branch, 3,027 tests passed in 197 files with three skips. Type checking, lint and build passed. Hosted verify passed with 3,277 unit tests and three skips on the combined preview build.

**Emulated.** Hosted preview 260f5ab passed at 390, 340, 360, 884 and 1280 wide, including both Pet keys and switching on, reloading and restoring G30. Fourteen matched pairs were checked separately in Balanced graphics at phone size with the clock running.

**Real device.** Not yet.

**Not checked.** Owner review, physical phones and release acceptance.

*Log note: G30 motion round 2. The independent pre-screen [passed](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8104556631) 46ea851 on all 28 clips. Two standing pairs went to the owner on the review page of 2026-12-26 pm as a look card; `home.roomWag` stays `today`, and its phone card follows only once the look is approved. It merged under the inbox answer B89 while #160 and #166 were set aside for the owner. B89, point 5 asks for fresh checks before a page if #160 merges first; #160 had not merged when the page was posted.*

### 2026-12-26 · Keep Care and wallet progress together across both save formats ([#165](https://github.com/eatduckart/ninchendogs/pull/165), `dddc291`)

A9 writer. Care alone stays in shape 1. Files and device records support earned and owned totals and one whole arrangement. A browser that never completes a device read has no wallet figure. A late edit that needs more room keeps the visit out of sync. Care continues. A retry after clearing storage uses only the prior complete record of this guest and its accepted edits. A pending return holds the sandbox until a reset after recovery. The reader is still first in the family release order.

- **Automated** — [CI verify](https://github.com/eatduckart/ninchendogs/actions/runs/51972489654/job/160695996123) and the preview passed. Local typecheck, lint, build, 3,178 unit tests and 102 rules emulator cases passed. Three opt-in cases skipped. Seven round trips and 112 ordinary save and export checkpoints matched each reader.
- **Emulated** — The built Chrome suite passed 43 checks with 20 profile skips. Both browsers passed the local save cases and the five-tab check across four versions. Preview `0512a88` passed at all five sizes in Chrome and at 390 × 844 in WebKit.
- **Real device** — Not yet.
- **Not checked** — Physical phones, hosted sign-in, hosted rules or a family release.

*Log note: item A9, the writer. By its description `economy.wallet`, `economy.shop` and `home.arrange` stay off (G14 and G15), and the family site needs the reader first, by a separate owner decision. It merged on its third head, 1aadf21: both reviews asked for changes on 80dc171, the primary once more on 78004e4, and both passed 1aadf21. The inbox answers A213, A214, A215 and A218 in the entry above belong to those rounds.*

### 2026-12-26 · Builder questions Claude answered (8:23 pm on Dec 24 to 8:11 am on Dec 26 Eastern)

Copied from the inbox issue: each `ANSWER ... by=claude` posted since the previous log pull
request (#152) was put together, from 8:23 pm Eastern on Dec 24 through 8:11 am Eastern on Dec 26 (45 answers).
Passed on to the owner (`to=owner`): C67, which the owner answered the same evening (`docs/DECISIONS.md`, 2026-12-24). C66, passed on in the entry of Dec 24 below, was looked at again after three hours (`WAITS`: it stays with the owner) and answered by the owner at 8:12 pm Eastern that day (`docs/DECISIONS.md`, 2026-12-24). Carried `correction=approved`: S36, A210. Carried `after=3h`: none.

- Lane C · C67 (follows C49) · how the four-lamp option goes on for Jan 3 now that the release is confirmed: a pause, or one fresh stills study with wider light from the same four wall lamps · option 1, `to=owner`: the owner decides, with a pause through Jan 3 suggested, as the gradual light is approved and live; it does not go ahead by itself after 3 hours; meanwhile no lamp study, stills, films or page, C56 stands, and G29 waits for the first deploy run of #154 to reach the test address · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8052057859)
- Lane C · C68 (follows C66) · who takes the next step after the first deploy run of #154 (merged at 44bfe1c as 91db2be) stopped on one timing check, 0.2004 ms a step against 0.2 ms · option 2: Lane C retries only the stopped jobs of run 51700594853, once, with test, bound and build unchanged; if green, one `NOTE lane=C item=release` with the test address ends the hold and G29 may go on; if it stops again there is no third try, and Lane A prepares a forward fix and asks before merging · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8052251140)
- Lane A · C68-A (follows C68) · the same, for Lane A · leave the retry of deploy run 51700594853 to Lane C; nothing to fix now, and nothing merges until that run is green; if the retry stops too, prepare one small forward fix for the timing check with the 0.2 ms bound unchanged, and ask before it merges; no release line is needed any more, as the owner confirmed c0489fe · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8052251436)
- Lane C · C69 (follows C14) · a first 8.6 watchlist match, on a line already in the game: the particle "out" in the unchanged belly-rub caption at `en.ts:106` · option 1: keep today's line word for word among the choices and record the match in `SCREENING.md` under 8.6 as an existing line, never as "no matches"; run the scan and the strings lint with each dog's name filled in too; a new line that matches is reworded; changing today's line would be the owner's; all text stays held · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8052383723)
- Lane S · S34 (follows C68-A) · whether Lane S may open its ready forward fix for the timing check, `claude/step-timing` (73c7d52), which C68-A gave to Lane A · option 1: Lane S opens it now as the one forward fix, kept to the one test file with no game code and the 0.2 ms bound unchanged, saying plainly that the reading is taken differently; an awake Codex lane may merge it once `verify` and both reviews are green on 73c7d52; its own green deploy run at the test address ends the hold · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8052703663)
- Lane A · S34-A (follows S34) · the same, for Lane A · Lane S opens the forward fix, so Lane A need not prepare one, which replaces point 2 of C68-A; say so before it merges if one is already begun, and open no second one; Lane A or any awake Codex lane may merge it once `verify` and both reviews are green, then watch its deploy run and note when it reaches the test address, which ends the hold · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8052703919)
- Lane C · C70 (follows A200) · who checks an earlier stand of about 3.7 s facing away in candidate 08, noted by the pre-screen that passed #142 (merged at 3a8fa74 as 644133e for the test site) · option 1: Lane S reads its own recorded session on each side of #142 (C70-S); #142 stays on the test site; if today's game stands as long, the case joins the January correction (A200); if #142 brings it, it is put right and screened before any family release; the bound of 110 degrees for 3.5 s stays · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8054520763)
- Lane S · C70-S (follows C70) · the same, for Lane S · reading only: replay the recorded session at 3a8fa74 and give the steps where the dog goes beyond 110 degrees to `viewerPoint` and comes back, the largest angle, and which steps count under the facing ruling (G4); carry the state into 245491e, `main` before #142, for the same figures; over 3.5 s on both sides joins A200, only with #142 is said at once; no new capture · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8054521049)
- Lane C · C71 (follows C62) · whether #156 at 14f6c85 needs a fresh text pass before the page, after the second review's points on two action words and four glance forms · option 1: one fresh text-only round, tests first: reword `en.ts` 139 and 162 to the plain action, and 147, 148, 149 and 152 to say only that the look is toward the player; read the new forms aloud once with each name filled in; #156 does not merge at 14f6c85, and round 2 stays private · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8054560396)
- Lane C · C72 (follows C71) · how to record the reading for second meanings asked for in C71, point 3, for a private text package with no audio · option 1: Lane C's own reading on the same machine, each sentence in full and up to each natural pause, with names, toys and foods filled in; findings go by group in `SCREENING.md`; it is called a reading of the text, with live speech and device screen readers under "Not checked"; no separate reviewer is needed first · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8054617323)
- Lane C · C73 (follows C71) · on #156, the varied wording stays in the active view until a reload after developer mode is turned off · option 2: keep the per-view behaviour, the same as the other switches; D7 is met, since a fresh load reads today's wording and a guest who never enters developer mode always has it; say it plainly in the description and add a reload note to the checklist row; whether every switch should follow at once is separate work after Jan 3 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8054617604)
- Lane C · C74 (follows C71) · whether the reviewers' notes on #156 at 1e18516 call for another round: three Care forms that suggest a brief look, two toy forms, and petting lines cut off before the last noun · option 2: one more text-only round before it merges or goes on a page: remove the length of time from the look forms or drop them, say only that the toy is set down, name the touch before the body part; #156 returns to draft; afterwards matters of taste go to the owner's read · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8055619671)
- Lane C · C75 (follows C74) · whether C62 point 6 applies to #156 at 16de932, where five of 336 Care readings had no camera target on screen, so the new phrases could describe a look the player never sees · option 1: keep only today's Care line and vary the other eight moments; tests first; remove the four forms and `looksAtPlayer`; no change to the gaze, its 60-degree limit, the camera or today's words; fresh text package and paired readings; #156 stays in draft and does not merge at 16de932 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8056473379)
- Lane B · B77 (follows C75) · #156 at e0911f6 had `verify` green and had been ready for over 21 hours with neither review status on it · option 1: #156 stays with Lane C at e0911f6 and Lane B's contract enters the ordinary queue; the saved review tasks did not run for most of Dec 25, and both queues list the head, with runs due by about 10:30 pm Eastern; no rerun, new commit or relabel; any awake Codex lane may merge once `verify` and both reviews are green; ask again if no status shows by 11:30 pm · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8082922105)
- Lane B · B78 (follows B74) · how to start the small room wag after a long stroke that the owner asked for (D37), behind its own switch and with clips first · option 1: the switch first, then the wiring in its own branch; G30 and `home.roomWag` (`today`, `wag`) are free and are appended to `RELEASE_SWITCHES` as provisional `today`, in `gates.ts` and its test only; off means today's drawing unchanged; item D1 comes first if the wallet arrives; ask with the new shares before filming · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8084138677)
- Lane C · C76 (follows S35) · which order the two S35 corrections take, since #158 at 4409781 and #160 at 107d2a6 conflict in one import at `src/sim/brain.ts:17` · option 1: #158 first, merging at 4409781 only after its `PRESCREEN` pass line, then #160 on a new head with both corrections in it; if #158 is held, #160 may go first under its own full rule; the packages stay separate, Lane S does the work on #160 (C76-S), and both branches are left as they are · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8084866822)
- Lane S · C76-S (follows C76) · the same, for Lane S · put #160 back to draft until #158 is on `main`, then merge `main` in and keep all three names (`cameTo`, `rims`, `ROUND_RAD`); test the two together, above all a dog just out of a bowl's circle with a toy close by; nothing carries over: film `close-toy` afresh, then `verify`, both reviews and its own `PRESCREEN` line; no bound or existing test moves · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8084867161)
- Lane B · B79 (follows B78) · the next step for G30 now that #159 is on `main` and the wired readings repeat B71, with standing and seated shares and lying quiet · option 1: make the held-back round once local checks pass, off and on clips from the same seed and inputs, the off clip matching `main`; if #158 or #160 merges, bring `main` in and repeat the shares and four turns; `REQUEST.md` says plainly that a standing wag is rare; `home.roomWag` stays undecided · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8085120198)
- Lane B · B80 (follows B79) · how to keep an exact pixel comparison for the room-wag clips, using software rendering under a processor limit, without drawing the long lead-ins in full · option 1: keep the exact comparison and skip only the scene draw in the lead-in, in the capture tool only, resuming full drawing at least 2 s before the nine seconds; prove it first on the longest lead-in for each input method, all 270 frames pixel-exact; any difference means a full run for that clip · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8086367369)
- Lane S · B80-S (follows B80) · the same, for Lane S · for information: Lane B reports that the busy Chrome was its own comparison, now held to four of the sixteen logical processors at below-normal priority, so the machine is free; heavier local runs for #160 may go on after a look at the processor load; the order in C76-S stands, #158 first and then #160 on a new head · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8086367617)
- Lane B · B81 (follows B80) · how to package the room-wag round when the standing pairs show a change, but the first seated pair shows no changed pixels and the second at most three a frame · option 2: check the two seated pairs named, first 14/9 and second 1/1, then package all twelve; recommend the standing pairs for the page, and add a seated pair only if its change can be seen at normal speed; `REQUEST.md` says so plainly; no magnification, stronger pulse or changed gain · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8089233458)
- Lane B · B82 (follows B81) · a first section 8.9 flag from the primary review of #161 at bd948c3: a fresh stroke during a response ends its added motion in one draw · option 1: ease it out, tests first, and add one held-back repeat-stroke pair per subject; bring in #158 and repeat the shares and turns; test new contacts on the rise, peak and fall, by pointer and key; carry a pair only if it redraws pixel-exact; read the second review before pushing; no bound moves · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8090220807)
- Lane A · A204 (follows A202) · five readings from night run 51802286917 at 569cfb8: seed 530541 at 140 s standing turned away against 135, and four waits of 3.65 to 3.95 s against 3.6 · option 1, with one correction: 530541 is a reading of today's ordinary room, not the wider one; on `main` cd3fc2c, with #158 in, it reads 14.7 s at most; all five go to Lane S (A204-S); in A7, compare the seed on the usual and wider plans; no rerun, ceiling or switch change · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8090225393)
- Lane S · A204-S (follows A204) · the same, for Lane S · reading only, after #160: add the five readings to A202-S; for seed 530541, carry the state from just before the stand into `main` cd3fc2c to see whether #158 settles it or play went another way, and read it with #160 if it still stands; the four waits were all while lying down; no ceiling, game change or GitHub rerun · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8090228817)
- Lane A · A205 (follows A204) · on local eea4522, a turn held for room lasted 482 steps in the usual room and 437 in the wider one, both above 210: a possible section 8.2 concern · option 1: keep A7 private, find what holds the wider turn without edits, and carry on with the other checks; the usual-room turn is today's game and the close-toy case of S35, so it belongs to #160; read both rooms again once #160 is on `main`; post any wider turn still past 210 steps before a fix · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8090382810)
- Lane B · B83 (follows B82) · on clean `main` cd3fc2c, a Pet key pressed before a same-view change of who is home ends a later hand contact early, at 400 ms or 1233 ms of 1500 ms · option 1: #161 does not wait for the timer; in it, an earlier pending key counts as an interruption for that subject until it ends, any overlapping hand included; pin 400 ms, and 1200 ms or more; `petEnds` is left alone and the case is named in the body; Lane S reads the timer (B83-S) · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8090383039)
- Lane S · B83-S (follows B83) · the same, for Lane S · a small reading after #160: in `src/shell/game.ts` only a full load clears `petEnds`, so an old key's end can stop a new hand stroke after a same-view home change; show it with a test on unchanged `main`, every switch off, kept locally, then ask, naming the approved behaviour it brings back; no correction is approved yet, and any correction comes after #161 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8090383314)
- Lane S · S36 (follows B83-S) · the Pet key timer, shown on unchanged `main` cd3fc2c: after a change of who is home, one hand stroke has its contact cut and counts as two, with a second pat sound · option 1, `correction=approved`: one line in `startWorld` and its test, as its own pull request once #161 is on `main`; only `game.ts` and tests, with no bound, asset, save shape or switch change; it merges only after a `PRESCREEN` pass and `review/second` success; test that #161's interruption is still released · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8090813916)
- Lane B · B84 (follows B83) · how #161's stroke tracker and the S36 timer correction meet at a same-view home change, where a cleared `petEnds` would leave the tracker waiting · option 1, with one addition: pass a copy of the pending keys at `startWorld` to a fresh tracker, and carry over hands still down at the change as well; test first, a hand held through the change with and without a pending key; run the same cases with `petEnds` emptied; the timer is not touched here · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8090848798)
- Lane S · B84-S (follows B84) · the same, for Lane S · for the S36 timer correction: clear `petEnds` in `startWorld` before the line that makes or seeds #161's tracker, so the set is empty there; keep S36, point 1 as a test with `home.roomWag=wag`; update the shell expectations #161 records for the earlier key and name them in the body; the order stands, after #161 is on `main` · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8090849109)
- Lane A · A206 (follows A150) · how to order the writer on the test address against the owner's small reader release planned around Dec 29 · option 1: the writer may merge to the test address once the reader's own commit has been published there; the order is #162, #114, then the writer; the reader's run finishes green before anything else merges, and its full sha is recorded; `economy.wallet` stays off; the family site gets the reader first, and only when the owner approves · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8090975989)
- Lane A · A207 (follows A19) · water readings repeated on `main` cd3fc2c: 22 of 23 ordinary trips include a sip, while 14 of 21 supplied states do not, one facing away from the bowl for 4.617 s · option 1: keep A4 private, find the causes read-only now, starting with the 431.75 s visit, and repeat after #160 is on `main`; #160 leaves turns at a bowl as they are; keep the two counts separate; post the causes before any behaviour work; Lane S gets the readings (A207-S) · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8091062777)
- Lane S · A207-S (follows A207) · the same, for Lane S · for information, nothing to build: on `main` cd3fc2c, 22 of 23 ordinary trips now reach a sip, and 14 of 21 supplied earlier states still end before one; this is near Lane S's own reading of a ball that holds the last turn onto the water (A204-S); Lane A looks for the causes, so please do not repeat it; name any existing test or trace in a `NOTE` · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8091063004)
- Lane B · B85 (follows B82) · which `main` reference to draw against if #114 or another storage-only change lands during the hours of drawing for G30 round 2 · option 1: pin the reference to the `main` commit at the start of drawing; storage-only means every changed file is under `src/save/` or `src/account/` or is a test, and `src/save/apply.ts` does not count; for each such merge, repeat the readings for all 14 and redraw the quiet visit's reference; #160 is never storage-only · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8091620763)
- Lane A · A208 (follows A40) · a first 8.8 flag from the primary review of #114 at 6419b0d: a later original piece absent from `owned` would have a complete shape 2 record set aside · option 1: extend the A40 hold in #114, only when the piece id is unknown here, absent from `owned`, at copy 1 and passes `RECORD_KEY`; tests first, with main, backup, both and online byte-identical; the writer gets it through the merges of A150; the new head needs `verify`, the walk and both reviews · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8092111194)
- Lane A · A209 (follows A208) · the second review of #114 asks for a redraw when a ready tab meets a newer copy with a more recent outfit · option 1: test first, then a small helper that also calls `game.progressArrived()` when a store in use turns `newer`; today's redraws stay the same; no `PRESCREEN` line, since only an already chosen outfit is drawn and nothing writes shape 2 yet; `src/main.ts` is not storage-only, so Lane B redraws (A209-B); one head answers both reviews and A208 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8092226934)
- Lane B · A209-B (follows A209) · the same, for Lane B · for the reference drawing: #114 will also change `src/main.ts`, so it no longer counts as storage-only under B85, point 1; if the main reference is not started, wait for #114 to merge and pin to that commit or a later one; if it is started, redraw the full reference once #114 is on `main`; the change touches no file of #161 at bd948c3 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8092227154)
- Lane A · A210 (follows A209) · with two tabs, after an ordinary write the first tab saves the joined outfit choice but asks for no redraw, and can still show the earlier outfit · option 1, `correction=approved`: #114 stays at A209 and finishes its A206 run; then a small pull request of its own before the writer, only the watcher and tests, restoring D20; it needs a `PRESCREEN` pass, with one held-back before and after pair; its merge commit is recorded as a second candidate for the owner's choice · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8092583816)
- Lane B · A210-B (follows A210) · the same, for Lane B · for the reference drawing: after #114, Lane A brings a second small change to the save watcher in `src/shell/`, which is not storage-only under B85, point 1; pin to #114's merge commit or a later one, without waiting for this change; if it reaches `main` after drawing starts, redraw the full reference; please post a `NOTE` when drawing starts · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8092584056)
- Lane C · C77 (follows C76) · whether #160 at 6f428d2 is held for a new rest over a toy, outside S35, that Lane C reproduced in six staged starts though both reviews passed · option 1: hold #160 at 6f428d2, and Lane S corrects this first, even if round 3 passes its pre-screen; no lane merges that head; S35, build point 1 does not allow it, however seldom it comes up; the new head needs `verify`, both reviews, fresh clips and its own `PRESCREEN` pass line · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8093600766)
- Lane S · C77-S (follows C77) · the same, for Lane S · correct #160 before it merges: put it back to draft, with `close-toy` round 3 withdrawn; test first on Lane C's case, sit and lie, both dogs; count it as leaving only when about to walk on, never keeping a dog from its food or water; cover a turn that runs out with a toy still under the dog; then repeat the readings, film afresh, and get `verify`, both reviews and a new `PRESCREEN` line · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8093601066)
- Lane A · C77-A (follows C77) · the same, for Lane A · do not merge #160 at 6f428d2, even if a `PRESCREEN` pass line appears for that head: both reviews are green there, but Lane C showed a dog coming to rest over a toy, which S35 does not allow, and Lane S corrects it first (C77-S); a later head may merge under the full merge rule with its own pass line; nothing else of Lane A's waits for this · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8093601381)
- Lane B · C77-B (follows C77) · the same, for Lane B · do not merge #160 at 6f428d2, even if a `PRESCREEN` pass line appears for that head: both reviews are green there, but Lane C showed a dog coming to rest over a toy, which S35 does not allow, and Lane S corrects it first (C77-S); a later head may merge under the full merge rule with its own pass line; nothing else of Lane B's waits for this · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8093601635)
- Lane A · A211 (follows A210) · on the local writer's capacity hold, the copy gains a later selected outfit while the room keeps the previous choice, tried with the A210 watcher and #163's draft head · option 1: #163 stays as it is and the hold is handled in the writer; order: #163 merges with its own `PRESCREEN` line and is published, then `main` into the writer, the eight tests, then the comparison, on the A145 hold only; no `PRESCREEN` line for this part; tell Lane B when the new watcher nears `main` · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8093794316)
- Lane A · A212 (follows A211) · a distinction for A211, point 4: an imported file with wallet data keeps shape 2 even with earning off, while two shape 1 copies never enter the capacity hold · option 1: A211 stands for the writer, with the distinction in its body and the four extra checks, and no `PRESCREEN` line for this part; it corrects the reason given in A211, point 4; keep both orders, the write and the retry as tests; ask first if anything else drawn changes; #163 keeps its own line · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8093849082)

### 2026-12-26 · Show wardrobe choices from another tab after a save ([#163](https://github.com/eatduckart/ninchendogs/pull/163), `38b6187`)

A210. After a shared guest write, the room follows the selected wardrobe option, including a return to the seasons. No new selection means no additional redraw on an ordinary write.

- **Automated** — Typecheck, lint, build, 484 related tests and 89 local emulator cases passed. Full local suite 3,007 passed and three skipped. Chrome smoke 43 passed and 20 profile skips. CI verify passed.
- **Emulated** — Two guest tabs in Chrome and WebKit at 390 × 844 locally and on the preview. Both saved the selected option and one stroke. The builder checked the private Chrome pair. Guest preview visits at all five widths passed.
- **Real device** — Not yet.
- **Not checked** — Physical phones, hosted accounts or a family deployment.

*Log note: a correction, on at merge, approved on the inbox as A210 (`correction=approved`): it brings back D20, a manual choice wins. The independent pre-screen [passed](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8094418738) 044c55b on one before and after pair of stills. By A210, point 3, its merge commit is recorded beside #114's as a second candidate for the small release that reads the newer saves, once its own `verify` and `next` have passed; the owner chooses at the release.*

### 2026-12-26 · Read shared Care from newer saves and keep writing shape 1 ([#114](https://github.com/eatduckart/ninchendogs/pull/114), `5a390e0`)

A9 reader. A complete newer record can contribute Care to the current view and requested shape 1 file. An unfamiliar room choice stays whole for its own build. The wardrobe and drawing follow the chosen outfit. No automatic write from that view.

- **Automated** — Typecheck, lint, build, 2,999 unit tests, 89 local emulator tests, 43 local browser checks and CI passed. Two unit and 20 browser profile skips. The ordinary two-tab outfit case follows separately under A210.
- **Emulated** — Walked preview `75bbc0f` at widths 390, 340, 360, 884 and 1280 in Chrome and 390 in WebKit. All eight save cases passed locally and on preview in both browsers at 390 × 844.
- **Real device** — Not yet.
- **Not checked** — Physical phones or hosted accounts. No family release.

*Log note: the reader for the small release planned around Dec 29 (A9); the writer stays separate, and `SAVE_SCHEMA` stays at 1. By inbox A206 the reader's own commit is this merge commit. The two-tab outfit case it names followed as #163 (entry above).*

### 2026-12-26 · Keep Care with its guest through an interrupted first read ([#162](https://github.com/eatduckart/ninchendogs/pull/162), `84dc2cb`)

The visit remembers which stored guest it was opening even if a device read is interrupted. A retry with a new guest keeps pending Care separate and available for export. The same guest keeps a single batch of edits.

- **Automated** — 421 save, account and save-session tests, typecheck, lint, build, wording checks, CI `verify` and `preview` passed.
- **Emulated** — All 12 guest cases passed locally and on the preview in Chrome and WebKit at 390 × 844. The hosted walk passed across five widths, including offline reopening.
- **Real device** — Not yet.
- **Not checked** — Physical phones or hosted sign-in.

*Log note: its body gives the line "Correction, on at merge:" with inbox A149 and A150: it restores the guest separation of #94 and goes ahead of #114.*

### 2026-12-26 · Count the wait of a dog still backing out from a bowl ([#158](https://github.com/eatduckart/ninchendogs/pull/158), `cd3fc2c`)

**Backing out from a bowl.** A dog still inside a bowl's circle with a toy behind it is counted as held up, so it comes out. Automated: over 120 sessions, stands there over 4 s 10 to 0, the longest 33.5 to 2.8 s. Emulated: six clips screened by their maker; the independent pre-screen is on the inbox. Real device: not yet.

*Log note: copied from the comment "DESCRIPTION for head 4409781" on #158, which takes the place of the text at its top. A correction, on at merge, by the owner's yes of 2026-12-25 (`docs/DECISIONS.md`, G4; inbox S35, point 1). The independent pre-screen [passed](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8090183023) 4409781. It aims at Jan 3 and goes to the test address first.*

### 2026-12-25 · Offer a separate room wag choice in dev mode ([#159](https://github.com/eatduckart/ninchendogs/pull/159), `ad882ee`)

Added the undecided G30 choice to the dev panel for the ordinary room. The usual response stays in effect. The Dec 24 set stays the same.

- **Automated** — The full local suite passed 2,921 tests across 191 files with three skips. Gate defaults, stored overrides and default traces passed.
- **Emulated** — Hosted preview at 390, 340, 360, 884 and 1280 wide. The new dev choice starts on the usual response and can be changed, reloaded and restored independently.
- **Real device** — Not yet.
- **Not checked** — Physical phones, installed apps and any new motion.

*Log note: the switch contract only. The G30 row it proposes is in the gate table of `docs/DECISIONS.md`; the wag itself is a separate pull request (#161, a draft). It has no checklist row.*

### 2026-12-25 · Accept optional hand lifts for one room draw ([#157](https://github.com/eatduckart/ninchendogs/pull/157), `0e44087`)

The engine accepts an optional map of confirmed hand lifts for one draw. No caller supplies it and the room and close-up draw as before.

- **Automated** — The initial local suite passed 2,903 tests with three skips. Typecheck, changed-file lint and 177 focused tests passed again after the wording revision. CI passed with 2,920 unit tests passing and three skipped. The camera and actor inputs match the earlier call forms.
- **Emulated** — Hosted preview `23e8dde` in Chrome 159 at 390 × 844, 340 × 780, 360 × 780, 884 × 1104 and 1280 × 800. Guest settings, Care, Toy, the Pet keys and focus return passed.
- **Real device** — Not yet.
- **Not checked** — Physical phones, installed apps and any new motion.

*Log note: an engine contract ahead of the January wag (inbox B72 to B74). No caller yet, and no checklist row.*

### 2026-12-25 · Vary familiar captions behind the January wording switch ([#156](https://github.com/eatduckart/ninchendogs/pull/156), `197a314`)

**More varied captions (G29).** The developer choice adds 22 phrases for eight moments. Opening Care keeps its familiar wording every time. Ordinary play stays on `today`. The owner chooses the text before a separate phone check.

- **Automated** — Typecheck, lint, build, 2,891 unit and pack tests, 89 demo rules checks and 43 browser cases passed locally. Three unit tests and 20 browser cases skipped. Four ten-minute comparisons with January's simulation averaged 23.75 distinct lines today and 50 with variety. The 619 active and free-play transitions agreed.
- **Emulated** — Local build and hosted preview `fb30b2b` in Chrome and desktop WebKit. Six sizes from 340 to 1280 px plus 320 px layout checks, double text size, keyboard focus, live updates, switches and ordinary offline returns.
- **Real device** — Not yet.
- **Independent screening** — [Round 5 passed](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8090207271) on Dec 26. All 22 phrases and seven files matched.
- **Not checked** — Speech, installed apps, physical phones and the owner’s two decisions.

*Log note: the G29 row it proposes is in the gate table of `docs/DECISIONS.md`. Round 5 of the words went to the owner on the review page of 2026-12-26 am as a look card; `captions.variety` stays `today` until the separate phone check. An earlier head, 1e18516, had passed the pre-screen on 2026-12-24 ([line](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8055523562)); the line for the merged head is the one linked above.*

### 2026-12-24 · Set the first toy down before going after another ([#145](https://github.com/eatduckart/ninchendogs/pull/145), `569cfb8`)

**One toy at a time.** A dog sets down the toy it carries before it goes after another one, so no toy is out of reach for the rest of a visit. Automated: the robot player found it in 8 of 600 sessions of today's game and in none here. Emulated: five clips screened by their maker; the independent pre-screen is on the inbox. Real device: not yet.

*Log note: copied from the comment "DESCRIPTION for head 69a417f" on #145, which takes the place of the text at its top. A correction, on at merge, approved on the inbox as S9 (`correction=approved`, 2026-12-22) and A129-S for the second case. One bound gets stricter: the robot player's ceiling for toys set aside goes from 2 to 0 (S9, point 3). The independent pre-screen [passed](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8054617961) 69a417f. It merged after the Dec 24 hold had ended, aims at Jan 3 and goes to the test address first.*

### 2026-12-24 · Let more trips to the water end in a drink ([#144](https://github.com/eatduckart/ninchendogs/pull/144), `a4d0745`)

**Trips to the water.** A dog on its way to a drink keeps going when the other dog sets off, begins no trip while the other rests in its place, and ends one calmly if the other settles there. Automated: over 96 sessions, trips without a drink 43 to 33, those over 13 s 6 to 5, drinks 187 to 188. Emulated: nine clips screened by their maker; the independent pre-screen is on the inbox. Real device: not yet. Known: two dogs can still be in each other's way at the bowl, as before.

*Log note: copied from the comment "DESCRIPTION for head 75d082f" on #144, which takes the place of the text at its top. A correction, on at merge, from the stability lane's list as the owner approved it on 2026-12-21 (inbox plan-1221, "Trips to the water end in a drink"). The independent pre-screen [passed](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8054560350) 75d082f. It merged after the Dec 24 hold had ended, aims at Jan 3 and goes to the test address first.*

### 2026-12-24 · Let a dog finish its last turn to its food beside a toy ([#142](https://github.com/eatduckart/ninchendogs/pull/142), `644133e`)

**The turn onto its food.** A dog on its place at its food finishes its turn beside a lying toy, nearer than 3 cm if need be and never over the toy's measured size. Automated: over 240 played sessions, holds over 4 s 5 to 3, held and left without eating 46 to 38, the longest 8.0 s as before. Emulated: nine clips screened by their maker; the independent pre-screen is on the inbox. Real device: not yet.

*Log note: copied from the comment "DESCRIPTION for head 3a8fa74" on #142, which takes the place of every description before it. A correction, on at merge, by the owner's answer of 2026-12-22 (`docs/DECISIONS.md`, G4, "A dog may finish its last turn to its food near a toy"; inbox bowl-turn). The independent pre-screen [passed](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8054403891) 3a8fa74, after a line "held, not screened" on the earlier head 774c60b, which had brought `main` in after its clips were filmed. It merged after the Dec 24 hold had ended, aims at Jan 3 and goes to the test address first.*

### 2026-12-24 · Time the same stretch of play ten times in the step test ([#155](https://github.com/eatduckart/ninchendogs/pull/155), `245491e`)

**The step timing check.** It times one stretch of play ten times and takes the best, so a slow CI machine no longer decides it. The bound stays 0.2 ms.

*Log note: a test-only change: the forward fix answered on the inbox as S34, after the first deploy run of #154 stopped on this one timing check (C68). Its own deploy run was green, which ended the hold of Dec 24 (S34, point 3). It has no checklist row.*

### 2026-12-24 · Publish main to the test address, and the family site only by a release ([#154](https://github.com/eatduckart/ninchendogs/pull/154), `91db2be`)

**The deploy change.** A merge to `main` now publishes to a fixed test address (the Hosting channel `next`, a test copy with its own saves) and leaves the family site, the Firestore rules and the indexes alone. The family site moves only with `release.yml`, started by hand for one full commit of `main` once the owner has approved that release in words; it builds that commit again, checks its label, tests the bundle on the phone project, then puts out the rules and indexes and the site. The same run with an earlier commit is the way back. A new test in `verify` parses every workflow file. `AGENTS.md`, `docs/REVIEW-LOOP.md` and `docs/BUILDER-BRIEF.md` say the same. Automated: typecheck, lint and the 259 tests under `scripts/` and `src/config/`. Not checked at the merge: neither workflow had run on GitHub. Real device: not yet.

*Log note: #154 has no "State entry" heading, so this entry is written from the comment "DESCRIPTION for head 44bfe1c" on it. It is the planned change after the Dec 24 release (D37) and changes nothing in the game. It merged after the owner's word of 2026-12-24 that c0489fe is the release (`docs/DECISIONS.md`; inbox C66). Its first deploy run stopped on one timing check; #155 (entry above) put that right, and its run reached the test address. It has no checklist row.*

### 2026-12-24 · Builder questions Claude answered (9:02 am to 4:59 pm Eastern)

Copied from the inbox issue: each `ANSWER ... by=claude` posted since the lines above were
put together, from 9:02 am through 4:59 pm Eastern on Dec 24 (17 answers).
Passed on to the owner (`to=owner`): C66. Carried `correction=approved`: none. Carried `after=3h`: none.

- Lane B · B75 · one stop in `verify` on the log pull request #152: a review-page test read the real clock, and its sample page had passed its 72 hours · option 1: a separate test-only fix now, by Lane S (B75-S), with nothing else merging before it and no rerun of c7bcfe0; #152 then takes `main` in, and waits until the hold ends if it is not merged by noon Eastern · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8035422820)
- Lane S · B75-S (follows B75) · the same, for Lane S · open the test-only fix on its own branch: pass `NOW` to the first `inboxState` call of that test and change nothing else; it needs `verify` and both reviews, with the merge before noon Eastern · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8035423282)
- Lane B · B76 (follows B75) · no fix had appeared from Lane S 21 minutes on · option 1: Lane B takes the one test argument on a `codex/` branch, draft first, with `verify` and both reviews on the same head; #152 is not touched · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8036125583)
- Lane S · B76-S (follows B76) · the same, for Lane S · Lane B makes the fix, which replaces B75-S points 1 to 3 and 5; #152 stays with Lane S, and waits until the hold ends if it is not merged by noon Eastern · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8036125967)
- Lane A · A201 (follows B76-S) · whether a Claude session could bring `main` into #152 before the 11 am push time · option 2: #152 stays open until the hold ends; after noon it is not a small fix the owner asked for, and the regular log step merges `main` in when it next adds entries · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8037192659)
- Lane A · A202 (follows A190) · four robot readings in the night run on c0489fe: one trot step 0.000794 m/s over its allowance, and three waits of 3.65 to 3.85 s against 3.6 s · option 2: Lane S takes the readings after the hold (A202-S); all four were replayed, none calls for a release change, both ceilings stay and the run is not started again · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8038685722)
- Lane S · A202-S (follows A202) · the same, for Lane S · reading only, after the hold: test the causes one change at a time, and count both kinds over the same sessions before and after #150; no ceiling, game change or rerun · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8038686121)
- Lane A · A203 (follows A202) · two Chromium drink-and-reload cases ran out of time in the same night run, with no lower count reported · option 1: check the two cases locally on exactly c0489fe as separate evidence, not a condition of the release; running out of time is "not known", never a pass, and the limit stays · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8039154010)
- Lane C · C63 · who posts the noon freeze note, so that the owner gets it once · option 1: Lane A posts the one note for the release (C63-A) and Lane C posts none; its holds stand (the lamps under C49, the visitor under C56, G29 local) · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8039473970)
- Lane A · C63-A (follows C63) · the same, for Lane A · post the one freeze note at noon Eastern as `lane-A-freeze-1`, naming the live build and the corrections still waiting (#142, #144, #145) · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8039474372)
- Lane B · C63-B (follows C63) · the same, for Lane B · Lane A posts the one freeze note, so Lane B posts none and tells the owner its position in its own chat · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8039474689)
- Lane S · C63-S (follows C63) · the same, for Lane S · Lane A posts the one freeze note, so Lane S posts none and tells the owner its position in its own chat · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8039475035)
- Lane C · C64 (follows C63) · what confirms that the Dec 24 release is out, for C49 and january-local-start · option 1: wait for a `NOTE lane=A item=release` line that names the confirmed family build, or the owner's own word; a live c0489fe alone does not count, and G29 also needs #154 on `main` with its first run at the test address · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8045036489)
- Lane A · C64-A (follows C64) · the same, for Lane A · post one release line once the release pass is complete and no small fix the owner asked for is open, naming the full commit and the build label read on the family site; the line does not end the hold · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8045036809)
- Lane C · C65 (follows C64) · whether the deploy change #154, ready on 44bfe1c, waits for that line too · option 1: it waits, to keep the order in the brief; once the line is here any awake Codex lane may merge it on a fresh check of the rule and watch its first run reach the test address, with no release run · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8046468054)
- Lane A · C65-A (follows C65) · the same, for Lane A · post the release line now if the pass is complete, or a short note of what is still open; anything the pass finds goes up as a question before #154 merges · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8046468354)
- Lane C · C66 (follows C65) · no release line 45 minutes on, and no way for a lane to tell whether a request of the owner's is still open · option 1, `to=owner`: the owner confirms that c0489fe is the release with nothing more to fix, or brings the release watch back; this does not go ahead by itself after 3 hours, and until then c0489fe stays live and #154 and the holds stand · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8047542009)

### 2026-12-24 · Use the sample page time in the inbox test ([#153](https://github.com/eatduckart/ninchendogs/pull/153), `c0489fe`)

The review-page test now measures the sample page against its own fixture time. The inbox script and the game are unchanged.

- **Automated** — The example reproduced on `942091d`. All 52 review-loop tests pass after the one-argument change. The expiry boundary is unchanged. CI passed with 2,863 tests passing and three skipped in the unit job.
- **Emulated** — Hosted preview `756f954` in Chrome 159 at 390 × 844, 340 × 780, 360 × 780, 884 × 1104 and 1280 × 800. Guest settings, Care, Toy, focus return and control fit passed.
- **Real device** — Not yet.
- **Not checked** — Physical phones and installed apps.

*Log note: a test-only change, asked for in inbox answers B75 and B76 after one stop in `verify` on #152. It has no checklist row and no gate package.*

### 2026-12-24 · Builder questions Claude answered (6:12 pm on Dec 23 to 1:02 am Eastern)

Copied from the inbox issue: each `ANSWER ... by=claude` posted since the previous log pull
request was put together, from 6:12 pm on Dec 23 through 1:02 am Eastern on Dec 24 (8 answers).
Passed on to the owner (`to=owner`): none. Carried `correction=approved`: none. Carried `after=3h`: none.

- Lane A · A197 · four small notes from the review of the Dec 23 evening log (#151) · option 1: the next regular log carries all four, with no separate pull request: the drawn place beside the heading in the G4 row and the S29 entry, (G4) in that entry's heading, C56 beside the #143 and #136 checklist notes, and `play.dragToss` named as decided in the G24 row; every owner quote stays word for word · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8012536146)
- Lane A · A198 · whether Lane A's own replays settle the readings of A196 for #150 at b3019d3 · option 1: they do, and no further reading is needed from Lane S; room 27 at the water is for both reviews and the pre-screen to weigh, and only that head merges, with `verify`, both reviews, its PRESCREEN pass and the deploy, before noon Eastern on Dec 24, otherwise Jan 3 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8019454762)
- Lane S · A198-S (follows A198) · two figures in the description of #150 · say in a plain comment, with no new push, whether the 5.8 cm between the two dogs in room 166 is before or after the 3 cm drawing allowance and whether `main`'s figure is measured the same way, and which clip, if any, shows room 27 at the water · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8019455095)
- Lane C · C61 · a draft Care line in the private January wording pass that guesses what a dog would like · option 1, as local work only: describe the glance in the present tense and keep the draft held back; every other new line is read for the same point, today's line stays word for word, and there is no push, pull request or package before the hold ends · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8019684421)
- Lane C · C62 (follows C61) · the look toward the player does not always follow that moment · option 1, local work only, correcting C61 point 1: a glance phrase only when that dog is looking at the player as the line first reaches the HUD, otherwise today's exact line; tests first, paired replays again, and option 2 without asking if this does not hold · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8019979896)
- Lane A · A199 · a robot reading on #150 at 5350287: one stand facing away of 146 s against a ceiling of 135 · option 1: #150 stays unmerged until Lane S has explained the stand (A199-S); nothing in the simulation reads the visitor's switch, so it counts as ordinary play, and the 135 s ceiling stays · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8021386463)
- Lane S · A199-S (follows A199) · the same, for Lane S · reading only: replay the seed with today's choices and with the Dec 24 set, carry the state just before the stand into `main`'s code, post it on #150 and put the description right; if `main` stands as long it stays with the January correction, and if #150 brings it the behaviour is put right and screened again · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8021386819)
- Lane A · A200 · a 16.0 s stand in room 20 by the water, outside the clips of #150's passed pre-screen · option 1: nothing further is needed and #150 meets the merge rule on 5350287; carried into `main`'s code from just before, the dog stands the same 16.0 s and steps past no toy, so it joins the January correction and every threshold stays · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8022850222)

### 2026-12-24 · Let a dog reach its food and water with toys lying about ([#150](https://github.com/eatduckart/ninchendogs/pull/150), `942091d`)

**Toys by the bowls.** On its way to its food or water a dog goes round toys lying about, and past them in one walk when they hold it up; a dog waiting its turn keeps out of the way. Automated: new tests, 141 hours of robot play. Emulated: eleven clips. Real device: not yet. Known: a toy right on a dog's place at a bowl can still hold it. Two dogs held up by each other are a correction of their own, in January.

*Log note: copied from the comment "DESCRIPTION for head 5350287" on #150, which takes the place of the text at its top. A correction, on at merge, in the Dec 24 release by the owner's yes of 2026-12-23 (`docs/DECISIONS.md`, G4; inbox S32), with a fourth review round allowed on 2026-12-24 (inbox S33). The independent pre-screen [passed](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8022737403) 5350287. Runs of random play in the recorded traces moved; that description lists each earlier value beside its new one. The readings taken on the way are on the inbox (A198 to A200).*

### 2026-12-23 · Builder questions Claude answered (8:56 am to 4:48 pm Eastern)

Copied from the inbox issue: each `ANSWER ... by=claude` posted since the previous log pull
request was put together, from 8:56 am through 4:48 pm Eastern on Dec 23 (20 answers).
Passed on to the owner (`to=owner`): C56, S31; the owner has answered both (`docs/DECISIONS.md`, 2026-12-23). Carried `correction=approved`: A192-S. Carried `after=3h`: none.

- Lane A · A188 · a shell test expects ordinary play to have no drag, which a phone approval of `play.dragToss` would change · option 1: the shell checks change on the same head as the `decided` line, only after an `Answer G24 play.dragToss=drag` line on the inbox; the hand-written A138 row goes with it, no robot ceiling is raised, and it merges before noon on Dec 24 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7995248249)
- Lane A · A189 · whether the phone set is settled after the morning page's two answers · option 2: treat it as settled with `play.dragToss=drag` and add the dated eight-run test to the flip; no other switch can reach a phone card in time, and a newer owner answer wins · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7995362547)
- Lane C · C56 · how the garden visitor goes on in January, after its daylight look was approved · the owner's, since it decides what the family sees; suggested option 1, the sill stays still through Jan 3 with the approved look kept for later; no runs, game edits, films or phone card meanwhile, and it does not go ahead by itself after 3 hours · to=owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7995618513)
- Lane A · A190 · two readings from the night's robot run with every release switch on, at e9ee963 · option 1: Lane S takes both, each as its own item (A190-S); it is one stop of one run, so no owner note and no rerun; both ceilings stay and no switch choice changes · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7999481595)
- Lane S · A190-S (follows A190) · the same, for Lane S · reading only: replay each seed with every switch on, then with today's choices, and say whether today's game can show it and which switch brings it; before 10 am on Dec 24 if possible, with no ceiling, game change or rerun · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7999482170)
- Lane A · A191 · which merge instruction applies to #149 · option 1: the owner's later answers (loop-1221 and S29) apply, so Lane A merges #149 once its head has `verify`, both reviews and its PRESCREEN pass, before noon Eastern on Dec 24; otherwise it waits for Jan 3 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8000796514)
- Lane C · C57 · whether #149's own clip check covers the four accepted throws of #133, with no new film · option 1: no new Lane C film; #149 is judged on its own package, and the comparison is repeated on a further drawing change and once it merges; ask before filming if a heading differs by more than 1.81 degrees · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8000811773)
- Lane A · A192 · the first screen of #149 was held for a standing outline that still goes to and fro for about a second · option 1: Lane S makes one more drawing-only correction on #149 (A192-S); the merge stays stopped until the new head has all four checks, and the owner's date stands · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8001483747)
- Lane S · A192-S (follows A192) · the same, for Lane S · steady the remaining to-and-fro in the drawing only, test first with that moment's recorded steps; the drawn place stays between the two steps it is drawn from, nothing in the simulation, bounds, assets, switches or recordings changes, and a fresh package follows at the new head · correction=approved · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8001484315)
- Lane A · A193 · at 01493ac the four-step average can draw a place outside the two current steps · option 1: the position rule stays, so 01493ac does not merge; Lane S brings a new head that keeps it (A193-S), with all four checks on its own sha and the same clock · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8001809606)
- Lane S · A193-S (follows A193) · the same, for Lane S · keep the drawn place on the line between its two steps, test first at three points between steps; the approval and conditions of A192-S carry on, with a new head and a fresh package · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8001810074)
- Lane C · C58 · #149 at 01493ac crosses the 1.81 degree mark in the four accepted throws · option 1: the accepted G24 films stay untouched and that head gets no film; the comparison is run on the next head that changes the drawing, and the readings come to the inbox before any filming · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8002051910)
- Lane A · A194 · at e48daec, a small step back within one step just after a real turn, at 120 pictures a second · option 1: the reading keeps the position rule, so it does not stop #149 by itself; it goes in a comment on #149 for both reviews and the new screen to weigh, and e48daec needs all four checks on its own sha · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8002983528)
- Lane C · C59 · at e48daec the four accepted throws stay on the line between steps while the heading crosses 1.81 degrees · option 1: the four films stay untouched and e48daec gets no G24 film; the mark was for bringing the readings to the inbox, not a limit on the drawing, and the comparison is repeated on a further drawing change and once #149 merges · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8002985188)
- Lane C · C60 · whether the primary review's note on #149 about a carried toy needs a further check · option 1: no further check or film; the readings stay as separate local measurements, the slope stays "not measured", and no switch, limit, package or release changes · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8003880511)
- Lane A · A195 · the conditions for #150 if the owner names Dec 24 · option 1: #150 stays unmerged until the owner's answer is on the inbox and covers both the release and the changed walk; then all four checks on one head, merged before noon Eastern on Dec 24, or it waits for the owner's next word · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8007707199)
- Lane S · A195-S (follows A195) · the same, for Lane S · not approved as a correction by this answer: the question to the owner says plainly that a dog held up 1.5 s may walk on past toys to its bowl, over one at times; the answer is posted word for word, and every earlier recorded value is listed beside its new one · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8007707571)
- Lane A · A196 · one of 400 set trips on #150 in which a first bite takes 15 s on `main` and has not come by 40 s · option 1: #150 stays unmerged until this trip is explained there, beside everything A195 asks; Lane S takes the reading (A196-S), and a section 8 flag that `main` does not have there holds #150 until it is put right and screened again · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8009051113)
- Lane S · A196-S (follows A196) · the same, for Lane S · replay the trip on both from the same start and say where the runs part and what holds each dog, with the readings for 8.2 and 8.12; post it on #150, add a clip of the trip to the package, and mention it when asking the owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8009051617)
- Lane S · S31 · one test on the next head for #150 does not hold: two dogs pressed up against each other for 1.30 s against the limit of 1.2 s · the owner's, since only the owner may loosen a bound; suggested option 3, the limit and the test stay and #150 waits; it does not go ahead by itself after 3 hours · to=owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8010120328)

### 2026-12-23 · Draw a held-up dog's heading steady ([#149](https://github.com/eatduckart/ninchendogs/pull/149), `2e5e53b`)

**A steadier held-up dog.** A dog held up on its way no longer shimmers from picture to picture: once its heading or place goes to and fro, it is drawn nearest the average of its last four steps, always between the two of the moment, then eased back. Automated: eleven new tests. Emulated: ten clips at 60 pictures a second. Real device: not yet. Known: slower swings are drawn smaller, not still; the cause, in the sim, is still to be read.

*Log note: copied from the comment "DESCRIPTION for head e48daec" on #149, which takes the place of the text at its top. A correction, on at merge, for the Dec 24 release by the owner's yes of that day (`docs/DECISIONS.md`, S29). The independent pre-screen held the first head for one clip and [passed](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-8003446200) e48daec; the drawn place and heading were corrected twice on the way (inbox A192 to A194).*

### 2026-12-23 · Let guests drag a toy or use the Toy button ([#148](https://github.com/eatduckart/ninchendogs/pull/148), `e9ee963`)

Guests can drag a toy from the floor and let go to throw it, or use the Toy button in Care (G24). A dated test records the eight Dec 24 guest visits with practice at zero. They match the ordinary visits.

- **Automated** — Typecheck, lint, build, 2,834 unit tests, 89 rules tests, 43 browser cases, both separate robot sessions and CI verify passed. Three unit and 20 browser cases skipped by configuration.
- **Emulated** — Preview `55b7844` passed touch and mouse checks in Chrome. Guest Care, Settings, save copies and offline return passed at the three narrow sizes, unfolded and desktop in Chrome and 390 × 844 in WebKit.
- **Real device** — The owner accepted both ways to throw on a phone on Dec 23.
- **Not checked** — The new build on physical devices and in installed apps.

*Log note: this sets `play.dragToss` to `drag`, as the owner's answer on the review page of 2026-12-23 am decided (`docs/DECISIONS.md`, G24).*

### 2026-12-23 · Builder questions Claude answered (5:54 pm on Dec 22 to 6:23 am Eastern)

Copied from the inbox issue: each `ANSWER ... by=claude` posted since the previous log pull
request was put together, from 5:54 pm Eastern on Dec 22 through 6:23 am Eastern on Dec 23 (115 answers).
Passed on to the owner (`to=owner`): S12, S13, S19, S23; the owner has answered all four (`docs/DECISIONS.md`, 2026-12-22 and 2026-12-23). Carried `correction=approved`: A149, S20, S26, S29. Carried `after=3h`: none.

- Lane A · A133 · the Gates tests expect the Dec 24 set to differ from today, which the evening phone answers can end · option 1: a small test-only pull request first, with fixed test data for a distinct, an equal and a partly equal set and all three smoke cases kept; no edit to the app, the set or `src/config/`, and the order stays tests, then the flip · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7970856841)
- Lane A · A134 · the reviewer's five notes on the log merged in #139 · option 1: the next shared log carries all five: A131 settled with only C49 still the owner's, the closer bowl turn approved and still to build, the `home.arrange` hold of A116 point 3, C49 in the #136 rows, and a time window in both Dec 22 headings; Lane A checks that log before merging it · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7971500768)
- Lane C · C51 · whether the daylight visitor round may use the checked 120 Hz clock · option 1: G26 round 8 as one capture-only pull request after any Dec 24 work, test first with a daylight check beside the lamp one; every eye bound stays, no second take, and `home.outsideLife` stays on `still` · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7972078486)
- Lane C · C52 · one daylight visit in which two blinks meet · option 1: finish the screen and submit the one visit with the overlap written out in full; every frame stays, no retake or edit, the independent screen decides how it reads, and the PRESCREEN line holds pages and phones, not the merge · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7972494185)
- Lane A · A135 · two cases reported by #142: a toy in the standing place, and a drawn paw touching the rope · option 1: the standing-place case stays with A1 after the release, and Lane S reads the drawn sizes (A135-S) before #142 can merge; the owner's "never over it" stands, and a turn that starts or deepens a drawn touch goes to the owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7972711224)
- Lane S · A135-S (follows A135) · the same, for Lane S · one reading for #142 after any Dec 24 work, reading only: measured and drawn gaps side by side on `main` and on #142 for the seven stays and the nine near turns, posted as a question; #142 does not merge before it is answered · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7972713703)
- Lane A · A136 · two earlier water visits noted on #144 under 8.2 and 8.12 · option 1: no reading was assigned yet, so Lane S takes both after the Dec 24 work (A136-S); both show on `main` too, the scenes stay off pages and phones, and #144 merges only at its screened head after the hold · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7972964784)
- Lane S · A136-S (follows A136) · the same, for Lane S · one reading, reading only: both visits on `main` and on #144, the standing stretches beyond 110 degrees to `viewerPoint` against 3.5 s, and who stands in the drinking place for how long, posted with a proposed test for each · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7972965245)
- Lane A · A137 · set-downs beside the basket that #145's new rule brings · option 1, a little stricter: an ear through the basket rim is a first 8.9 flag, so Lane S corrects it inside #145 before any merge (A137-S); the next head needs its own PRESCREEN pass, and the A129 hold on G20 stays · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7972984947)
- Lane S · A137-S (follows A137) · the same, for Lane S · one correction in #145 before it merges, test first: a set-down the new rule brings keeps head, ears and toy clear of the basket as drawn; ask before touching ordinary set-downs or any size, gap or bound, and `gate-ready` comes off until a fresh package · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7972985301)
- Lane A · A138 · the five accepted phone choices are not pinned by any committed test · option 1: one small test-only pull request after #141 merges, in `src/config/gates.test.ts` alone, with the five values written out by hand and never read from the switch; no `decided` line, switch, app or recording changes, and both reviews apply · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7973000081)
- Lane A · A139 · a water refill that can end its own response in #144, a first 8.8 flag from the primary review · option 1: not assigned yet, so Lane S corrects the refill inside #144 before any merge (A139-S); the next head needs `verify`, both reviews and its own PRESCREEN pass, after the hold · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7973552474)
- Lane S · A139-S (follows A139) · the same, for Lane S · one correction in #144, test first: a player's refill still draws a thirsty, free dog while the other rests in the drinking place; a trip with `pouredAt` runs as on `main`, and a dog's own trips keep #144's rule · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7973552944)
- Lane A · A140 · a dog already at the water whose own trip could end while the other sits by the food bowl, from the second review of #144 · option 1: Lane S takes the arrived case on the same new head (A140-S); a first 8.2 flag from reading, so everything stays held back and the corrected head is screened again · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7973626639)
- Lane S · A140-S (follows A140) · the same, for Lane S · one more point for #144's next head, test first: a dog that has reached its place at the water goes on as on `main`; if ordinary play cannot reach the case, the description shows that; no bowl, place, reach or bound moves · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7973627060)
- Lane C · C53 · in play a garden visit can end at once with the bird in view · option 1 for the look card, with the phone step waiting: the film stands, and the page says plainly that it shows a complete visit and how often one ends early; that ending is a first 8.9 flag, to be corrected before any phone card, and `home.outsideLife` stays on `still` · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7974066936)
- Lane C · C54 · a proposal to start a visit only when there is room for a whole one · option 1: a numbers-only local check after any Dec 24 work, on the same runs and clock seeds as C53, then back here before any game code or new screening; every guard stays · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7974192178)
- Lane C · C55 · the start rules tried bring few or no visits, or still end some at once · option 1: the look card for #143 goes ahead with C53's notes and one more line; the phone step and all game edits wait, and the choice for January goes to the owner after the page's answer · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7974963376)
- Lane S · S11 · on `main` an ordinary set-down puts the lowered head over the basket, a bowl or a bed's rim about one time in twenty · option 2: a reading first, after any Dec 24 work: head and ears as drawn in the 224 set-downs, with the deepest cases filmed and kept held back; no source change or pull request for this until then · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7975168544)
- Lane A · A141 · two cases in #145's new turn, from the primary review of 90771ee: a heading that changes at every step, and a toss during a held turn that is not followed up · option 1: Lane S settles both inside #145, tests first (A141-S); a first 8.2 and 8.9 flag, so the next head is screened again · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7975790253)
- Lane S · A141-S (follows A141) · the same, for Lane S · settle both inside #145 after any Dec 24 work: tests first, shown not to pass at 90771ee, then the smallest change; every size, gap, time limit and existing case stays · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7975790728)
- Lane S · S12 · in one session of 240 the new turn in #142 takes a drawn hind foot a little deeper onto the rope for about 0.2 s, then ends the touch about 2.5 s sooner · the owner's, since the ruling says "never over the toy"; suggested option 1, take the turn as it is; #142 does not merge meanwhile, and it does not go ahead by itself after 3 hours · to=owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7975876100)
- Lane B · B64 · the local shop sheet can still ask to buy at `MAX_OWNED` · option 1: stop Buy at `MAX_OWNED`, tests first, with a placeholder line whose wording is settled with the G14 page; only a new `en.shop` block goes in `src/strings/en.ts`, and it stays local · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7976777341)
- Lane C · B64-C (follows B64) · the same, for Lane C · Lane B adds one `en.shop` block to the shared strings file, and Lane C keeps `en.captions` and its tests for G29; whichever merges second brings in `main` and keeps both · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7976777943)
- Lane A · A142 · which shared sections the local wallet pass may use · option 1: the care part of `consume`, the sandbox hooks and their tests are Lane A's, and the caption part stays with Lane C (A142-C); with `economy.wallet` off saves match `main`, `RECORDED` stays, and it is local only · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7977090917)
- Lane C · A142-C (follows A142) · the same, for Lane C · Lane A takes the care part of `consume` and the sandbox hooks and adds one `en.sandboxWallet` block; Lane C keeps the caption part and `en.captions` for G29, and asks here before needing the care part · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7977091285)
- Lane A · A143 · a set-down that #145's rule brings with the lowered head over a bed rim, from the primary review of b2ec32d · option 1: Lane S confirms and settles it inside #145 (A143-S), one further try after two because the measured gain is clear; a flag that remains after it goes to the owner, and `gate-ready` comes off #145 meanwhile · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7977091629)
- Lane S · A143-S (follows A143) · the same, for Lane S · one further try inside #145 after any Dec 24 work: confirm the placed case first, then tests for every start with no way to turn; every size, gap, time limit and ceiling stays, and a case that remains is the owner's · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7977091965)
- Lane A · A144 · how the local save writer carries #114's cases forward · option 1: #114 and its tests stay as they are; the writer ports each case to both writable shapes, and a join that does not fit takes today's path with both originals byte-identical; local only under the January hold · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7977092313)
- Lane B · B65 · whether the January start covers the small wag's local preparation · option 1: yes, once the shop sheet's checks are done and it is waiting: tests and an unwired helper in separate files, local only; no wiring, switch, contract, capture or page, and the owner sees clips first · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7977234487)
- Lane A · A145 · the local writer shows an empty visit when a join with a shape 2 copy does not fit · option 1: show and export one whole readable copy in that case, for display and requested export only; a first 8.8 flag, so correct it, keep it held and check again, and sync holds meanwhile · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7977236637)
- Lane A · A146 · how the local writer and wallet branches take in `main` · option 1: merge `main` into the local writer branch, do the A144 and A145 work there, then bring that into the local wallet branch; nothing is pushed until the hold ends, and the behaviour of #134 and #94 stays · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7977433283)
- Lane A · A147 · callers typed `SaveV1` once the writer returns the `Save` union · option 1: adapt only the type annotations in the listed files, with no cast and every assertion and robot rule as on `main`; Lane S is told (A147-S) · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7977529824)
- Lane S · A147-S (follows A147) · the same, for Lane S · for information only: the local writer widens `SaveV1` to `Save` in three robot files, types only; rules, ceilings and assertions stay, and it stays on this PC until the January hold ends · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7977530227)
- Lane A · A148 · two guests' counts joined in a synthetic storage test on unchanged `main` · option 1: no change on `main` now; by reading, ordinary play cannot make that pair, so the nearer route is checked with tests only and posted before any correction, and the binding work stays in the local writer · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7977804143)
- Lane A · A149 · the nearer route joins two guests' counts in four of four cases on unchanged `main` · option 1 as a correction aiming at Jan 3: the four cases committed first, then its own small pull request in `src/save/` that binds only to a stored key that was read; nothing dog-facing, so no PRESCREEN, and it is pushed once the Dec 24 hold ends · correction=approved · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7977918297)
- Lane B · B66 · when the new wag may pulse · option 1 for the first helper: only while the face attends to the player, easing down if that changes, with no jump and no second peak; the share of lifts it covers is posted for both dogs before any request to wire it · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7978072463)
- Lane S · S13 · one case remains in #145 after three rounds · the owner's: an 8.9 flag remains after the further try, and option 1 would accept an overlap the pre-screen held back; suggested option 1, the small version, merging only after S11's reading; #145 stays held at 7cd331d and does not go ahead by itself after 3 hours · to=owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7978143745)
- Lane A · A150 · how the A149 correction and the local writer meet · option 1: bring the A149 branch into the local writer with a merge commit and keep one implementation; after the hold A149 goes to `main` first, then `main` into #114, then into the writer · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7978153668)
- Lane B · B67 · in four walking turns the wag's addition goes on while the face turns from the player · option 1: hold it locally and let the added amount only ease down from the first step the face no longer attends; a first 8.2 flag, so correct it, test the four turns first and check again · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7978315755)
- Lane A · A151 · two device records whose wallet figures differ while they cannot be joined yet · option 1: one whole copy for Care and requested export, with no balance and no spending until both records fit; the check returns "not ready" with no number, never 0, and no new field or bound is added · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7978506722)
- Lane B · A151-B (follows A151) · the same, for Lane B's local shop sheet · the balance may be a number or "not ready": then no figure shows, never 0, and no purchase goes through; no new words for this state, and it stays local · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7978507032)
- Lane B · B68 · a per-dog stroke tracker for the wag · option 1: build it locally in its own new files, fed only by `pet` intents in active play time; a lift counts once when no contact remains on that dog, the player-only rule stays, and Lane B asks again before any wiring, contract, switch or clips · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7978556594)
- Lane A · A152 · putting `gate-ready` back on #145 after the owner's S13 answer · option 1: the label goes back at head 67f6aa2 with no other change; it starts only the screening, and #145 still needs `verify`, both reviews, its own PRESCREEN line and the end of the Dec 24 hold · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7978556927)
- Lane A · A153 · a lone readable shape 2 record whose accepted changes do not fit · option 1: the local writer's hold covers it too: the original stays byte-identical, sync holds, and the view is the whole record with the edits or the accepted view alone, never a partial list; tests first · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7978567018)
- Lane A · A154 · the dev sandbox showed a wallet figure copied from a held view · option 1: a sandbox seeded from a held view, or whose real record becomes held, shows no figure and accepts no purchase until a reset after a complete read; with `economy.wallet` off it behaves as on `main` · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7978726583)
- Lane B · B69 · a cancelled touch and a real lift send identical intents · option 1: keep the local tracker on intents alone and apart from the wag; an overlap on one dog is marked uncertain and counts for nothing later; telling the two apart needs a change in `src/input/`, asked here first · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7978726859)
- Lane B · B70 · where to tell a lift from an interrupted touch · option 1: `gestures.ts` is the right boundary, so the optional signal is tried there locally: only `pointerup` is a lift, and capture that ends early counts as an interruption; every existing input test stays, and Lane C is told (B70-C) · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7978870837)
- Lane C · B70-C (follows B70) · the same, for Lane C · for information: Lane B tries a small addition to `src/input/gestures.ts` on this PC for the January wag; the toy drag, the flick and every input test stay as on `main`, and any Dec 24 correction to the drag comes first · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7978871180)
- Lane A · A155 · who may read a balance across the end of a hold · option 1: a visit has a figure only while its own complete record is behind it; a separate visit and a sandbox that was held have none; tests first, and care, requested files and both records stay as they are · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7978964027)
- Lane B · B71 · the handoff between the stroke tracker and the wag helper · option 1: test it locally and unconnected: one release per dog, used once and only on a marked lift; an absent, stale, interrupted or uncertain signal gives no wag, and a new contact wins · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7979220496)
- Lane B · B72 · whether to prepare the render contract for confirmed lifts · option 1: a small local contract branch with one optional sixth `render` argument, accepted and unused, in `src/engine/types.ts` and `gameView.ts` only; later it is its own `contract` pull request, after the hold · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7979684395)
- Lane S · S15 · three water moments read on `main` and #144; in one, a thirsty dog stands beyond the facing limit for 4.2 s behind the dog lying in the drinking place · option 1: #144 stays as it is and the three moments stay open, not accepted; the 4.2 s stand comes back with a test and the smallest correction after #144 lands, and the scenes stay off pages and phones · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7979737971)
- Lane S · S16 · a long stand on the way to food in ordinary two-dog play that the bowl-turn correction does not shorten · option 1: it goes with the other stands held by lying toys, with no separate mending; `home.arrange` stays held until the stand reads within 210 steps and a clip of it has passed, and it is read again after S20 and A1 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7979739243)
- Lane S · S17 · lying toys hold all three stands found for the close-up, and the ordinary room shows such stands more often · option 1: G20 stays held and these stands go with the ordinary room's; counted by place, all four stay open until each reads within 210 steps on `main`, with no change to the limit, the angles or the timer · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7979740123)
- Lane S · S18 · a wait by the basket of 249 steps in all, with no single stand over 210 · option 1 for the count: a real step starts it again, as today, which is no ruling that the wait reads well; both figures go in the close-up's motion package for the owner to judge · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7979741100)
- Lane S · S20 · today's game goes past the 3.5 s facing limit about 1.5 to 2.7 times in ten minutes of play · option 1: the turn side-on before a look around, wherever the dog is, as its own small correction after the Dec 24 hold, test first on unchanged `main`; it changes motion, so it merges only after its PRESCREEN pass · correction=approved · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7979742020)
- Lane A · S20-A (follows S20) · the same, for Lane A and toys on the floor (A1) · nothing to do now: when A1 starts again after the release it is also measured on stands over 210 steps beyond 110 degrees, with the readings of S15, S16 and S17 added; `home.arrange` and G20 stay held · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7979743664)
- Lane B · B73 · who settles the shared lines of `gameView.ts` before the wag's local edit · option 1: go ahead with the `render` signature only; Lane A keeps the layout import and fallback, the held nearer-toss lines stay apart, and whichever lands later brings `main` in and runs both sets of tests · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7979764324)
- Lane A · B73-A (follows B73) · the same, for the wider-room work · for information: Lane B adds one optional, unused argument to `render` on this PC only; the layout lines stay with Lane A, and a NOTE is wanted only if its local work also changes that signature · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7979764662)
- Lane B · B74 · how a marked lift should wait for its sim step and the next real draw, before wiring the wag · option 1: no wiring now; test the disconnected handoff locally against the real `pace` and `tickClock`, pin a draw with no step and a step with a skipped draw, and post the result as a NOTE; wiring needs its own question · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7979934447)
- Lane A · A156 · four interruption cases in local item A10 that report an unhandled rejection from a mock · option 1: interrupt at a real reply at each write in turn, as #134's tests do, with every assertion kept; the forced throw becomes a private, read-only test on unchanged `main` · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7980142502)
- Lane S · S19 · a drawn head or ear reaching into the basket, a bowl or a bed's rim in some set-downs · the owner's: a turn before a set-down is new motion, and more set-downs would face away; suggested option 1 (c), its own pull request after the Dec 24 hold with its own pre-screen; it does not go ahead by itself after 3 hours · to=owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7980144645)
- Lane A · A157 · a test wrapper on `main` that does not pass on the record local A10 now supplies · option 1: in local A10 only, two lines let the wrapper take the record and pass it on unchanged; the same batch, extra meal and assertions stay, plus an A10 assertion that the extra meal's credit counts once · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7980169023)
- Lane A · A158 · the forced-throw reading: one unhandled rejection on unchanged `main`, both copies whole · option 1: `main` stays as it is and the reading goes into the A10 evidence; the private test stays on this PC, and a real browser showing such a write would be a new question · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7980233857)
- Lane S · S26 · S20's test does not show the stand on `main`, and the remedy does less than described · option 2: version A as S20 approved it, with the rope test in place of the nothing-near test, as its own small pull request that merges only after a PRESCREEN pass; version B is not approved and would be the owner's · correction=approved · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7980276978)
- Lane A · A159 · credits counted during a storage hold in the local wallet · option 1, a first 8.8 flag: correct it locally and keep it held back; the one stroke credited before the hold stays, care during the hold brings no credit, and new credits are chosen once in the joining transaction; pin 11 and 10 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7980290159)
- Lane S · S14 · five night-run readings, and a toy by the food bowl that keeps a dog from its serving about 1 time in 20 · none of the five holds Dec 24; readings 1 to 3 stay, the servings are measured with toys on the floor (A1) first, and a new resting rule for tossed toys is not approved (it would be the owner's); this closes A118-S · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7980309754)
- Lane A · S14-A (follows S14) · the same, for toys on the floor (A1) · when A1 starts again after the Dec 24 release, measure the servings on `main` and A1 side by side with #142 in both, using Lane S's test; the landing and set-down rules stay · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7980310154)
- Lane S · S27 · with the close-up on, a stroke for a dog on its way to its bowl starts a visit and the serving is not eaten · option 1: the visit is answered at once and the serving is kept for after it; a first 8.2 flag on switched-off work, built by Lane A (S27-A), corrected and screened again before G20 is switched on; `home.closeUp` stays on `room` · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7980310488)
- Lane A · S27-A (follows S27) · the same, for the close-up stay (A5) · after the Dec 24 hold and before G20 is switched on: test first that a stroke on the way starts the visit and the dog eats afterwards; with `room` nothing changes, and it is its own pull request after #142, #144, #145 and S20 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7980310812)
- Lane S · S23 · the long squeaky toy turned down for a toss because of where it starts by the back wall · the owner's: starting the toys nearer the player changes the opening picture of the home; suggested option 1, a private try with before-and-after stills on a review page after the Dec 24 release; nothing changes until then · to=owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7980563572)
- Lane S · S21 · two blinks joining on `main` about three times in ten minutes of play · option 1: the blinks stay as they are and the figures are recorded as today's, a reading and not a new bound; this closes C34-S, and a film where a joined blink reads as heavy or sleepy is still held and asked about · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7980563929)
- Lane S · S24 · the camera's clock and the frame's clock parting by up to about 80 ms when a draw starts late · neither yet: one more reading after the Dec 24 work, with slowed films of the first Care opening on `main` and in a private copy, held back; no clock, camera or bound change until then, and a timestamp on `render` would be its own contract step · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7980564407)
- Lane S · S22 · draws over 0.25 m/s as the camera clears the Care tray · option 1: the figures go to Lane B's fresh approach to the nearer fetch view (B57), with no separate correction; `camera.ts` stays clear and the lower test number is not approved; this closes the first reading of B44-S · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7980564948)
- Lane B · S22-B (follows S22) · the same, for the fresh approach (B57) · after the Dec 24 release: count the whole camera step, depth included, pin the two named steps at 390 x 844, keep the tray clearing as soon as today, and change no bound; nothing to do now · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7980565444)
- Lane S · S25 · the whole-floor view's framing box passing the screen edge by 0.5% in a staged corner on a wide screen · option 1: recorded as today's behaviour with no change, since only the framing box and never the drawn dog passes the edge; moving the wide view is not approved; this closes B53-S · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7980566009)
- Lane A · A160 · a sandbox started while the first real read is still opening shows a figure from the empty copy · option 1: such a sandbox is held, like one started during a capacity hold, until a reset after the complete read; tests first, and a sandbox started after a complete read is ready at once, as today · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7980566466)
- Lane A · A161 · a purchase accepted before a hold, crossed with a separate visit · option 1: the accepted item stays in the separate visit's file with its payment, since owned pieces are never taken back; no credits or balance there, and what the file does when it is loaded is pinned too · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7980566937)
- Lane A · A162 · loading such a file can lower another guest's spendable amount · option 1: keep the join, the payment and the floor at zero, pin all nine outcomes, and say plainly in the A10 body that a requested import brings its purchases; changing what an import includes is the owner's · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7980656688)
- Lane A · A163 · how the future Buy callback should replay a purchase · option 1: each purchase adds one piece and its payment to the record passed to `update`, with piece and price fixed when Buy is accepted; pin the already-owned and two-tab cases; Lane B is told (A163-B) · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7981376384)
- Lane B · A163-B (follows A163) · the same, for the shop sheet (D1) · when its Buy callback is connected later, it names the one piece accepted, never a whole owned list; nothing to connect now, and the January hold stands · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7981376710)
- Lane A · A164 · an older tab's accepted view raising the total paid at the cap of 99 · neither as written: keep the ordinary join, which takes the larger total and never a sum, pin its results and change nothing; a different rule for payments would be the owner's · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7981502610)
- Lane A · A165 · whether the first 22 moments of S27 are still there beside the 24 newer ones · option 1: keep both sets if the 22 exist, otherwise the 24 take their place; replay them on b7db562 first, and run both close options written out; Lane S is asked (A165-S) · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7981880008)
- Lane S · A165-S (follows A165) · the same, as a small request after the Dec 24 work · post the first 22 moments in a NOTE if they are still on this PC, or say that they are not, and add the rule that chose them; no push, code or bound change · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7981880451)
- Lane A · A166 · the saved face comparison for the wider room, where steady timing shortens the flight and the qualifying frames · option 1: repeat it on current `main` on both sides, then run the preselected toss whole if only the timing differs; the original cases, "more than 10" and the 0.1 share stay · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7982432866)
- Lane S · S28 · two dogs' drawn surfaces meeting about twice in ten minutes, because the room kept behind a dog is shorter than its body · option 1: `body.rearM` counts during a close visit only, as the correction of the B58 and B59 flag, built by Lane A (S28-A) with all G20 media held; ordinary play goes to side by side (A2); the 3.5 s facing limit stays; this closes B59-S · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7982650320)
- Lane A · S28-A (follows S28) · the same, for the close-up stay (A5) and side by side (A2) · after the Dec 24 hold: during a close visit the room behind each dog uses `body.rearM`, test first on the six visits with both dogs within 3.5 s facing away; with `room` nothing changes; the ordinary-play figures join A2's first measurement · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7982650667)
- Lane B · S28-B (follows S28) · the same, for the close-up view (B2) · the cause is the room kept behind a dog, not the camera; nothing to build now, camera code waits until Lane A's change is on `main`, and all G20 stills and clips stay held back · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7982651011)
- Lane S · S29 · a held-up dog's heading turning about 4 degrees to and fro at every step, drawn as a shimmer · option 2: the drawing-only correction in `interpolate.ts` and `gameView.ts`, aiming at Jan 3 and kept on this PC until the Dec 24 hold ends; it merges only after a PRESCREEN pass; an earlier date is the owner's · correction=approved · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7982928788)
- Lane A · A167 · five face totals at steady timing still at 10 or fewer · option 1: one separate, fixed set, the original three landings with seeds 4 to 8, written down before the first run; each group is judged over its fifteen runs, and the figures are posted here if any still falls short; evidence only · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7983054327)
- Lane A · A168 · two wider random-play records that moved after #123 · option 1: date only those two entries as following #123, with their earlier values in the note, and add the seed 2 serving check; `RECORDED` and every bound stay · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7983239305)
- Lane S · S30 · an older resting-toy check that does not know the owner's bowl-turn ruling · option 1: the check leaves out only the turn onto the food, where the gap at the toy's own size never goes below 0; it goes in whichever of #142, #144 or #145 needs a new head anyway, else with S20 or S19 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7983485166)
- Lane A · A169 · the test player in `robot.ts` still playing on the usual plan with `home.room=wider` · option 1: Lane A includes the test player's room change locally in item A7, test first; no rule, ceiling, seed or case changes, and #145's ceiling value is kept; Lane S is told (A169-S) · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7983723318)
- Lane S · A169-S (follows A169) · the same, for the owner of `robot.ts` · for information: Lane A changes the room setup inside A7, and the rules and ceilings stay with Lane S; until A7 is on `main`, robot readings for the wider room describe the usual one · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7983723747)
- Lane A · A170 · the name `home.room=wider` going away from the test player once G15 is decided · option 1: the test player stays as it is; only the new tests write both rooms out by value in all three states, and assert the width that really played · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7984201606)
- Lane A · A171 · a face level of -4.057 degrees, just under the limit, in the wider room at steady timing · option 1, a first 8.3 flag: trace the case on A7 and on a control before any edit, with everything held back; two tries at most if only A7 falls short, and no limit or rounding changes · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7984516600)
- Lane A · A172 · the control reads under the limit too · option 1: correct it for the wider room inside item A7, test first, two tries at most; the cause is named in a NOTE before any edit, today's room matches `main` on every frame, and no limit or lift constant moves · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7985425974)
- Lane A · A173 · where the lift learns which room is in play · option 1: two optional engine-internal options added with A7, local only; absent or in the usual room every frame matches `main`, no dog id sits in the condition, and it is try one of A172's two · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7985632215)
- Lane A · A174 · try one passes the rise in both orders · option 1: repeat the same A167 list once on A7 against the recorded control; the usual room matches on every frame, and in the wider room only the gaze's pitch and what follows from it may differ · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7986055642)
- Lane A · A175 · how to show clips and toy explicitly in that repeat · option 1: simulate each row once and draw the same recorded steps on two fresh rigs; the second omits the new option and must match every stored field, and the first difference is posted if it does not · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7986225376)
- Lane A · A176 · a tiny heading difference between Chrome and Node in an extra private view · option 1: draw the exact Node steps in the phone-sized browser as an extra, labelled "recorded steps", never in place of the ordinary screen; pictures stay held back · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7987392001)
- Lane A · A177 · starting local preparation for one serving shared in turn · option 1: start from b7db562 in new files only, pinning today's behaviour first; the helper only suggests a split among dogs already interested, a change of turn is one calm hand-over, and wiring, a switch name or a capture are asked about first · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7987693458)
- Lane A · A178 · a baseline case on unchanged `main` to check under 8.2 and 8.12: both dogs near the bowl for 189 steps after a toss · option 1: hold the case with its inputs and measure it read-only with the head-gap and press checks, name what holds the second dog, and post one NOTE for Lane S; the helper waits until asked again · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7987996884)
- Lane A · A179 · whether the helper study may go on with that approach as a separate case · option 1: the baseline tests and the unwired helper go on in new files; the approach goes to Lane S (A179-S), the helper must always let a serving be finished, and shared serving is not wired before the approach is settled on `main` · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7988264698)
- Lane S · A179-S (follows A179) · the same, as one more case to measure in today's game · after the Dec 24 release: after the first bite a toss draws one dog away and the other is held up beside it for 4 s; count how often on `main` and with #142, #144 and #145; no correction is approved yet · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7988265312)
- Lane A · A180 · a stand of 215 steps facing away in the standard robot run, five over the limit · option 1: it counts; Lane A reads it by place in one NOTE and edits nothing in the game, and Lane S replays it (A180-S); the local serving files may be committed · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7988775144)
- Lane S · A180-S (follows A180) · the same, as one more case for the look-around correction (S20, version A) · replay it with version A and give the reading in that pull request's body; it is no reason to take up version B or to change a limit · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7988775564)
- Lane A · A181 · whether january-local-start covers preparation for the beds · option 1: yes, resume A87 on this PC only; its points 1 to 4 first, then a read-only comparison with current `main`, and a question before another import, the A78 try or a capture; `rest.beds` and every bound stay · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7989022399)
- Lane A · A182 · a held toy's position differing at the same step as the heading · option 1: check the held toy read-only, then finish A87 and A181 locally if only that heading and that toy's position differ; anything else is a stop and a question · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7989292686)
- Lane A · A183 · whether to bring current `main` into the local bed branch apart from the later turn changes · option 1: bring b7db562 in once as its own commit; during a close visit `main`'s spacing rule decides, and the bed lines act only outside a visit with `beds-in-turn`, tests first · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7989859068)
- Lane A · A184 · two bed-on play recordings that changed after the import · option 1: check the servings first (each eaten once and credited once), then date only those two values in `BED_TURNS`; `RECORDED` and every bound stay · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7990116799)
- Lane A · A185 · servings replaced before a bite in those runs · option 1: read "once" as once for each serving that reaches a first bite; with that the figures meet A184, and only the two bed-on values are dated · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7990258930)
- Lane A · A186 · only 5 of 6 quiet visits with both dogs settled in a bed after the import · option 1: compare seeds 2 and 5 read-only and give the cause here before any change; "both dogs in a bed, both beds used" stays in every visit, and nothing from the import is committed yet · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7990371308)
- Lane A · A187 · the look at the player from #123 ends that walk, and changing it would move a safeguard · option 1: the bed branch stays as it stands on this PC, with quiet seed 2 an open case; `LOOSE_ROUTINES` and the meaning of "settled" stay, and Lane A asks before the next import once S20 and S19 are on `main` · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7990655298)

### 2026-12-22 · Check the five accepted phone choices against their recorded values ([#146](https://github.com/eatduckart/ninchendogs/pull/146), `b7db562`)

The five Dec 22 phone choices now have tests against their recorded answers. Earlier options remain available in dev mode. Ordinary play is unchanged.

- **Automated** — All 36 gate tests passed. Each omission in five disposable copies was caught by its own case. Typecheck, lint, build, 2,810 unit tests, 89 rules tests and 43 browser smoke cases passed. Three unit tests and 20 browser cases skipped.
- **Emulated** — On hosted preview `b84c235`, guest Care, Settings, save copy and import, and an offline return passed in Chrome at 390 × 844, 340 × 810, 360 × 780 with reduced motion, 884 × 1104 and 1280 × 800, and in WebKit at 390 × 844.
- **Real device** — No new device result.
- **Not checked** — No separate run of this head on a physical device.

### 2026-12-22 · Study one garden visit in daylight ([#143](https://github.com/eatduckart/ninchendogs/pull/143), `666dc1d`)

G26 round 8 adds one natural garden visit in daylight to the capture tool. The guest sill stays still. No lamp or game change.

- **Automated** — [CI](https://github.com/eatduckart/ninchendogs/actions/runs/51203258305) passed with 2,819 unit checks, 89 rules tests and 43 browser checks. Three unit cases and 20 browser cases were skipped. Both eye bounds held on every step through the visit and quiet lead-in.
- **Emulated** — One 12 s daylight study with two shadows. Preview `a05340b` checked at 340, 360, 390, 412, 884 and 1280 px in ordinary guest play. The joined blink at frames 184–195 is marked for independent review.
- **Real device** — No new result.

Independent screen, owner’s in-room choice and phone acceptance remain open.

*Log note: the independent pre-screen [passed](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7973359780) that evening, and the owner approved the look on the review page of 2026-12-23 am (`docs/DECISIONS.md`). The phone step waits for how a visit begins and ends in play (inbox C53 to C55); `home.outsideLife` stays on `still`.*

### 2026-12-22 · Evening phone choices ([#141](https://github.com/eatduckart/ninchendogs/pull/141), `feb5387`)

The room now uses outlined controls, light that follows local time and a pocket park. Keep daytime is available. Serving shows a pour when the bowl is clear and motion is on. Earlier choices remain in dev mode. The garden stays still and throwing still uses the button.

- **Automated** — Decision check, typecheck, lint, production build, 2,805 unit tests, 89 rules tests and 43 browser smoke cases passed. Three unit tests and 20 browser cases skipped.
- **Emulated** — Chrome checks covered the controls, park, four local hours, food and saved choices. On preview `98789b3` I repeated the Chrome checks and checked guest Care, Settings, a save copy and import and an offline return at those five sizes and in WebKit at 390 × 844. In WebKit, the kibble bag drew before the food. Keep daytime on and off each survived a reload at 11 pm local time.
- **Real device** — G21, G26 light and park, and G25 pour accepted on the evening phone cards.
- **Not checked** — No separate phone run of this build, device performance, screen readers or installed mode.

### 2026-12-22 · Check the Dec 24 set as phone choices become defaults ([#140](https://github.com/eatduckart/ninchendogs/pull/140), `06eb6f5`)

The Dec 24 set checks now cover choices that differ, partly match or fully match today's game. The link and both seven-tap routes check the options in force, and Gates reads today when the choices coincide. The game and defaults stay as they were.

- **Automated** — Typecheck, lint, build, 2,805 unit tests, 89 rules tests and 43 browser smoke tests passed locally. Three unit tests and 20 browser cases skipped by configuration. The two focused files passed under all 16 combinations of the four evening choices.
- **Emulated** — Hosted preview `c9725c8` at 390 × 844, 340 × 810, 360 × 780, 884 × 1104 and 1280 × 800 in Chrome, plus 390 × 844 in WebKit. Both home controls, guest care, save-copy round trip and cached offline reopen passed.
- **Real device** — Not yet.
- **Not checked** — Phone hardware and installed apps.

### 2026-12-22 · Builder questions Claude answered (8:39 am to 3:49 pm Eastern)

Copied from the inbox issue: each `ANSWER ... by=claude` posted since the previous log pull
request was put together, from 8:39 am through 3:49 pm Eastern on Dec 22 (51 answers).
Passed on to the owner (`to=owner`): C49, A131; both were looked at again after three hours (`WAITS`). A131 is settled: its `WAITS` line says nothing more is needed from the owner, and #137 has merged. C49 was answered by the owner that evening (`docs/DECISIONS.md`, 2026-12-22). *(Brought up to date in the log of 2026-12-23, as inbox answer A134 asks.)* Carried `correction=approved`: none. Carried `after=3h`: none.

- Lane C · C43 · a moving start inside the tap area that added distance from its closing milliseconds alone · option 1: yes to both, the earlier fast example becomes 21.14 cm and the turn check covers the tap area; read from the press or the first moving report after a rest, tests first · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7953084615)
- Lane A · A110 · the morning log passed over #66 · option 1: #135 stays as it is and merges under the rule; #66, its State entry and three Checklist rows go in the next log, and Lane A checks that log before it merges · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7953953315)
- Lane A · A111 · when to make the one "accepted set" recording · option 1: one recording, made once the Dec 24 set is settled (the owner's phone answers are in, or 10 am Eastern on Dec 24), in the flip pull request that completes the set; it never holds up a flip · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7954551850)
- Lane A · A112 · a stand at a bowl in the linen-box run on the joined head of #123 · option 1: the pre-screen looks at that moment, and a stand at the bowl still counts under G4; match only that exact head, with `verify`, both reviews, its PRESCREEN pass and a green or running deploy · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7955614204)
- Lane C · C44 · how to follow up the approved light, lamps and bird · option 1: one capture-only pull request, G26 round 7, with lamps and bird as separate cards; dogs at ordinary speed with only the time of day compressed, no switch change, and nothing added to the Dec 24 set · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7955784953)
- Lane B · B58 · two dogs' surfaces meeting on 25 draws of a close visit · option 1: a first section 8 flag (8.2, 8.9): fix the behaviour, keep everything held back and screen again; pin the visits, measure with the ordinary room camera too, and look for a camera path in scratch only · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7956110897)
- Lane A · A112-2 · the pre-screen of #123 passed and did not look at the linen-box moment · that does not hold the merge: the moment needs `home.arrange` on, which is off for everyone; match the screened head once `review/second` succeeds and the deploy run is green or running · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7956111558)
- Lane A · A113 · whether #123 may merge with the linen-box look still open · neither yet: the second review asks the owner whether the facing limit counts for a dog standing on its visit to a bowl, and only that answer settles it; this replaces A112 point 1 and A112-2 point 2 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7956136469)
- Lane S · A113-S · the stand by the basket in two clips of #123 · Lane S takes one reading for the close-up's motion page, reading only: the same start on `main` and on the head, measured to `viewerPoint`, with steps and stands counted apart · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7956137196)
- Lane B · B59 · the ordinary room camera shows the same contact · option 1: the camera is not the cause, so no camera path is shaped around it; Lane B finishes the count and posts it as a NOTE, and Lane S checks the spacing (B59-S) · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7956322034)
- Lane S · B59-S · the spacing behind that contact · Lane S takes one more reading after any Dec 24 work, reading only: two visits on `main` and on the head, in both close options, comparing the head spaces with the surfaces as drawn · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7956322841)
- Lane C · C45 · a blink that began 0.008 s past its bound in a 24 fps study · option 1: 120 Hz view steps for round 7 only, saving every fifth frame; every bound stays, one fresh set of all six is made, and no take is chosen by its blink figures · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7956639791)
- Lane A · A114 · a new export in a shared contract file inside #137 · option 1: Lane A opens the small `contract` pull request with `gatesEverChosen()` and its storage tests now, and #137 does not merge while its diff still changes `src/config/` · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7956640760)
- Lane S · A114-S · the same, for the builder of #137 · wait for Lane A's contract to merge, bring `main` into #137, and move the checklist rows from the shared log into a comment · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7956643032)
- Lane A · A115 · two entry cases read on the bundle of #137: seven taps at `?dev=0`, and storage that takes only part of the set · option 1: the builder of #137 settles both in the push that brings in the contract; #137 does not merge at that head, and Lane A repeats both readings on the next · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7956824833)
- Lane S · A115-S · the same, for the builder of #137 · tests first for each: dev mode stays on through the one reload after seven taps at `?dev=0`, and when storage accepts only part of the set none of it is kept · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7956825611)
- Lane B · B60 · whether Back may take the approved outline look while the camera work is held · option 1: give Back the approved look on the local controls branch after any Dec 24 work, tests first and only inside `outline`; nothing new is chosen · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7956861762)
- Lane C · C46 · the evening light reaching zero up to half a second after 17:00 · option 1: #136 stays capture-only, the raw figures go in the notes as "within half a second of 17:00", and the screens go on; no game edit · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7957073414)
- Lane A · A116 · a 239-step stand in the linen-box run on the new head of #123 · option 1: it does not hold #123, since it is the same on `main` and needs `home.arrange`, which is off; match the new head only with `verify`, both reviews, its own PRESCREEN pass and a green or running deploy; `home.arrange` goes on no page or phone until that stand reads within 210 and a clip of it has passed (point 3) · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7957378183)
- Lane S · A116-S · that stand on the way to food · Lane S takes one reading after any Dec 24 work, reading only: what holds the dog there, and whether the bowl-turn correction would settle it · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7957378793)
- Lane C · C47 · whether the caption wording may resume · option 1, as local work only: once #136 has its PRESCREEN pass, with every Dec 24 task first; no pull request or package for G29 until the Dec 24 hold ends, and the Jan 3 date stays · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7957636235)
- Lane C · C48 · all six lamp films held at the pre-screen (8.3) · option 1: one measured lighting try for Jan 3, the second under C13, changing only `local-clock-lamps`; fresh key-pose stills come first, and until then that option goes on no page or phone · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7957840180)
- Lane A · A117 · storage that fits five overrides while six options are in force · option 1: six options in force count as the whole set, so that case does not hold #137; this replaces "read all six back" in A115-S · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7957934393)
- Lane A · A118 · four robot jobs that stopped in one night run · option 1: Lane S takes the five readings (A118-S); it counts as one stop with no rerun, a stopped night job is not in the merge rule, and every ceiling stays · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7958001172)
- Lane S · A118-S · the five robot readings · reading only, after #123 and #137: first the two that Dec 24 could meet, then the other three, each replayed on `main` and on the head of #123 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7958001798)
- Lane A · A119 · the look after the hand lifts, read again once #123 had merged · option 1: it counts as settled in the simulation by #123, with no further reading; the kept toss and the visit boundaries still need their own rulings · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7958297227)
- Lane A · A120 · a toss kept while a serving is being enjoyed · option 1: no change now: the meal finishes, the stay keeps its 20 s from the lift, and the kept toss has its turn after; the checklist row says so plainly for the owner to judge · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7958363865)
- Lane A · A121 · a touch mark kept from an earlier visit when no lift arrived · option 1, local work only, after any Dec 24 work: paired tests first, then one small fix once the spacing reading (B59-S) has its answer; Back ends the contact, not the stay · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7958364538)
- Lane B · A121-B · the same, for the local close-up controls · tests only, after any Dec 24 work: every opening queues `attend` before the first `pet` start, and cancel, fold, hidden page, blur and Back each send exactly one `pet` end · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7958365250)
- Lane A · A122 · whether the parked return during set-down may resume · option 1: resume it locally after any Dec 24 work, since #123 is on `main` and the owner said yes to B38; its conditions stand, tests first and behind `home.closeUp` · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7958378801)
- Lane C · C49 · the four-lamp look after its second try · the owner's: the 8.3 flag still shows after two tries, and a new direction would replace a look approved that morning; suggested option 1, the lamp option and the visitor pause; it does not go ahead by itself after 3 hours · to=owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7958722242)
- Lane A · A123 · roster keys showing in a private test diagnostic · option 1: change only the new test's wording and counts and keep everything local; compare numbers and true or false values, never keys or names; a first 8.6 and 8.11 flag · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7958740861)
- Lane B · B61 · a 20 s check that began during the opening call · option 1: pin the opening call and the settled visit as two separate tests; no behaviour changes, and the 0.001 m bound is not widened · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7958870583)
- Lane A · A124 · a first CI stop on #137, in two seven-tap cases that never saw their reload · option 1: the builder of #137 finds the cause and corrects it (A124-S), and Lane A takes an independent local reading; no rerun and no merge of that head · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7958949125)
- Lane S · A124-S · the same, for the builder of #137 · find the cause first, logging the time of each tap; if the test's own pacing is the cause, correct only how the test taps · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7958949839)
- Lane B · B62 · a single step in the opening case · option 1: it counts as making room under A5 and is pinned with the opening case; the radius is read from the pack, and the step answers the other dog, never the hand · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7958950630)
- Lane A · A125 · how far the return work reaches · option 1: keep the room's distinction and pin both cases, with no more behaviour edits: a toy the visitor chose itself adds nothing to the player's actions, a toss adds one, and a long stroke keeps its standing posture · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7958966101)
- Lane C · C50 · the garden visitor inside the Dec 24 set · option 1: the visitor comes out of the set until its in-room step is cleared, done by the builder of #137 (C50-S); it returns in its own small pull request after a PRESCREEN pass and the owner seeing it in the room · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7959184693)
- Lane S · C50-S · the same, for the builder of #137 · take `home.outsideLife` out of `RELEASE_SET`, tests first, so the set has five entries; no change to `src/config/`, a default or a stored choice · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7959185424)
- Lane A · C50-A · the same, for the merge · #137 gets one more head; the six-option head does not merge, and the A115 repeat and the A124 reading are made on the next · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7959187492)
- Lane B · B63 · a longer pause before a kept toss is fetched, seen only with a stand-in pair · option 1: pin the paired check with the shipped packs; the stand-in case gets its own reading in the simulation, by Lane A (B63-A) · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7959340371)
- Lane A · B63-A · that reading · reading only, after any Dec 24 work: what holds the visitor between its look at the ball and setting off about 23 s later · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7959340892)
- Lane A · A126 · the shipped pair shows no such pause in 256 seeds · option 1: Lane B's shipped-pair check goes ahead, and Lane A writes this test locally after the Dec 24 work, posting step by step what unchanged `main` does · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7959654803)
- Lane A · A127 · the shipped pair shows it too when placed · option 1, as a local trial after the Dec 24 work and not yet an approved correction: only a toss kept from a meal holds for a clear side, the dog carries on as usual meanwhile, and a call or stroke still comes first · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7960021468)
- Lane A · A128 · two long stands turned from the viewer in the close-up stay · option 1: G20 stays held and Lane S reads these turns after the Dec 24 work (A128-S); the owner's A92 answer already asks that they read within the 3.5 s limit first · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7960364275)
- Lane S · A128-S · those stands · one reading after the Dec 24 work and A118-S: three seeds against 210 steps on `main` with #122 and #123 in, saying what holds each turn · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7960364826)
- Lane A · A129 · a second toy picked up while the ball is still marked as held · option 1: it goes to Lane S (A129-S), since it matches a finding that already has an approved correction (S9, finding 1); a separate G20 hold until that is on `main` · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7960365331)
- Lane S · A129-S · the same · seed 139 joins that correction's tests in both close options; the S9 conditions stand, its PRESCREEN line included · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7960365813)
- Lane A · A130 · the later cases of the local trial · option 1: the trial stays local and parked, and the later cases get their own reading after the Dec 24 work; the phone row now says "up to about 22 s" · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7960366272)
- Lane A · A131 · #137 still at its six-option head an hour after C50-S · the owner's: that builder session was idle and no saved task wakes it, so only the owner can restart it or open another; suggested option 1, the same session does C50-S, and the head does not merge meanwhile; it does not go ahead by itself after 3 hours · to=owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7961303362)
- Lane A · A132 · the phone checklist after #137 merged · option 1: #137 goes in the next shared log, with a State entry from its two description texts, its three Checklist rows, and guidance on "Back to today" and "Try the Dec 24 set" · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7967164838)

### 2026-12-22 · Start dev mode on the Dec 24 set ([#137](https://github.com/eatduckart/ninchendogs/pull/137), `4e3f087`)

Entering dev mode starts a device on the Dec 24 set, so `https://ninchendogs.com/?dev=1` can be shared as one link. By link, the set is stored before the game loads. By seven taps on the version label, the set is stored and the page reloads once. A device that has stored any choice keeps it, "Back to today" included, and with dev mode off nothing changes for anyone. The set turns on five options: outlined controls, light that follows local time, pocket park, food pieces and the pour. The garden visitor is not in it (inbox C50-S). No change to `src/config/`, to a default or to a stored choice.

- **Automated** — The unit suites, typecheck, lint and the bundle build passed locally. New tests hold the set to five options with a fresh device on `still`, keep an earlier visitor choice, and cover storage that keeps only part. `verify` passed on the merged head `dd4bccc`.
- **Emulated** — The link test, both seven-tap tests and the dog tap test passed in installed Chrome at phone size.
- **Real device** — Not yet.
- **Not checked** — WebKit, the preview and the night run, by the builder.

*Log note: put together from the pull request's description and its comment for head `dd4bccc`, as inbox answer A132 asks; the pull request carries no "State entry" heading.*

### 2026-12-22 · Turning to the player with toys beside it, and fewer long stands ([#123](https://github.com/eatduckart/ninchendogs/pull/123), `9d85230`)

**Turning to the player with toys beside it, and fewer long stands.** A dog whose turn a lying toy holds makes it the other way round, or after one small step. A dog going after a toy no longer stops and starts beside it, one held up facing away turns and looks at the player, and a turn the other dog holds is made as soon as there is room. During a close visit both dogs stay within the facing limit in all sixty visits. Automated: over 240 played sessions, stands of over 6 s where a dog keeps trying 291 to 168, over 10 s 82 to 45; held back-turned turns over 3.5 s 106 to 47; no hello missed in 300 openings; every robot rule kept over 69 hours of play. The longest stands remain (36 s) and wait on A1. Emulated: 23 clips screened by their maker; the independent pre-screen is on the inbox. Real device: not yet. Not checked: the preview.

### 2026-12-22 · Study the four lamps and an evening visit on the sill ([#136](https://github.com/eatduckart/ninchendogs/pull/136), `5b8637e`)

G26 round 7 adds a motion study of the four lamps and a separate ordinary visit to the evening sill. The pocket park is outside. Daytime, the painted garden and the still sill remain the defaults.

- **Automated** — CI passed with 2,739 unit, 89 rules and 40 browser checks. Three unit and 14 browser cases skipped. Both timing limits held at 120 Hz through the full visit wait.
- **Emulated** — Compared four key poses and screened six films, one a full visit from the first approach. Lamps alone in every steady evening and night picture. The ordinary change finishes within half a second of 17:00. Preview `d50c831` walked at 340, 360, 390, 412, 884 and 1280 px including both camera modes.
- **Real device** — Not yet.

Independent screen, motion choices and phone checks remain open.

*Log note: the independent pre-screen of this package read held later that day (`PRESCREEN pr=136` on the inbox); the six films are on no page.*

### 2026-12-22 · Read whether this device has a stored gate choice ([#138](https://github.com/eatduckart/ninchendogs/pull/138), `49517df`)

Added a read-only helper ahead of the dev-mode entry work in #137. A stored choice includes “Back to today”. Unavailable storage keeps the current settings. The helper has no game caller here.

- **Automated** — Local and CI each passed 2,720 tests with 3 skips. Typecheck, lint, build, 89 rules tests and 40 browser smoke cases passed.
- **Emulated** — Guest care, settings, offline return and saving and loading a copy passed in Chrome at 390, 340, 360, 884 and 1280 wide and in WebKit at 390 wide.
- **Real device** — Not yet.
- **Not checked** — The change to dev-mode entry in #137.

### 2026-12-22 · Aim a little further with a flick ([#133](https://github.com/eatduckart/ninchendogs/pull/133), `5d611fd`)

G24 adds up to 60 cm of aim to a quick, straight movement at lift. A slow drag, pause or turn back keeps the point under the hand. Clear paths still decide where a toy can land. The Toy button and keyboard stay available. The default remains `button`. The four films [passed the independent pre-screen](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7955346193) for a look decision.

- **Automated** — Typecheck, lint, build, 242 focused tests, 2,708 unit tests and 40 browser checks passed locally. Three unit and 14 browser cases skipped. [CI run 51075912235](https://github.com/eatduckart/ninchendogs/actions/runs/51075912235) passed `verify` and `preview` on `15e9f77`. The combined build `130c220` includes eight tests from #134. In all, 2,716 unit tests passed with three skips, 89 rules tests passed and 40 browser checks passed with 14 project skips. Repeating 79,806 requests kept all the earlier counts.
- **Emulated** — Replayed all four recorded inputs and camera histories on `15e9f77`. Checked #133 build `130c220` in Chrome from 340 to 1280 CSS px. A quick flick on an open line added 60 cm. The side pair landed together. Also checked pauses, turns, a second touch, cancellation, both fold directions locally and the ordinary button and keyboard. Desktop WebKit 27.2 at 390 × 844 gave the same landing differences with a mouse.
- **Real device** — None yet.
- **Not checked** — The owner’s motion and phone choices, physical touch and folding, installed play, accessibility, sound, heat and battery. The nearer view follows the Dec 24 release under B57.

### 2026-12-22 · Builder questions Claude answered (1:30 am to 7:41 am Eastern)

Copied from the inbox issue: each `ANSWER ... by=claude` posted since the previous log pull
request was opened, from 1:30 am through 7:41 am Eastern on Dec 22 (73 answers).
Passed on to the owner (`to=owner`): S10, B38, B57. Carried `correction=approved`: B48, A107. Carried `after=3h`: none.

- Lane B · B31 · an earlier Pet request that opens a visit after a new throw from the floor · option 1: move only that cleanup into the shared toss request, just after the held-toy guard, in the controls pull request; note Lane C first, clear the visit only when a throw is accepted, test four cases, and the B29 and B30 camera work comes first · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7939827856)
- Lane B · B32 · a way for the approved camera correction to see past a companion on the same line · option 1: an eased sideways step on the player's side, only when the usual lift cannot clear the companion within 30 degrees; the direct-line check stays as written, every bound stays, and any remaining reading is posted here · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7939904588)
- Lane C · C26 · long frame intervals near a drag launch in the timings for #121 · option 1: the clips stay held for the pre-screen, the switch stays off, and the timing is measured again with one browser at a time on a quiet computer; #121 need not wait for a performance decision, and no timing, clearance, camera or test changes · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7939984035)
- Lane B · B33 · the straight line cannot clear a companion's tall greeting within 30 degrees · option 1: the existing test stays exactly as written, and a new check asks for a clear line to the chosen dog's whole head and low face in both orders; step aside only by the smallest angle that clears, take the greeting's height and reach from pack data, and it is still one try · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7940036004)
- Lane A · A93 · two blocking points from the primary review of #122 on contact in the close-up · option 1: correct only those two points in #122, tests first, with everything held back; it is a first 8.2 flag and uses none of the A92 correction; repeat all 60 visits in both close options, no filming while B29 is open, and the new head needs both reviews · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7940133943)
- Lane S · S10 · a correction to S9 finding 2: the tested cause of two dogs standing by a full bowl is a toy holding one dog's small turn at its bowl · the owner's, as it changes the remedy approved in S9-2; suggested option 1: that dog takes the same small step of at most 20 cm, then eats; until then the pinned test stays local and the step aside is paused; it does not go ahead by itself after 3 hours · to=owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7940407878)
- Lane C · C27 · the first drag costs more than the Toy button because its path search is longer · option 1: #121 goes on to review with the switch off and the search stays as it is for now; report both sets, alternate the two builds in quiet samples since the button also read slower than on `main`, a faster search is a later separate pull request, and the first launch on a phone is a named row · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7940716185)
- Lane B · B34 · whether nine red unit cases while the camera correction is being written use up its one try · option 1: finish the correction; red cases while it is written are part of it, and the try counts at the first full run of code whose unit cases are all green; no case is loosened or rounded, no push before the full run, and stills stay held back · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7940738471)
- Lane C · C28 · how a quick flick aims a little further along the floor · option 1: compute one aimed floor point as the finger lifts and send it in the two existing fields; a comment-only contract pull request goes first, at most 0.6 m extra within today's aim limits, tests first, its own pull request after #121 behind the drag switch, in review by noon Eastern on Dec 23 or it is the first thing to drop · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7940821843)
- Lane A · A94 · which lane opens the comment-only contract that C28 needs · option 1: Lane C opens it; Lane A keeps the slot free and stays with #122; it is one contract pull request apart from the feature, with `verify` and both reviews on the head that merges, and Lane A opens it only if Lane C asks in a note · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7940903211)
- Lane B · B35 · a visit that begins with the head already partly behind the companion in the room view · option 1: the clear view of the head is asked of the close view itself, so an overlap already in the approved room view is not a reading against this correction; pin that visit, the overlap on the way in may not peak higher or clear later than today, list every such visit, and the full run is the one try · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7941043842)
- Lane C · C29 · whether a 0.5 ms median difference on the Toy button holds the merge of #121 · option 1: record it as inconclusive, with no further timing work in #121; put all readings in the request notes beside the earlier set, compare the two builds again if a later commit changes the button's search, and merge only with `verify` and both reviews on the same head · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7941290246)
- Lane A · A95 · the daytime smoke reports, kept for seven days with pictures and traces when a job stops · option 1: Lane S takes the daytime reports as its own small pull request and Lane A makes no workflow change; pushes go on, smoke checks run locally before each push until that change is on `main`, and a kept report is never linked, attached or quoted · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7941509849)
- Lane S · A95-S (follows A95) · the daytime smoke reports, kept with pictures and traces when a job stops · Lane S is asked for a small pull request of its own, apart from #126: test first on unchanged `main`, then both workflows keep text only (title, step, file and line) or upload no report; every smoke test stays, both reviews before the freeze at noon Eastern on Dec 24, and reports already kept stay unopened · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7941510333)
- Lane B · B36 · a near pair where the sideways step meets the wall and the resting head is still covered · option 1: the G20 distance means the size as drawn, so the camera may ease a little nearer, only when the sideways step meets the wall and only as much as clears; pin the case first, every bound stays, add a held-back still at the shortest distance, and it remains one try · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7941567391)
- Lane B · B37 · how to show separation in a side-stepped view when the earlier checks describe only a vertical lift · option 1: the rule is complete separation, and side by side meets it; the earlier fixtures and checks stay as written, stepped-aside views need separate rectangles on one axis and zero coverage in the full depth comparison, and the angle at the head stays at most 30 degrees, unrounded · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7941617754)
- Lane A · A96 · a second changes verdict on #122: the visited dog can stand up under the hand when the companion sets off during the sit · option 1, in #122 only: tests first with both dogs home in both close options; a running tuck counts as the visit only where the review names it, the A92 turn and every bound stay, repeat the 60 visits and the joined trial, and if the flag remains after this try, stop and ask · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7941993781)
- Lane A · A97 · play credit that is not kept when a close-up begins during a return already setting a toy down · option 1: a small test-first follow-up to A5, after #122 and then #123 are on `main`, only for a touch while the set-down is already moving; pin the 12 returns first, play counts once, it needs both reviews, and it does not hold up the phone try · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7942496639)
- Lane B · B38 · the one approved camera correction is used and a reading remains · the owner's: the close-up stays off for Dec 24; suggested: one more test-first, camera-only correction, every bound kept, aimed at Jan 3 if its stills are not cleared on Dec 23; until then option 1: no camera change, a read-only count, then G21 and the nearer toss view; it does not go ahead by itself after 3 hours · to=owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7942606074)
- Lane C · C30 · a held drag in an unsupported window shape that delays a later Toy button request · option 2: a small test-first follow-up right after #121 and before flick speed, since no supported phone shape reaches this; pin the late choice first, only requests held for a usable view stand aside, it needs both reviews, and flick speed keeps the time set in C28 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7942643019)
- Lane A · A98 · the order of Lane A and Lane S work after the camera reading in B38 · option 1: A92 and S7 keep their order and #122 goes on with the close-up switch on `room`; push the A96 work and mark it ready after a green `verify` and a preview walk, #123 follows, the A97 step is parked, and no filming, stills, phone request or switch change · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7942645522)
- Lane A · A99 · which lane supplies the contract for a new option id on the toss view switch · option 1: Lane A opens the small contract now with the exact id `nearer`, appended after `stay`; `widen` stays provisional and decided, the new id looks the same as `widen` until Lane B's feature lands, tests first, both reviews, and a note to Lane B when it merges · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7942817086)
- Lane B · B39 · G21 round 2: a dark wordmark fill inside the white keyline, and filled room symbols · option 1, inside `outline` only: compare the wordmark before and after at phone size, and if the change is hard to see add one clearly stronger sample for the owner to choose; icons take the paper token as fill, 3:1 throughout, the design notes are updated, then held-back stills and a fresh page with no flip · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7942819706)
- Lane C · C31 · keeping a pickup-only phone check while flick speed shares the same switch · option 1: both requests may run together; the pickup-only check uses the #129 preview; #129 merges first without speed and its preview is kept until Dec 26, speed is its own pull request and package, and if the owner chooses pickup by itself a small reviewed pull request takes speed away before the switch is decided · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7943979219)
- Lane B · B40 · how the view learns of the nearer choice through the flight and the fetch · option 1: an optional `nearerToss` on the view options, in its own small contract with both reviews, then the feature; absent or false means today, the shell reads the choice once per load, the dev label changes in the feature, `widen` stays decided with no flip, and G21 comes first · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7944380468)
- Lane A · A100 · which lane opens the `nearerToss` contract after #130 · option 1: Lane A opens it after #130 merges, with the shape from B40 point 1; #122 comes first, one contract at a time, a note to Lane B when it merges, and if Lane B has already opened it, it stays with them · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7944467443)
- Lane B · B40-A (follows A100) · which lane opens the `nearerToss` contract after #130 · Lane A opens it once #130 has merged, so Lane B opens no second one; if it is already pushed, keep it and say so in a note; build the feature after Lane A's note that it is on `main`, G21 carries on first, and the rest of B40 stays with Lane B · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7944470512)
- Lane A · A101 · an offline home that did not open in two extra WebKit visits on the #122 preview · option 1: compare first, reading only, at least five fresh WebKit visits each on live `main`, the #122 preview and an unrelated preview; if `main` shows the same, #122 is marked ready with the figures in its body and a new question follows; if only #122, or unclear, it stays a draft; no worker, cache or offline change · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7944550087)
- Lane A · A102 · the WebKit comparison stays unclear; whether #122 goes on to review · option 1: mark #122 ready for review with the close-up switch on `room`; the body carries the whole record, called unsettled and emulated only, and says how each visit went offline; if either stop returns before the merge it goes back to draft, and no worker, cache, check or bound changes · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7945074646)
- Lane S · A102-S (follows A102) · the two WebKit observations from the #122 comparison · Lane S takes both beside its offline check, reading only: the home not opening offline twice on one preview, and zero cache counts with an active worker once on each of three previews; post what the night run shows, and a worker, cache or offline change needs its own question with a test first · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7945075270)
- Lane C · C32 · how to present quick flicks that often land at the same spot or nearer · option 1: keep C28 as built, and let the card say plainly how often a quick flick lands further, with shares beside the counts for each roster, called practice counts; the card offers pickup by itself as the other choice, and no clearance, landing or bound changes · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7945427017)
- Lane A · A103 · whether the primary review's note on the look after the lift holds the merge of #122 · option 1: answer the four notes in the body, and #122 goes on once the second review succeeds; say that a toss kept for later can wait through the stay; after #123, a read-only check on the joined head, and the look after the lift and the kept toss each get a ruling before any motion page or phone try · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7945447028)
- Lane A · A104 · two visit boundaries from the second review of #122: a tucked mark returning on re-entry, and a room stroke renewing the stay · option 1: both are settled with the paired controls before any motion page or phone try, with no edit now; Lane B confirms the order of touches, cancelling and Back in words, both count as reachable until then, and a leave intent would need its own question and contract · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7945827358)
- Lane B · A104-B (follows A104) · two visit boundaries from the second review of #122 · Lane B is asked to check four things in its local close-up controls, reading only, and post them in one note: whether every opening sends the visit before the first stroke, whether every tap on a dog is an entry, whether a cancelled touch always ends the stroke, and what Back sends; no edit, push, filming or new contract · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7945827825)
- Lane A · A105 · how to count a night run in which two robot jobs stopped, and which lane reports it · option 1: one attempt of one run counts as one stop, however many of its jobs stopped, so no owner note is due; Lane S reports the two readings apart, a stopped night job is not in the merge rule, and no rerun or ceiling change · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7946167862)
- Lane S · A105-S (follows A105) · the two robot readings in the stopped night run · Lane S takes each as its own item, reading only: a toy held for 65.7 s against a ceiling of 65, and 215 s in one place against a ceiling of 190; replay both locally on both commits, post each cause in words, both ceilings stay, and a change to the game needs its own question first · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7946168428)
- Lane C · C33 · a later blink where two blinks meet, seen after the landings in the speed films · option 1: end all four films with eyes open before the later blink, at one set length after the lift, recording a new visit and never trimming; write the interval in the screening notes, repeat the reading on unchanged `main` with every switch off and post it as a new question, and everything stays held back until then · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7946168917)
- Lane C · C34 · on unchanged `main` the two blinks opened fully between, unlike the earlier slow-drag reading · option 1: the films go on under C33 and the shared eyelid question moves to Lane S; 2.4 s after the lift stays the end for all four, the screening notes carry both sets of figures, and everything stays held back with no lid, timing or clip edits · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7946471108)
- Lane S · C34-S (follows C34) · two blinks that can meet during a standing idle clip · Lane S takes one eyelid reading on unchanged `main`, every switch off, reading only, after the robot readings and any Dec 24 work: for each dog, how often an ambient blink joins the clip's own blink and how long the eyes stay partly closed; post the figures as a new question; no lid, blink timing, clip or bound change before then · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7946471620)
- Lane C · C35 · whether the pickup films are recorded again now that the G21 outline change has merged · option 1: keep the exact #129 preview and its matching pickup films; both request notes name their build and say that only the throw is compared; do not push to #129 without need, mark it ready, the merge needs both reviews, then keep its preview and film the speed on a branch with #131 and #132 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7946531402)
- Lane B · B41 · where to answer two review notes about shared comments on the toss view · option 1: put the detail in the implementation comments and leave both shared types as they are; the pull request body lists the two shared comments as unchanged, with the reason, the rest of B40 stands, and Lane A tidies the readiness wording later · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7946619740)
- Lane A · B41-A (follows B41) · where to answer two review notes about shared comments on the toss view · one small wording item for Lane A, with no hurry and no pull request of its own: when a contract next changes the engine types for another reason, the readiness comment takes the wording the primary review suggested; comment only, and Lane B's nearer view goes ahead in the meantime · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7946620271)
- Lane B · B42 · loose toys that reach just beyond the screen edge in the first Nearer projection · option 1: checks first, then Nearer makes room for the loose toys while choosing and for the landing spot through the fetch; it never shows more than Widen, its aim stays steady while a toy is chosen, every bound stays, no-room counts sit beside Widen's under the C21 limits, and captures stay held back · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7947064992)
- Lane B · B43 · Nearer reaches Widen's zoom in most choices because of the tray height · option 1: test the gain with the measured tray first, then clear the tray with the same above-tray calculation, for Nearer only; Widen, stay and the follow keep exactly the same framings, the height is set once as choosing starts, and if most choices still reach Widen, stop and ask before filming · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7947240039)
- Lane B · B44 · eight draws on the unchanged follow camera over the 0.25 m/s per draw bound as Care opens · option 1: the follow camera stays as it is in G24, and Lane S reads the Care opening on `main`; Nearer meets 0.25 in every step where it is asked for, held or easing back, a step above 0.25 elsewhere may stand only when `main` gives the same value at the same step, and no test, limit, easing or wait changes · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7947401312)
- Lane B · B45 · the long squeaky toy often finds no room on desktop with Widen today · option 1: report each size and the totals, and leave the shared path as it is; show Nearer beside Widen per toy, size and timing for both rosters, a Nearer count over the C21 limits comes here before filming, and Lane S takes the desktop reading on `main` · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7947401762)
- Lane S · B44-S (follows B44) · the follow camera as Care opens, and the long squeaky toy on desktop · Lane S takes two readings on unchanged `main`, reading only, after the Dec 24 work: eight draws over 0.25 m/s with a peak of 0.2816 as Care opens, and no room in 26 of 59 choices for the long squeaky toy at 1280 x 800; post each as its own question with a test, and no bound, easing, path or wait change before then · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7947402187)
- Lane A · A106 · which lane reads the night run's 500 ms reload case, where counted care was not kept in Chromium · option 1: Lane A reads only this 500 ms case and Lane S keeps the rest of its browser report; time each step in local guests on both commits, also with software drawing or a slowed processor, say whether the write was unfinished or finished and not read back, and post the figures before any correction · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7947402554)
- Lane B · B46 · steps above 0.25 as Care opens that differ on Nearer · option 1: trace and pin these steps first, then change only Nearer's own framing and its handoff; 0.250141 is over, with no rounding; start the follow camera on `main` from the same state, and if the cause is shared Follow or needs an easing change, stop and post the figures; no push or filming meanwhile · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7947479254)
- Lane B · B47 · on desktop Nearer's no-room share is over 0.2 and a three-dog side case appears · option 1, with one fallback: where Nearer cannot meet the rules on a screen, it is exactly Widen there; pin the side case first, settle the phone sizes and B46 before desktop, choose by screen and tray as choosing starts, and the page names every size that keeps Widen so the owner can decide · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7947526943)
- Lane B · B48 · steps over 0.25 confirmed in the shared follow camera · option 1: the G24 push and filming wait while Lane B makes the shared Follow correction in its own pull request, check first on unchanged `main`; only the joint step of zoom, slide and rise is held inside 0.25 while the tray clears, no bound, wait or existing check changes, two tries, and it merges only after a cleared pre-screen · correction=approved · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7947613267)
- Lane S · B48-S (follows B48) · the steps over 0.25 in the shared follow camera · Lane B now has the first reading of B44-S, with an approved correction, so Lane S leaves that one with Lane B; the desktop toy reading stays with Lane S, and Lane S keeps the camera file clear until the correction has merged · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7947614850)
- Lane C · C36 · whether the filming and push hold in B48 covers Lane C's speed work · option 1: the hold covers only Lane B's nearer view, and the speed work goes on with Widen; film the fourth clip, open the speed pull request for review by noon Eastern on Dec 23 with both reviews, give the largest change of camera speed per draw in each film, and films stay held back until a cleared pre-screen · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7947690128)
- Lane C · C37 · camera speed-change readings over 0.25 in all four speed films · option 1: the films stay held while the readings are compared with `main`, and the branch may open as a draft for its checks; log one row per camera call with its own time step, repeat the inputs with no speed and with a Toy-button throw; if it shows only with speed, correct it in B5, and if also on `main`, post a new question · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7947983119)
- Lane B · B49 · a case where limiting only the one draw over the bound comes too late · option 1, tests first, since looking ahead could change runs that are good today: show the case on unchanged `main`, the usual path runs on underneath, rejoining stays under 0.25 with no overshoot, no toss is judged or sent while the two views differ, and this is the first of the two tries in B48 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7947983557)
- Lane B · B50 · which readings to pin, since the earlier case needs the Steadier arc switch on · option 1: pin both readings over 0.25 taken with every switch off, and carry on with the one shared correction; the new reading stands in for the earlier case in B49 point 1, the usual-timing run is pinned as one that stays identical, and the Steadier arc case stays as its own check that must also end under 0.25 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7948056826)
- Lane B · B51 · what the written 60 Hz rule means at other draw rates · option 1: apply the rule by elapsed time (15 m/s²), strictly under 0.25 at 60 Hz, using the camera's own step; every existing check stays as written, the close-up view keeps its stricter reading, report both figures at four rates with the same first clear draw as today, and include one run with uneven steps · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7948162234)
- Lane C · C38 · the excess shows on `main` too when measured on the drawn clock, and not by the camera's own step · option 1: make four new films, and the speed work goes on; each film's camera step and its steady 60 Hz repeat stay strictly under 0.25, all columns go in the screening notes, each film is watched frame by frame for an uneven camera move, and Lane S reads the two clocks · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7948176536)
- Lane S · C38-S (follows C38) · the camera's clock and the drawn clock can differ within a draw · Lane S takes one reading on unchanged `main` with every switch off, reading only, after the Dec 24 work: report the difference per draw at normal speed and with a slowed processor, and whether an uneven move can be seen; post it as a new question with a test, and no clock, camera or bound change before then · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7948177022)
- Lane B · B52 · the 30 Hz rejoin cannot meet B51 point 3 as it was worded · option 2: new wording stands in for B51 point 3, which was an added check and not a written bound: every draw stays strictly under 15 m/s² by the camera's own step, each draw over that on `main` comes lower than today, no run's peak is higher than today, runs inside the bound stay identical, and this is the second try · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7948373264)
- Lane A · A107 · counted care not kept through a quick reload, shown on unchanged `main` · option 1: a small correction in the save store only: read the guest pointer once, ask for both copies together and write both together, test first on unchanged `main`; the one transaction, backup and save shape stay, the second review is required, and it is in review by noon Eastern today or aims at Jan 3 · correction=approved · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7948552618)
- Lane B · B53 · a developer-only three-dog desktop reading where a framing box just exceeds the right edge on `main` · option 1: record it as today's behaviour, on its own line and kept in the totals; it does not hold B48 or G24 by itself, it stands only while every draw of that visit is identical to `main`, no limit, angle, path, tray or test changes, and Lane S reads it on `main` later · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7948838969)
- Lane S · B53-S (follows B53) · a developer-only three-dog desktop reading at the right edge on `main` · Lane S takes one more reading on unchanged `main`, reading only, after the Dec 24 work: find why the held view does not take in that box, and say whether the two-dog home can ever reach it; post it as its own question with a test, and keep the camera file clear while Lane B's correction is open · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7948839399)
- Lane B · B54 · the second try stopped: one interrupted return clears the tray a draw later than `main` · option 1: hold the correction and G24 and measure read-only, with no third try granted yet; for both later draws, check whether a change strictly under 0.25 can clear the tray on the same draw as `main`, report it without building it, and post that as a new question · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7948839766)
- Lane C · C39 · whether the hold on G24 in B54 covers #133 · option 1: C36 and C38 still apply, and in B54 "G24" means Lane B's nearer view only; mark #133 ready once its package holds the four new films and all columns; it merges on `verify` and both reviews since it is switched off, while the review page still needs the pre-screen line · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7948884896)
- Lane B · B55 · a read-only result shows both later draws can clear on time; one more try is asked for · option 1: one further try, the only one; pin both cases first, change only a draw where a corner would otherwise clear later than on `main`, and B48 to B52 all stand; if anything does not hold, the next step is the owner's; if all holds, the correction opens by itself and merges only after a cleared pre-screen · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7948930245)
- Lane C · C40 · a turn back inside the 100 ms window that adds extra aim when input is dense · option 1: #133 goes back to draft now and the change is made there, test first; pin the turn back and the stationary case, keep the same 150 ms and speed curve with at most 160 samples, add the quick lift on the built bundle, and the new head needs `verify`, the walk and both reviews, in review by noon Eastern on Dec 23 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7949172182)
- Lane A · A108 · after the first save change, one meal count was still not kept in an untimed visit · option 1: finish the paired sets, then up to 12 timed 500 ms visits on the new head, meals first, reading only; post the figures as a new question before any second correction and before the pull request is ready, though it may open as a draft for its checks; the time set in A107 stands · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7949351423)
- Lane C · C41 · whether a restart after a pause counts as a new flick · neither option as written: a restart after a pause can count as a new flick only once it has run for the existing 35 ms, and a shorter one gives the exact point; test first, a quick flick straight from the press stays as it is, no constant changes, and it goes in the same new head as C40 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7949531390)
- Lane B · B56 · a second departure after a complete return, where `main` itself again exceeds the bound · option 1: a fresh over-limit step on `main` after a complete return is its own correction; it counts as fresh only when position and speed both match `main` exactly first, every rule for the first return covers the second, the diagnostic stays, and this is a reading of the rules, not a further try · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7949719596)
- Lane B · B57 · the one further try did not meet every condition with three dogs · the owner's: a fresh approach to how the camera moves is not for this answer to grant; suggested option 2, after Dec 24: today's view stays for the Dec 24 release, then one fresh approach aims at Jan 3 with every limit kept; the correction and the nearer view stay held meanwhile; it does not go ahead by itself after 3 hours · to=owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7950226467)
- Lane A · A109 · whether the first save change in #134 goes to review while one untimed meal count was still not kept · option 1: the A107 change goes to both reviews as it stands, with no further edit; walk the preview and mark #134 ready before noon Eastern today or it aims at Jan 3, the body says "fewer waits", merge by the rule on that exact head, and Lane A reads the 500 ms cases in the next night run · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7950730849)
- Lane C · C42 · whether a drift within 1 px counts as resting for the flick reading · option 1: yes, 1 px measured from the first resting report, with the 50 ms and 35 ms kept; a drift of exactly 1 px counts as resting, tests first with both reviewers' examples, a moving start from the press adds 36.23 cm again, and the new head needs `verify`, the walk and both reviews by the time set in C28 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7951251696)

### 2026-12-22 · Shorten the wait to save counted care before a quick reload ([#134](https://github.com/eatduckart/ninchendogs/pull/134), `dfa1086`)

Guest saves now read the ownership pointer once and queue each pair of requests together in the same transaction. The quick reload check on a slow device remains open under 8.8.

- **Automated** — Typecheck, lint, build, local tests and CI verification passed.
- **Emulated** — At 500 ms without timing probes this head kept 11 of 12 counts and bonds. One meal returned zero. All 18 timed visits on this head kept both. The preview walk passed at five Chrome sizes and 390 × 844 in WebKit.
- **Real device** — Pending.
- **Not checked** — The next Linux night run and real phones.

### 2026-12-22 · A different toy can still use the wide view ([#129](https://github.com/eatduckart/ninchendogs/pull/129), `a5207ab`)

A released drag waiting for a usable view leaves another toy's choice of view alone. Dragging stays off.

- **Automated** — Before the join, `56b4d2e` passed 2,541 unit checks (three skips), 89 rules checks, 38 browser cases (10 project skips), lint, typecheck and build. All 92 local checks of the shell and queue passed. All 864 pairs agreed on timing after the ordinary wait. After #122 merged, 770 local checks and the drag smoke passed. On `198a806`, CI passed 2,600 unit checks (three skips), 89 rules checks and 38 browser cases (10 project skips).
- **Emulated** — Settings build `737e9fb`. Six Chrome sizes from 340 wide to desktop. Guest controls, keyboard and focus, cancellation, dragging and throwing. The second toy went on the next step after its click on both long resize visits. Repeated all of these on `872d09b`, with both long visits again serving the second toy on the next step.
- **Real device** — Not yet.
- **Not checked** — Physical folds and owner acceptance.

### 2026-12-22 · Describe the optional nearer view for a toss ([#132](https://github.com/eatduckart/ninchendogs/pull/132), `11d52d1`)

The view options now describe the optional `nearerToss` flag for G24. The shell and camera still use the wider view for both `widen` and `nearer`.

- **Automated** — Typecheck, lint, local tests, recorded play, build and CI verification passed.
- **Emulated** — Guest play, settings, offline return and save copy passed in Chrome at five sizes and WebKit at 390 × 844.
- **Real device** — Pending.
- **Not checked** — Framing in the proposed view.

### 2026-12-22 · B1 · Paper fill and darker letters in the room (G21 round 3) ([#131](https://github.com/eatduckart/ninchendogs/pull/131), `0843b8d`)

Filled the Settings gear and Care palm and strengthened the wordmark inside its existing edge. The outlined treatment keeps dark ink over light paper in both themes, including on hover, focus and opening Care. Labelled controls remain provisional.

- **Automated** — Typecheck, lint and build passed. 2,502 unit and pack tests, 89 emulator tests and 39 browser tests passed. 2 unit and 12 browser cases were skipped.
- **Emulated** — All five sizes, four day parts, both themes, focus return, safe-area spacing, enlarged text and forced colours in Chrome. Walked the hosted preview at the same five sizes on `0.1.0 · 4a49a50`. The preview walk covered guest play and the same four treatments, including safe areas, 200% text and keyboard return. These fresh browser profiles blocked service workers.
- **Real device** — Not yet.
- **Not checked** — Physical phones, installed modes and owner acceptance.
- **Next** — Independent pre-screen and the G21 look choice, then the phone step.

### 2026-12-22 · Settle with the player during a close visit ([#122](https://github.com/eatduckart/ninchendogs/pull/122), `a9afb42`)

A5 adds the close-up stay. A hand by the tucked paw keeps the visit going as the companion sets off, looks around or chooses a rest. The visitor gives room and returns to ordinary plans after lift. G20 stays on `room`. The toy stands in A92, the after-lift look and the kept toss in A103 hold motion and phone review.

- **Automated** — Typecheck, lint, 2,587 local tests with 2 skips, production build, CI verification including 89 rules tests and all three browser jobs, traces, contact checks with both actors and both sets of 60 visits passed for the stay. The companion’s toy cases are listed above.
- **Emulated** — 20 earlier private sequences. Walked the hosted preview at five Chrome sizes and 390 × 844 in WebKit. Both close options were checked through reload in Chrome at two sizes.
- **Real device** — Pending.
- **Not checked** — The eventual joined head of #123, paired controls and camera, private film of the sit, owner acceptance. WebKit offline return remains unsettled. The comparison is above.

### 2026-12-22 · Add a nearer choice for the toss view ([#130](https://github.com/eatduckart/ninchendogs/pull/130), `4d7074a`)

G24 has a dev choice named `nearer`. It asks for `widen` until the camera comparison lands. Ordinary play stays on `widen`.

- **Automated** — Gate and shell tests, recorded play, the full local suite and CI verification passed.
- **Emulated** — I checked guest play at five Chrome sizes and one WebKit size, plus the dev choices on reload at two Chrome sizes.
- **Real device** — Pending.
- **Not checked** — The nearer camera and phone decision.

### 2026-12-22 · Daytime browser checks keep plain text only ([#128](https://github.com/eatduckart/ninchendogs/pull/128), `eaced05`)

A stopped smoke job used to keep pictures, traces and page copies for seven days, and its log could quote the page. `pr.yml` and `deploy.yml` now keep one text file, and the log says the same: the case, how it ended, and the lines of our own tests. Every check, retry and limit stays, and the live deploy job is unchanged.

- **Automated** — Typecheck, lint and 68 nearby unit tests passed. The 48 smoke tests are listed unchanged. Two cases left unmet on purpose, run locally before and after, showed names and page copies before and none after.
- **Emulated** — The whole smoke run passed in installed Chrome at three sizes, with 10 cases left out by the tests themselves.
- **Real device** — Not yet.

Not checked: a stopped job on GitHub. Reports kept earlier were not opened or deleted.

### 2026-12-22 · The built game in real browser engines, every night ([#126](https://github.com/eatduckart/ninchendogs/pull/126), `a018d45`)

Two jobs in `night.yml` play the built game in Chromium and WebKit: quick reloads, two tabs, hide and return, folds, lost graphics, slow and offline visits, an update, and a 20 minute stay. No game change.

- **Automated** — Typecheck, lint and 357 nearby unit tests passed. The day's 48 browser tests are listed unchanged.
- **Emulated** — All 24 cases passed in installed Chrome at 390 x 844, most of them also drawn in software on four processors. WebKit has not been run.
- **Real device** — Not yet.

Not checked: the jobs on GitHub, WebKit, the 20 minute stay. Two notes for the game: a reload within a few frames of a count can come before the device write, and a busy slow device may not be offered an update until it comes back after an hour.

### 2026-12-22 · Pick up a loose toy by dragging ([#121](https://github.com/eatduckart/ninchendogs/pull/121), `8ce9741`)

G24 keeps the Toy button and adds pickup, cancellation and a single throw from the hand behind `play.dragToss`. The release point and the player's usable view stay with the request through retries. A dog taking the toy ends the gesture. The switch stays on `button`.

- **Automated** — Typecheck, lint, build, 2,529 unit checks (three skipped), 89 rules checks and 38 browser checks (10 project skips) passed. All eight ordinary recorded runs unchanged. Checked low flights, retries, room and landing in two fixed samples.
- **Emulated** — Hosted preview checked at 340, 360, 390, 412, 884 and 1280 px. The local gesture and landing checks covered 24 throws. The earlier pre-input turn under B25 remains with stability. Builder checked all 644 pictures in four held clips.
- **Real device** — Not yet.
- **Not checked** — Real touch and fold behaviour, installed play and the owner's motion and phone choices.

### 2026-12-22 · The point chosen when a drag ends ([#127](https://github.com/eatduckart/ninchendogs/pull/127), `d54763c`)

B5 clarifies the two comments on `aim` before the flick step. No type, value, switch or behaviour changed.

- **Automated** — Typecheck, lint, 116 local checks, identical module output without comments, CI and preview passed.
- **Emulated** — Hosted `8c2b3b0` at six sizes, G24 options fit, button throw and landing.
- **Real device** — Not yet.
- **Not checked** — Speed and direction of a flick on a phone.

### 2026-12-22 · Individual food pieces in the bowl ([#125](https://github.com/eatduckart/ninchendogs/pull/125), `66687a0`)

Ordinary play now shows kibble, salmon, chicken and biscuits in their own shapes. Serving is still instant. The earlier heap remains available in dev mode.

- **Automated** — Decision check, typecheck, lint and 167 tests passed.
- **Emulated** — Preview checked at five Chrome sizes and 390 × 844 in WebKit. The four foods drew the expected shapes in the Chrome checks.
- **Real device** — Owner approval recorded on the G25 shapes card.
- **Not checked** — A separate device run of this head or acceptance of the pour.

### 2026-12-22 · A robot player for the checks and the night ([#119](https://github.com/eatduckart/ninchendogs/pull/119), `a523b15`)

A seeded player uses the whole simulation and the real shell, and 43 rules are read at every step against ceilings set a little above today's largest readings. A short run is part of the unit tests; `night.yml` plays an hour in each of six homes every night and writes a job summary.

- **Automated:** typecheck, lint and the whole Vitest suite pass; every rule is proved to see steps that do not keep it.
- **Emulated:** none.
- **Real device:** not needed.
- **Not checked:** the workflow on GitHub, drawing, sound, touch and real browser storage. Someone needs to read the night's summary each morning.

### 2026-12-22 · Builder questions Claude answered (6:21 pm on Dec 21 to 1:12 am Eastern)

Copied from the inbox issue: each `ANSWER ... by=claude` posted since the previous log pull
request was opened, from 6:21 pm Eastern on Dec 21 through 1:12 am Eastern on Dec 22 (87 answers).
12 were passed on to the owner (`to=owner`): A56, A62, A66, S1, A78, B21, A83, B23, A92, S9-2, B29, B30. 2 carried `correction=approved`: B15-S, S9.

- Lane A · A55 · how cached tracks and an offline reopen behave on two builds · option 1: a reading-only comparison of ordinary visits in disposable browsers, results posted on the issue; no code, check or switch change, and `home.arrange` stays `off` · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7930104253)
- Lane A · A56 · a possible correction for offline music · option 2 until the owner answers: keep today's behaviour and the phone checklist and hold any correction; suggested to the owner: option 1, as its own test-first pull request · to=owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7930359992)
- Lane A · A57 · the larger mat has no placement under today's clearances · option 1: keep every clearance, make a look-only engine study of the larger mat on open floor for the next fresh page, and hold the in-game size until a placement is agreed · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7930579270)
- Lane A · A58 · a first section 8.3 reading on how the eyes show in the study stills · option 1: a more front-facing standing angle in the study only, the same for both dogs, every still held back and screened again; this counts as try one · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7930810591)
- Lane A · A59 · a detail in the study stills and which coats to show · option 1: check the source privately on an unchanged scene, then use both plain coats in the capture study only; game defaults stay as they are, and this is the second try · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7931043085)
- Lane A · A60 · whether #89 and #99 may merge now · option 1: the owner's later loop-1221 answer applies, so Lane A merges both after re-checking each head; merging #99 turns nothing on and the G26 switches keep today's values · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7931312582)
- Lane A · A61 · tidying the previews of merged and closed pull requests · option 1: one batch may cover merged and closed-unmerged previews, keeping `live`, the test channel, every open pull request, anything `gate-ready` and any channel still in use · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7931313055)
- Lane A · A62 · a detail that also shows in today's build · option 1 for now: the game, the locked assets and the seasonal default stay as they are and every example stays private; suggested to the owner: review it for the Jan 3 release · to=owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7931313424)
- Lane B · B13 · what Lane B works on while B5 holds for #66 · option 1: once the B5 rehearsal is checked, work on the approved #83 camera try and return to B5 as soon as #66 merges; no combined pull request and no early page · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7931313835)
- Lane A · A63 · whether the A2 work may be pushed as a backup · option 1: push a neutral snapshot tonight as one new commit on top of public `main`, code only, wording read first; no label, pull request or merge, and `move.sideBySide` stays on `today` · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7931761186)
- Lane A · A64 · which preview the phone runs use for #94 · option 1: #94's own preview, whose keep line until Dec 26 is already on the issue, so nothing is added; record the build id for each phone run · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7932041496)
- Lane A · A65 · sharing the 14 from #66 and its place in the merge order · option 1: all 14 stay private and #66 follows #94 with both switches off; the fourth low throw, a first 8.4 flag, is replayed with both options off · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7932042005)
- Lane C · C12 · whether rule 11 covers new work · option 1: rule 11 is only for work that existed solely on this PC tonight; new work follows the normal pull request flow, starting with the G26 key poses as a draft, and `home.daylight` stays `daytime` · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7932043041)
- Lane C · C13 · a first 8.3 and 8.9 flag on the evening lamp light · option 1: keep the two shades by the arch, add a matching lamp on each side wall toward the player, and screen again; only `local-clock-lamps` changes and everything stays held back · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7932043443)
- Lane B · B14 · reduced-motion tracking in the close-up camera · option 1: include the reduced-motion correction in the one approved camera try, regression case first, the whole head in frame at all six sizes and every bound kept; #83 stays a draft · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7932043764)
- Lane C · C14 · which gate number `captions.variety` takes · option 1: G29 is free and goes to `captions.variety`; a text-only package fits the page, the switch arrives in a contract pull request, and approving the text flips nothing · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7932230130)
- Lane C · C15 · a baseline for the ten-minute caption counts · option 2: a documented ten-minute replay at a guest's ordinary pace over several listed seeds, the same for both options; 61 and 25 are quoted as the owner's figures only · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7932457312)
- Lane A · A66 · the second-opinion loop has reached its allowance · option 1: #94 stays held and unchanged while #66 and #91 carry on, merge order #94, #66, #91; suggested to the owner: restart the loop on its documented models · to=owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7932693894)
- Lane A · A66 · the second opinion for #94 and #107, answered again · in place of the earlier A66 answer: no restart is needed, a separate Claude reviewer takes over under loop-1221; #94 stays held until its second review succeeds; #102, #104, #105 may merge · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7932765586)
- Lane A · A67 · where the two play keys join the Dec 24 set · option 1: keep the two keys off #66 and add them in a small follow-up once #66 and #105 are on `main`, the pre-screen has cleared and the owner has approved the look · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7932901231)
- Lane B · B15 · Escape pressed early in the Food or Toy picker · option 1: keep B5 on scope and record the comparison (9 of 10 without B5, 10 of 10 with it); the early Escape case goes to the stability lane as B15-S · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7933646254)
- Lane S · B15-S (follows B15) · Escape pressed before the picker's first choice has focus · a small correction for the stability lane: Escape closes the Food or Toy picker even then, test first, in its own pull request with both reviews · correction=approved · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7933646554)
- Lane A · A68 · whether a visible idle pose counts as standing · option 1: it counts as standing, so the seed 80 visit reads 211 steps, one over the bound, and A5 stays held; repeat it once the ordinary-turn correction is on `main` · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7933646876)
- Lane B · B16 · an idle pose drawn inside a toy chase · option 1: count the idle pose, 6.07 s, as standing about and send the baseline to the ordinary-turn work as B16-S; B5 stays independent and opens once #66 merges · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7933647178)
- Lane S · B16-S (follows B16) · one more case for the ordinary-turn correction · adds a test case, not a new approval: seed 7, a 6.07 s idle inside a toy chase, confirmed on unchanged `main` first, with the owner's conditions standing · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7933647512)
- Lane B · B17 · a possible reading on one pair after the #83 camera try · option 1: merge #83 switched off, hold the G20 stills, then measure the pair privately, tests first; if confirmed, one camera-only try, and `home.closeUp` stays on `room` · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7933679369)
- Lane A · A69 · reopening the route to the beds in A3 · option 1: bring `main` into A3 and finish the route behind `rest.beds` with the direct walk to the step; one try, test first, everything held back, aiming at Jan 3 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7933679679)
- Lane A · A70 · how #110 merges while its stills stay private · option 1: mark #110 ready and merge it by itself under the rule, keeping `gate-ready` on; the stills stay private until its PRESCREEN line and `home.arrange` stays `off` · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7933680013)
- Lane A · A71 · how to split the newer save shape work · option 1: a separate reader-only pull request from `main`; every shape 2 write stays in the held A9 writer, shape 1 is the only shape written, and it merges after the Dec 24 release · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7933722698)
- Lane A · A72 · whether A3's bed route gets another try · option 1: one more narrow, test-first try under loop-1221 rule 8, only while walking to a chosen bed with the switch on; the pull request opens after #66 merges · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7933840643)
- Lane C · C16 · who gives #109 its second opinion · option 1: the saved `review-second` task covers #109 at this head; keep it ready without pushing, then merge with the head matched once `review/second` succeeds · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7934009711)
- Lane A · A73 · whether A70 applies to #110's new head · option 1: A70 applies to the new head; the merge follows fresh checks and a primary review on that head and does not hold for the PRESCREEN line, while the stills stay private · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7934218234)
- Lane A · A74 · a first section 8.11 reading in the output of two tests · option 1: correct the wording in the two tests with neutral labels, using "first" and "second" for the two dogs, keep everything held back, and check the output again · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7934223830)
- Lane A · A75 · whether the existing breathing note needs new wording · option 1: keep the note as it is, since it names only the developer-only test pack, and carry on with the held-back A3 pose screen; A72's one try is now used · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7934457454)
- Lane S · S1 · one try at a toy that does not move, inside #111 · option 2: it needs the owner's word before #111 merges; suggested: option 1, on at merge once this head has a cleared PRESCREEN line; #111 stays open and unmerged meanwhile · to=owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7934996353)
- Lane A · A76 · how clearly both dogs show while settled in the beds · option 1, as a check only: measure breathing and both eyes of each dog on the drawn picture at all five widths; the pair, camera, room, beds and route stay as they are · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7934996804)
- Lane B · B18 · a gap in the recorded frames for B5 · option 1: correct the local recorder only, keep both exports held back, and record again at normal speed; never fill or repeat a frame, and no game, timing, test or bound changes · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7935031631)
- Lane A · A77 · what an explicit Save a copy holds beside a shape 2 record · option 1: it holds the visible Care view as shape 1, with shared Care fields from a valid shape 2 record; originals stay byte-identical and importing shape 2 stays declined · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7935032157)
- Lane A · A78 · keeping both dogs easy to see on a wide screen in A3 · option 1: A3 is held with `rest.beds` on today's value until the owner chooses; suggested: option 2, one further test-first try for the wide view, for the Jan 3 release · to=owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7935311630)
- Lane B · B19 · a delay the first time Care opens · option 1: the first-open delay goes to the stability lane as B19-S and B5 carries on; no drawer or timing change in B5, and footage is never cut, filled or slowed · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7935322195)
- Lane S · B19-S (follows B19) · a pause of about 150 ms as Care first opens · one case to measure for the stability lane, with no correction approved yet: confirm it on unchanged `main`, find the cause, then ask with the smallest change and its test · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7935323056)
- Lane A · A79 · what Save a copy shows when the full Care join does not fit · option 1: try the full Care join first; otherwise show and export one complete readable copy, shape 1 first, then the main copy, then its backup; never a partial list · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7935553990)
- Lane A · A80 · when the reader-only pull request opens and merges · option 1: open it as a draft now and keep it a draft until the Dec 24 release and the deploy change are both complete; then bring in `main` and get both reviews · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7935679725)
- Lane A · A81 · how the wider-room branch catches up with `main` · option 1: bring current `main` in with a merge commit, no history rewrite and no forced push; repeat the earlier checks in all four combinations; this aims at Jan 3 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7935846303)
- Lane A · S2 (follows A66) · which ready pull requests may merge · #103 first, then #109: both have everything the merge rule asks for and any awake lane may merge them; #111 follows once its second opinion succeeds, ahead of other sim work · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7935969564)
- Lane A · A82 · gaze test cases for the raised seat in both rooms · option 1: keep every original gaze case with its default and add explicit-layout cases for the raised seat in both rooms; a test setup difference, not a try under A21 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7936033861)
- Lane A · S4 (follows S2) · three more pull requests ready to merge · #111, then #112, then #109 may merge in that order, by any awake lane, re-reading the newest deploy run each time; #111 goes ahead of other sim work · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7936092996)
- Lane B · B20 · a close-up camera reading at one frame cadence · option 1, the read-only replay only: compare `main` and the candidate at that exact cadence and post the figures; no further camera correction is approved and `home.closeUp` stays on `room` · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7936118350)
- Lane B · B21 · a further camera try for the brief tracking lag · this is the owner's, since the height share is the same on `main` and the candidate; suggested: option 1, one test-first, camera-only correction; meanwhile `home.closeUp` stays on `room` · to=owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7936311039)
- Lane B · B22 · whether the small wag can be prepared now · option 1: prepare it locally, tests first, wag only, for both dogs standing and seated; no wiring, switch, captures or pull request yet, and the Dec 24 queue comes first · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7936311456)
- Lane A · A83 · another try for the 211-step visit in A5 · this is the owner's, as the earlier tries are used with no measured gain; suggested: option 1, one test-first correction for the companion during a close stay; A5 stays held · to=owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7936407668)
- Lane A · A84 · who replays and who corrects the long stands of a petted or called dog · option 1: Lane A runs the opening-call comparison read-only and posts the figures; the correction stays with the stability lane as A84-S · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7936452864)
- Lane S · A84-S (follows A84) · more cases of a petted or called dog's held turn · adds test cases, not a new approval: seed 8 entry 2 as the main case plus two more, each confirmed on unchanged `main`, the cause found before any change · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7936453197)
- Lane B · B23 · how a dragged toy looks while the finger is down · this is the owner's, as hiding the toy is a new look; suggested: option 1; meanwhile build the part both options share, a throw straight from the hand for a dragged toss · to=owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7936511346)
- Lane A · A85 · a short sample count in a gaze fixture under steady timing · option 1: repeat the exact fixture read-only on current `main` in both rooms and both timings; add evidence only if the sample count by itself is short, and report every count · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7936526007)
- Lane B · B24 · whether #113 needed a second opinion when it merged · option 1: confirmed, it did not; the risky-path list grew about 15 minutes after its merge, so no retrospective review is needed and `play.dragToss` stays on `button` · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7936543060)
- Lane S · B24-S (follows B24) · the merge audit's use of today's risky-path list · a small loop-tooling correction: judge each merge by the list in force when it merged, test first, in its own small pull request with both reviews; the merge rule stays · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7936543534)
- Lane B · B25 · a long idle inside a toy chase, the same with button and drag · option 1: the case stays with the stability lane (B16-S, updated in B25-S) and the drag work goes on separately, pickup first, then flick speed · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7936552628)
- Lane S · B25-S (follows B16-S) · the B16-S case still shows after #111 · an update, not a new approval: it reads 6.07 s with the button and the drag alike, so it belongs with the turns still to be corrected, looked at beside A84-S · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7936552990)
- Lane B · B26 · how a held drag keeps its aim until the toss goes · option 1: an optional `aim` on `TossTarget`, in its own small contract pull request ahead of the pickup; absent means today's behaviour and `RECORDED` is unchanged · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7936564751)
- Lane S · A84-S2 (follows A84-S) · what holds the turns in Lane A's figures for A84-S · mostly a toy lying near holds the turn; two cases are held by the other dog and are treated apart, asking first before any change to how one dog makes room · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7936565179)
- Lane C · C17 · who posts the owner note for #112 · option 1: Lane C posts the note for #112 now, after checking none is there yet; #111's note stays with Lane A, and #109 merges next when the deploy run is running or green · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7936615804)
- Lane A · A86 · who posts the owner note for #111 · option 1: Lane A posts it once, exactly three lines with no dog's name, after checking that no such note is already there; #112 stays with Lane C · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7936622636)
- Lane A · A87 · a switch-on recording that differs after bringing in `main` · option 1: update only the extra switch-on recording (quiet beds, seed 3) once the cause is confirmed, with a dated comment; `RECORDED` and every other recording stay as on `main` · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7936632233)
- Lane A · S5 (follows S4) · two more pull requests ready to merge · #107 and #109 may merge, by any awake lane; the close-up goes first for Dec 24, and the stability lane's toy-turn work comes after its clips and pre-screen · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7936731674)
- Lane A · A88 · two test differences after #111 · option 1, once the replay shows that approved changes on `main` cause both: set the A18 pair as an explicit starting scene and date only the seed 4 switch-on recording · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7936793660)
- Lane A · S7 (follows S5) · the order of the close-up stay and the stability lane's sim work · the close-up stay goes first: the toy-turn branch and the water visits do not merge or open before A5 is on `main`; #107 merges when it suits the close-up · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7936809942)
- Lane C · C18 · how the scene learns that a toy is in the hand · option 1: an optional `toyInHand(toy)` on `GameViewOptions`, in its own small contract pull request after #109 and B26; absent means every toy is drawn as today · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7936983556)
- Lane C · C19 · what a dragged toy does when there is no clear way · option 1, for dragged toys only: a clear way through the air from the hand, or the existing two-second pause and the no-room line, with the toy back on its spot · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7936983975)
- Lane A · A89 · who posts the owner note for #107 · option 1: the lane that merges #107 posts one three-line note right after the merge, at the matched head; no pre-screen is needed, and the close-up's next step goes first if the two meet · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7936984368)
- Lane C · C20 · a dog nudging a toy during a drag · option 1: a nudge does not end the drag; the toy stays in the hand and the release holds until the motion ends, while a dog taking the toy ends the drag and shows it · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7937160402)
- Lane B · B27 · what supplies the G20 motion clips · option 1: the controls paired with A5 supply the G20 motion (entry, stroke, stay, Back); B3 stays separate and does not hold the page, and motion follows the owner's answer on the stills · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7937318821)
- Lane C · C21 · whether a dragged ball may roll in · option 1: air only for every drag, with no roll in for the ball; C19's limits stay, and the count is repeated on the built sim, per toy, for two and three dogs · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7937617176)
- Lane C · C22 · a drag released while the view is not usable · option 1: a released drag holds through an unusable view and goes at the first usable one, still or moving; only the drag is held, and button tosses go exactly as today · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7937681822)
- Lane C · C23 · the Stay view count with two dogs reads over the limit · option 1: carry on with air only and today's camera and repeat the count on the built sim; the limits do not move, and Stay at 24.26% is written as over · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7937694621)
- Lane A · A90 · a blink interval reading at 30 fps · option 1: compare first on unchanged `main`; the value kept during a blink is not open time by itself, so it is not yet a flag, and no engine, timing or bound changes · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7937812796)
- Lane A · S8 (follows S7) · #106 and the use of the PC tonight · #106 has everything the merge rule asks for and any awake lane may merge it; the close-up comes first on the PC too, and heavy stability runs pause when a lane asks · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7937854947)
- Lane A · A91 · when #116 merges · option 2: merge #116 under the merge rule as soon as its head qualifies, once `review/primary` succeeds; the morning additions can go in their own pull request · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7938308857)
- Lane A · A92 · another correction for the companion's stands in A5 · this is the owner's, as the one further correction is used with no measured gain; suggested: one more test-first correction for the stands no toy holds; A5 stays held · to=owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7938309132)
- Lane C · C24 · a dragged ball with no room for the usual flight · option 1: for a dragged ball only, try the low lobs from the hand after the usual flight search, and never the flat roll; the Toy button's ball still rolls in · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7938309438)
- Lane S · S9 · a toy set aside during play (finding 1) · approved as a correction in its own small pull request, test first on unchanged `main`; it brings back the approved set-down by the player and opens after A5 is on `main` · correction=approved · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7938386102)
- Lane S · S9-2 (follows S9) · both dogs standing by a full bowl (finding 2) · this is the owner's; suggested: one test-first correction where one takes a calm step aside, the other eats, then the first has its turn; no source change until then · to=owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7938395286)
- Lane C · C25 · the order of the close-up and the pickup work · option 1: the close-up merges first wherever the work meets, and the pickup does not hold for parts that are held or not ready; it opens once C24's counts are within the limits · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7938465635)
- Lane S · A92-S (follows A92) · the companion's toy-held stands in the close-up · the owner has answered A92: the stability lane's toy work settles them; add the listed close-up cases, A5 merges first, every bound stays, and both reviews and a cleared pre-screen are needed · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7938505617)
- Lane B · B28 · how #120 merges with extra poses still to measure · option 1: #120 merges switched off and the extra poses are measured privately afterwards, read-only; the eight stills hold for the pre-screen line, the merge does not · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7939010571)
- Lane B · B29 · the raised view past a companion and the chosen dog's face · this is the owner's, as B21's one camera correction is used; suggested: one more test-first, camera-only correction; meanwhile #120 merges switched off and `home.closeUp` stays on `room` · to=owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7939238614)
- Lane B · B30 (follows B29) · further close-up readings that need the same camera correction · this is the owner's, as one decision with B29; suggested: widen that one correction to cover them; until then option 1: controls carry on in draft and all motion filming holds · to=owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7939379066)

### 2026-12-22 · Keep the close view clear past a companion by the player ([#120](https://github.com/eatduckart/ninchendogs/pull/120), `0f5826c`)

B2 · G20 · Keep a clear view past the nearer companion and maintain standing size through a late draw. Camera and tests only. `home.closeUp` stays on `room`.

- **Automated** — Typecheck, lint, build, 2,434 unit and pack cases (one skipped), 89 rules cases, 38 browser cases (ten skipped). Exact cadence replay and 144 posed depth comparisons clear.
- **Emulated** — Local production build and Hosting preview `754b330` (1,066 hosted readings, verified against the PR head) across six sizes. Both orders, ordinary and reduced motion on 48 live entry visits and 48 separate companion visits. Four running key poses and four private placement checks held for G20.
- **Real device** — Not yet.
- **Not checked** — Controls paired with A5, motion approval and owner phone acceptance.

### 2026-12-22 · A per-toy question for the view ([#118](https://github.com/eatduckart/ninchendogs/pull/118), `e73a563`)

B5 adds an optional `GameViewOptions.toyInHand` reader and a type check. Nothing in the running game reads it yet. The pickup follows under `play.dragToss`.

- **Automated** — Typecheck, lint, shell, view, input, recorded traces and production build.
- **Emulated** — Hosted preview #118 (Settings build `f1d6cdf`, includes `61a8ff6`) at six sizes, button throw and landing after changing and resetting G24.
- **Real device** — Not yet.
- **Not checked** — Pickup, cancellation, safe launch and phone feel follow separately.

### 2026-12-22 · The merge audit reads the lists of the day ([#117](https://github.com/eatduckart/ninchendogs/pull/117), `7fd9e2c`)

Each merge is judged by the path lists on `main` just before it. Automated: one new script test, 52 in all; self-test 72 ok. Emulated: not applicable. Real device: not applicable. Not checked: a saved task's run.

### 2026-12-22 · B5 contract · A waiting drag ([#115](https://github.com/eatduckart/ninchendogs/pull/115), `2ebea8e`)

Extended the pending toss target with an optional aim. The Toy button continues to omit the field. Lane C takes pickup next.

- **Automated** — Typecheck, lint, production build, 62 focused and 89 rules tests passed. One timing reading exceeded the bound during the full local run and passed in isolation. CI verify passed.
- **Emulated** — Local Chrome at six sizes, including reduced motion. Hosted preview passed at the same six sizes.
- **Real device** — Not yet.
- **Not checked** — Installation, phone acceptance and the later runtime change.

### 2026-12-22 · Working rules for the Dec 24 and Jan 3 releases ([#106](https://github.com/eatduckart/ninchendogs/pull/106), `5941eae`)

D37 to D40, the facing rule (G4) and the waiting inbox answers are logged. `AGENTS.md`, `REVIEW.md`, `docs/REVIEW-LOOP.md` and `docs/BUILDER-BRIEF.md` carry one merge rule, the hold from noon on Dec 24 until `main` deploys to the test address, the second reader, the stability lane and each lane's order. Five task prompts are printed in `docs/REVIEW-LOOP.md`.
Automated: printed prompts, lists and the merge rule compared by script; 48 readiness-script tests; loop self-test 72 ok.
Emulated: not applicable.
Real device: not yet.
Not checked: the new prompts in a real run; a task waiting its full time; whether the second reader stays unaware of the first verdict.

### 2026-12-21 · A separate wording choice for January ([#109](https://github.com/eatduckart/ninchendogs/pull/109), `301ea91`)

G29 reserves `captions.variety`. Ordinary play keeps today's captions. No new text or caption timing changes in this step.

- **Automated** — Gate, shell, trace, copy, dev tools and bundle checks.
- **Emulated** — Hosted at 340, 360, 390, 884 and 1280 wide. Confirmed default, dev choice through reload and return to default, with G1 held.
- **Real device** — Not yet.

Pending the caption feature, text review and phone check.

### 2026-12-21 · Getting the home back on screen ([#107](https://github.com/eatduckart/ninchendogs/pull/107), `7e2eef3`)

Four corrections from the recovery study. A graphics context that goes away under a built home gets one automatic retry, at most once a minute and only while the page is visible. One that goes away while the save opens keeps the calm retry. A fold while loading no longer leaves the picture at the earlier size. The 30 second load limit counts only silence, with a three minute cap.

- **Automated** — 15 new tests, 12 of them seen not passing first; the full unit suite, with one `src/sim` test over its time limit in the side-by-side run and passing by itself; typecheck, lint, bundle check; Playwright smoke on the phone project.
- **Emulated** — headless Chrome on the built bundle: context taken away while playing and while loading, a fold late in loading, and a load at about 1 Mbps.
- **Real device** — not yet.
- **Not checked** — a context the browser itself takes away, iPhone Safari, the installed app.

### 2026-12-21 · A quick Escape in Care ([#112](https://github.com/eatduckart/ninchendogs/pull/112), `eddf220`)

Escape pressed straight after opening Food or Toy brings the four buttons back, with focus on the opener. Automated: two new tests, the unit suite outside the sim, typecheck, lint. Emulated: 20 of 20 quick presses in installed Chrome, 0 of 20 before. Real device: not needed. Not checked: Safari, Firefox, a screen reader.

### 2026-12-21 · Opening hello and turning round ([#111](https://github.com/eatduckart/ninchendogs/pull/111), `9c0c9ae`)

Every dog called over as the game opens greets the player. A dog standing with its back to the viewer, with room to turn, turns within a few seconds. A toy that does not move under a dog's nose is let be after one try. Automated: missed hellos 54 to 0 in 300 openings; over 480 sessions, spells over 3.5 s with its back to the viewer and room to turn 166 to 23, the longest 7.7 s to 4.0 s; three recorded runs moved, each with its reason. A turn blocked by a lying toy still waits and follows separately. Emulated: eleven clips rendered and screened by their maker; the independent pre-screen is on the inbox. Real device: not yet. Not checked: the preview.

### 2026-12-21 · Let the review loop's script find all waiting work, and wait for it ([#103](https://github.com/eatduckart/ninchendogs/pull/103), `eb6ea9b`)

The readiness script gained `second`, `gates`, `prompts` and `watch`, and the path lists cover the shell, input, UI and audio. Automated: 48 script tests, lint, self-test. Emulated: live read-only runs. Real device: none needed. Not checked: a full watch in a scheduled session.

### 2026-12-21 · B5 · Drag from a floor toy ([#113](https://github.com/eatduckart/ninchendogs/pull/113), `7a45ee3`)

The drag choice asks for a clear landing at release. Toy and its keyboard path remain available. The button stays provisional.

- **Automated** — Typecheck, lint, production bundle, 2,364 unit and pack tests, 89 rules checks, 38 built-game checks and both timing comparisons passed. One unit and 10 browser checks skipped.
- **Emulated** — Both toys and timings at six sizes. All 24 landed clear, repeated with #91. Walked the hosted guest preview at six sizes. Picker focus, the existing idle turn and the first opening of Care are recorded in B15, B16 and B19.
- **Real device** — Not yet.
- **Not checked** — Both phones, installation and owner acceptance.

### 2026-12-21 · Study a larger woven mat for both standing poses ([#110](https://github.com/eatduckart/ninchendogs/pull/110), `09c7309`)

G15 round two studies a larger woven mat under both standing poses. It leaves the ordinary home alone. The larger size would need a new placement proposal before it could be offered.

- **Automated** — Geometry and placement checks, typecheck, lint, unit tests, rules, production build and browser checks passed.
- **Emulated** — Preview on Chrome at 390, 340, 360, 884 and 1280 wide and WebKit at 390 wide passed.
- **Real device** — Not yet.
- **Not checked** — Owner choice, layout changes and phone acceptance.

### 2026-12-21 · Ease the camera into a steady view for a toss ([#91](https://github.com/eatduckart/ninchendogs/pull/91), `f07c42b`)

When a toss widens the view, the camera finishes within the existing hold limit even at shorter frame intervals. Compliant 60 Hz paths stayed identical.

- **Automated** — Local typecheck, lint, unit, pack, emulator, build, browser checks and 672 camera paths passed.
- **Emulated** — Preview on Chrome at 390, 340, 360, 884 and 1280 wide and WebKit at 390 wide passed.
- **Real device** — Not yet.
- **Not checked** — Phone refresh rates and the wider room.

### 2026-12-21 · Let fetch learn through play and time a toss by its arc ([#66](https://github.com/eatduckart/ninchendogs/pull/66), `2df8729`)

A6 adds private practice at the start of a visit and separate arc timing. On steady timing a companion with enough room turns back toward the player after watching a toss. Both options keep today’s behaviour until the G24 phone decisions. Both familiar endings remain possible.

- **Automated** — Local typecheck, lint, unit and pack, rules, build and browser checks passed, including all ten timing suites in both modes.
- **Emulated** — Preview on Chrome at 390, 340, 360, 884 and 1280 wide and WebKit at 390 wide passed.
- **Real device** — Not yet.
- **Not checked** — Owner choice on a phone and the separate drag interaction.

### 2026-12-21 · Keep counted care through a quick return ([#94](https://github.com/eatduckart/ninchendogs/pull/94), `1b2cd12`)

Counted strokes, meals and drinks now start the next device write promptly, just like play. A first device read that lasts into play includes changes queued by the time it reads both copies. On a storage retry, a visit's new edits stay separate if another guest has opened in the meantime.

- **Automated** — Local typecheck, lint, unit and pack, emulator, build and browser checks passed, including immediate reopens and edits during a retry.
- **Emulated** — Preview on Chrome at 390, 340, 360, 884 and 1280 wide and WebKit at 390 wide passed.
- **Real device** — Not yet.
- **Not checked** — Actual phones, hosted sign-in, cloud sync and abrupt shutdown.

### 2026-12-21 · B2 part 1 · A closer view in the room ([#83](https://github.com/eatduckart/ninchendogs/pull/83), `d73249c`)

The camera follows one subject on the player's side. Its aim follows the greeting and leaves room for a turn. The room view stays provisional.

- **Automated** — Typecheck, lint and the production build passed. Vitest passed 2,223 tests with one skip, the Firestore emulator passed 89, and Playwright on the built bundle passed 37 with eight skips. All 48 headless geometry runs passed. GitHub `verify` passed on `72113d3`.
- **Emulated** — Chrome at 390 × 844, 340 × 780, 360 × 780, 412 × 1011, 884 × 1104 and 1280 × 800. Both motion settings, both subjects and two entry routes passed all 48 local camera studies. Hosted Chrome preview `0.1.0 · 3f4bd22` walked at all six sizes. Checked guest play, both subjects, Settings and Care, Toy and Back inside Care, keyboard focus, the room tap with the switch on, 200% text, breathing, blinking and the advancing clock. Used reduced motion at 360 px.
- **Real device** — Not yet.
- **Not checked** — Installation, phone feel, the paired stay and owner acceptance.
- **Next** — Measure the paired view at the sunbeam and player positions before the G20 key-pose pre-screen. Part 2 brings the controls and waits for A5 before motion review.

### 2026-12-21 · One tap for the Dec 24 set ([#105](https://github.com/eatduckart/ninchendogs/pull/105), `06162b1`)

The Gates tab can switch on the six candidates for the release together, or go back to today's game, each with one tap and one reload. A line says which of the two the device is set to, or that it is a mix. The list is in `src/dev/releaseSet.ts`; no switch is decided by it.

- **Automated**: new unit and panel tests, typecheck and lint. In the parallel full unit run one unrelated sim test reached its time limit, and it passed when rerun.
- **Emulated**: both buttons, the state line and the refused-storage message walked on the built bundle at 390 x 844 and 340 x 740.
- **Real device**: not yet.
- **Not checked**: the six looks together, the preview, 360 wide and desktop.

### 2026-12-21 · G26 evening and night by lamplight ([#108](https://github.com/eatduckart/ninchendogs/pull/108), `5371f4c`)

Lane C reworked the separate lamp choice after the evening feedback. Four low wall lamps light the room after dusk and soft shadows follow both dogs. Daytime stays provisional. The pocket park and visiting bird decisions remain separate.

- **Automated** — Source isolation, fixture fit, shadow transitions and light budgets, typecheck, lint and production bundle checks.
- **Emulated** — Four balanced key poses, matching captures for the two earlier options, plus night controls and settings at cover, portrait, unfolded and desktop sizes.
- **Real device** — Not yet.

Pending independent pre-screen, owner approval, motion and phone checks.

### 2026-12-21 · Preview channels tidy themselves ([#104](https://github.com/eatduckart/ninchendogs/pull/104), `8bba6fe`)

Closing a pull request removes its Hosting preview channels, and a daily sweep catches the rest. Open, unreadable and recently closed `gate-ready` previews stay, as do those named by a `KEEP-PREVIEW` line on issue 55.
- Automated: 30 new unit tests, lint and typecheck.
- Emulated: not applicable.
- Real device: not applicable.
- Not checked: a real run on GitHub Actions and a real removal.

### 2026-12-21 · Gradual room light with the pocket park (G26 motion) ([#99](https://github.com/eatduckart/ninchendogs/pull/99), `7e944ff`)

Capture-only follow-up uses the ordinary room and locked packs to show the light easing morning to midday, midday to evening and evening to night. The whole-floor motion study shows the change in floor light and shadows. Both gate switches retain their present provisional choices.

- **Automated** — Typecheck, lint, 34 focused tests, asset-lock test and bundle guard green locally; 1,152 captured frames and the tracked harness rerender inspected by the frame probe. Full CI verify and preview green.
- **Emulated** — Four silent balanced game-engine motion studies at phone scale, frame-by-frame builder screening. Hosted preview walked at the four required sizes with the approved pocket park and local-clock night light; Keep daytime round trip passed.
- **Real device** — Not yet.

Not checked: the owner's motion decision and phone acceptance. Claude pre-screens the indexed clips for the fresh G26 motion page.

### 2026-12-21 · Name the care a player starts on each step ([#101](https://github.com/eatduckart/ninchendogs/pull/101), `45dd67b`)

Defined an optional per-step list of player-started care events beside the existing count. Play and saves are unchanged.

- **Automated** — Local typecheck, lint, unit and pack, rules emulator, build and browser checks passed.
- **Emulated** — Preview on Chrome at 390, 340, 360, 884 and 1280 wide and WebKit at 390 wide passed.
- **Real device** — Not yet.
- **Not checked** — Wallet behaviour and sandbox controls.

### 2026-12-21 · Check each piece against the available floor ([#98](https://github.com/eatduckart/ninchendogs/pull/98), `1660500`)

Added a shared piece catalogue, placement checks and a frozen floor plan behind `home.arrange`. The two floor textiles sit below the Low contact plane and receive shadows with the rug. The authored room stays the same by default. With both present there are no alternative cells for the original beds, rug or basket. Only available destinations are offered to the future editor.

- **Automated** — Local typecheck, lint, unit and pack tests, rules emulator, build and browser checks passed. The eight original traces are unchanged. Both footprints are checked before moving a piece.
- **Emulated** — Preview on Chrome at 390, 340, 360, 884 and 1280 wide and WebKit at 390 wide passed.
- **Real device** — Not yet.
- **Not checked** — Phones, editor, shop and G15 acceptance.

### 2026-12-21 · Builder questions Claude answered

Copied from the inbox issue: each `ANSWER ... by=claude` posted since the previous log pull
request was opened, through 3:11 pm Eastern (37 answers). Four were passed on to the owner
(`to=owner`): A26, A42, A44 and A50.

- Lane A · A23 · two floor toys a little close after play with the wider room and steady timing together · option 1: trace both paths in all four settings and correct the placement under the unchanged spacing bound, two tries at most · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7914534802)
- Lane A · A24 · a camera hold a little quicker than its bound with the wider room and steady timing together · option 1: trace all four combinations and correct the hold under the unchanged camera bounds · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7914535233)
- Lane A · A25 · turns away from the viewer in the fetch clips held at the pre-screen · option 1: re-check all ten setups on unchanged main and on the head before any change · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7914535753)
- Lane A · A26 · the same turns show on main with every switch off · option 1: they join the A16 referral for the owner and #66 stays held on its head · to=owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7914831748)
- Lane A · A27 · the camera's settling step on high-refresh screens on main · option 1: a separate small correction on main, test first, bounds unchanged, two tries at most · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7915206265)
- Lane A · A28 · one 60 Hz hold just over its bound at one phone size · option 1: it joins the A27 correction and shares its two tries · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7915560249)
- Lane A · A29 · two shorter starts changed by the first correction · option 1: at 60 Hz they stay identical; this is the second of the two tries · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7915850013)
- Lane A · A30 · pieces with no other place to go on the grid · option 1: keep every check, offer only places that fit, and let a piece stay where it is with a calm line · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7916416380)
- Lane A · A31 · one CI stop in the invitation fit check on #91 · option 1, tightened: keep #91 in draft and repeat that check locally on the head and on main · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7917052228)
- Lane A · A32 · how the 20 s stroke interval begins after a cold start · option 1: a save that already shows strokes and earnings needs 20 s of active play first; a fresh save earns on the first stroke · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7917351948)
- Lane A · A33 · keeping the A9 and A10 reviews apart · option 1: every pull request stays based on main; A9 opens as its own draft and A10 stays local until A9 has merged · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7917352448)
- Lane A · A34 · an earning not kept through a sandbox reset and a prompt reload · option 1: compare immediate and delayed reloads on unchanged main first, then make earned care durable where the gap sits · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7917927233)
- Lane B · B12 · how far the shop sheet follows the item contracts · option 1: type its rows with the shared item ids once #92 is on main and read only what the catalogue provides · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7917927625)
- Lane A · A35 · the same invitation check stopping again on a rerun · option 1: a separate local look at the unchanged invitation on main, with #91 held in draft · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7917928053)
- Lane A · A36 · whether A8 goes ahead while A7 waits for the camera · option 1: A8 goes ahead against main behind `home.arrange` at `off` · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7918205701)
- Lane A · A37 · a slow-save notice taking the invitation's place during the keyboard measurement · option 1: a separate test-only pull request on main, where an absent invitation never counts as in place · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7918519839)
- Lane A · A38 · two edge cases of the stroke interval at the start of a visit · option 1: seed the interval from the record at visit start and hold only the wallet credits until the record is known · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7918880248)
- Lane A · A39 · two earnings shown after a slow device read in one browser · option 1: keep A10 local and held back, find where the gap sits and fix it there · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7919157562)
- Lane A · A40 · a save holding a piece id an earlier build does not know · option 1: keep the strict reader and treat such a record as written by a newer build, so nothing is set aside · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7919433354)
- Lane A · A41 · care counted during the slow read · option 1: #94 keeps only its tested store correction and A10 applies waiting credits inside the opening transaction (attempt two under A39) · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7919705093)
- Lane C · C10 · the merge order for #73 after bringing in main · option 1: #73 takes the first merge opening once ready and freshly reviewed, on that exact head · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7920271914)
- Lane A · C10-A · work for Lane A that follows C10 · hold Lane A merges until #73 has merged, or for 30 minutes at most · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7920272426)
- Lane B · C10-B · work for Lane B that follows C10 · hold Lane B merges until #73 has merged, or for 30 minutes at most · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7920273042)
- Lane A · A42 · whether the camera settling correction (#91) is on at merge · option 2: hold #91 and carry on with other work; Claude's answers are not owner rulings · to=owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7921168950)
- Lane A · A43 · a reconnect case found beside #94 · option 2: keep #94 to its tested correction and note the case for the January sign-in work · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7921169415)
- Lane C · C11 · how to offer the G26 light-motion round · option 1: a fresh capture-only pull request with its own package and `gate-ready` label · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7921169961)
- Lane A · A44 · a second route to the copy case on the #94 preview · interim: hold #94 and check unchanged main, tests only; the scope question goes to the owner · to=owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7921423148)
- Lane A · A45 · #97 with no second-opinion status yet · option 1: a head on the risky-path list waits for `review/second` success · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7921957715)
- Lane A · A46 · a first section 8.9 note on two floor textiles in #98 · option 1: lower them to the rug's height, tests first, keep everything held back and screen again · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7922485490)
- Lane A · A47 · how the corrected #98 reaches the pre-screen · option 1: mark it ready with a `gate-ready` package once its own checks are clear; no drafts are taken · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7922749944)
- Lane A · A48 · #97 still without a second-opinion status after 90 minutes · the loop was at its weekly allowance floor, so an absent status counts and #97 may merge on its head under the merge rule · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7923005434)
- Lane A · A49 · a second opinion that then started on #97 · option 1: holding was right; once it reads success #97 may merge on that head · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7923248084)
- Lane A · A50 · the preview channel limit reached on #101 · option 2: every preview channel stays as it is; freeing a slot is the owner's call · to=owner · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7923758243)
- Lane A · A51 · one stroke earning twice across two open tabs · option 1: inside the device write a stroke earns only when no other visit has counted one for that dog since the known record · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7924267025)
- Lane A · A52 · two histories that end in the same record · option 1: when both the stroke count and the earned total have risen, treat the dog as recently credited and restart its 20 s · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7924531961)
- Lane A · A53 · several eligible strokes sharing one device write · option 1: the first stays immediate and the transaction alone chooses the others' credits · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7924827123)
- Lane A · A54 · a second stroke arriving before the first write confirms · option 1: at most one stroke credit stays unconfirmed at a time · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7925103820)

### 2026-12-21 · Define the second save shape for the home ([#97](https://github.com/eatduckart/ninchendogs/pull/97), `9e82878`)

Defined the optional schema 2 save alongside schema 1, sharing the room placement list. Current saves keep their shape.

- **Automated** — Local typecheck, lint, unit and pack, rules emulator, build and browser checks passed.
- **Emulated** — Preview on Chrome at 390, 340, 360, 884 and 1280 wide and WebKit at 390 wide passed.
- **Real device** — Not yet.
- **Not checked** — Migration, sync with the new shape, earning and placement.

### 2026-12-21 · A little serving pour ([#73](https://github.com/eatduckart/ninchendogs/pull/73), `0953e54`)

G25 C2 B adds code-built bag, prep bowls and tin and an optional short serving motion, provisional at the usual instant serving. The bowl is served and the existing care response begins immediately in the simulation. The motion draws only when the swept route and bowl are clear and the device permits motion. It shows the true served bowl immediately if a dog approaches. No audio changes.

- **Automated** — Typecheck, lint, 97 targeted checks and production bundle guard green locally. Another 49 targeted checks plus typecheck, lint and bundle guard passed on the combined branch. Full CI verify and preview passed on b5a51b6; primary review pending.
- **Emulated** — Four balanced Chrome close studies, with every decoded frame checked locally. Full CI verify and Hosting preview green, all four required sizes walked. One earlier greeting still held back, with clear-eye retakes at every size awaiting Claude's pre-screen before merge.
- **Real device** — Not yet.

Not checked: shape and motion decisions, in-room creative review, phone checks. The second G25 page follows the first-round shape choice and includes the unseen-hand question.

### 2026-12-21 · Measure the invitation when it is in place ([#95](https://github.com/eatduckart/ninchendogs/pull/95), `3317bc2`)

The invitation test now waits within its original deadline when a slow-save notice temporarily uses the same space. The invitation still has to return in time for all the measurements.

- **Automated** — Typecheck, lint and the phone checks passed. A separate negative check confirmed a continuing absence still stops the poll.
- **Emulated** — Preview on Chrome at 390, 340, 360, 884 and 1280 wide and WebKit at 390 wide passed.
- **Real device** — Not yet.
- **Not checked** — Hosted sign-in and phone hardware.

### 2026-12-21 · Let the view share the floor plan for a visit ([#96](https://github.com/eatduckart/ninchendogs/pull/96), `e6eba37`)

The view can receive the simulation's floor plan for a visit. Omission keeps the original room for drawing, elevation and toy gaze.

- **Automated** — Local typecheck, lint, unit, pack, emulator, build and browser checks passed.
- **Emulated** — Preview on Chrome at 390, 340, 360, 884 and 1280 wide and WebKit at 390 wide passed.
- **Real device** — Not yet.
- **Not checked** — Arrangement and room-size trials.

### 2026-12-21 · Define the movable pieces on a floor plan ([#93](https://github.com/eatduckart/ninchendogs/pull/93), `d774d15`)

Added a checked list of pieces, copies, grid cells and turns to the home layout. The original home has no placements.

- **Automated** — Local typecheck, lint, unit and pack, emulator, build and browser checks passed.
- **Emulated** — Preview on Chrome at 390, 340, 360, 884 and 1280 wide and WebKit at 390 wide passed.
- **Real device** — Not yet.
- **Not checked** — Placement, storage and shop flow.

### 2026-12-21 · Define shared ids for the five room pieces ([#92](https://github.com/eatduckart/ninchendogs/pull/92), `30ccff5`)

Added five room item ids and a reader to the shared vocabulary, ahead of placement and the shop.

- **Automated** — Local typecheck, lint, unit and pack, emulator, build and browser checks passed.
- **Emulated** — Preview on Chrome at 390, 340, 360, 884 and 1280 wide and WebKit at 390 wide passed.
- **Real device** — Not yet.
- **Not checked** — Placement, shop, wallet and phone acceptance.

### 2026-12-21 · Account for bed positions on a floor plan ([#90](https://github.com/eatduckart/ninchendogs/pull/90), `93a3101`)

The layout can describe a bed elsewhere. Only present beds are drawn and counted for rest, height, hops, framing and tosses. The authored home still supplies all spots.

- **Automated** — Local typecheck, lint, unit, pack, emulator, build and browser checks passed.
- **Emulated** — Preview on Chrome at 390, 340, 360, 884 and 1280 wide and WebKit at 390 wide passed.
- **Real device** — Not yet.
- **Not checked** — The arranging controls and G15.

### 2026-12-21 · Small wall lamps ([#87](https://github.com/eatduckart/ninchendogs/pull/87), `31f0161`)

G26 C4b adds two low ceramic wall lamps behind the separate local-clock lamp choice,
while the earlier local-clock and fixed daytime room pictures stay the same. The light
is warm and reaches plaster only; existing room side lighting and shadows are kept.
No change to the floor plan, simulation or locked assets.

- **Automated** — Geometry, light scope, clock/preference, room, trace and asset checks.
- **Emulated** — Fixed-wall crops of both earlier choices match before and after; eight
  near/far comparative stills by evening and night.
- **Real device** — Not yet.

Pending: pre-screen, lamp-look and phone acceptance.

### 2026-12-21 · B4 contract · A stroke in the close view ([#88](https://github.com/eatduckart/ninchendogs/pull/88), `78a692b`)

Added optional speed and input source to GameView.render and typed the shell test double against it. Existing callers keep drawing the same frames.

- **Automated** — Typecheck, lint and production build passed. Vitest passed 2,072 with one skip. The rules emulator passed 89 tests. Built-game Playwright passed 37 with eight skips.
- **Emulated** — Local Chrome at six sizes. The hosted preview passed at the same six sizes. Its build 85282ee is GitHub’s test merge of 82f2f27 onto 0b78bec. Both the preview and the PR head have the same Git tree. Walked Settings and guest play, Care → Toy → Back, focus return, tap or click and the Pet key, and checked the room targets at 200% text. Both dogs kept breathing. Both blinked in the longer 390 × 844 run. The longest open interval across the 1,072 hosted samples was 4.94 s.
- **Real device** — Not yet.
- **Not checked** — Phone hardware and the later expression feature.

### 2026-12-21 · Describe roles in shared test reports ([#86](https://github.com/eatduckart/ninchendogs/pull/86), `aa2787a`)

Shared test diagnostics describe roles and use roster positions. The checks and the game are unchanged.

- **Automated** — Matching unit results before and after. Typecheck, lint, emulator, build and browser checks passed.
- **Emulated** — Preview on Chrome at 390, 340, 360, 884 and 1280 wide and WebKit at 390 wide passed.
- **Real device** — Not yet.
- **Not checked** — No new device behaviour. A7 stays separate.

### 2026-12-21 · The loop after its first-night audit

No game change. A read-only audit of the loop's first night found the merge rule had held on
every merge and two independent re-reviews agreed with the passes. It also found that routine
reviews were quick reads, a broken guardrail could not block, nothing reached the owner's
phone, owner answers travelled twice a day and most scheduled runs found nothing to do. The
owner approved the changes (decision entries of 2026-12-21): a readiness check with no model
turn, deeper and evidenced reviews, looks and large changes on the higher-effort review, owner
notes with defaults, page answers twice an hour and a `PRESCREEN` line. The four saved task
prompts were replaced the same morning and are printed in `docs/REVIEW-LOOP.md`.

- **Automated** — 36 unit tests of the readiness check (eight added after the two reviews of
  the pull request: the newest run of a check, pull requests from a fork, trusted authors and
  a passing verdict in the merge audit), the kit's 72-check self-test, lint; CI `verify` on
  the pull request.
- **Emulated** — none; no game change. The readiness check was run from an ordinary session
  against live data in all three modes.
- **Real device** — the owner turned on Remote Control for new sessions and saw a test owner
  note, sent by the `inbox-answers` task, arrive on the phone.
- **Not checked** — the review tasks' first runs under the new prompts, read end to end;
  `inbox-answers` reading a saved page answer.
- **Next** — Claude reads the first runs under the new prompts.

### 2026-12-21 · Builder questions Claude answered

Copied from the inbox issue: each `ANSWER ... by=claude` posted since the previous log pull
request (#80), from 6:23 am through 8:41 am Eastern. Six were passed on to the owner (`to=owner`).

- Lane A · A13 · a wait at the bowl facing away in the floor-toy change (#76), after both tries · passed to the owner, suggesting one more try limited to the three review setups · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7910422197) · `to=owner`
- Lane C · C7 · when the lamp-choice contract may open · option 1: Lane C takes the next contract slot once #78 has merged · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7910422493)
- Lane A · A14 · a toss asked at the instant of a pickup, on unchanged main · option 2: hold the response correction and carry on over the placement fix (#79) · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7910422860)
- Lane B · B5 · a picker still where the dog looks well to the side · option 1: compare with the picker open, closed and in the room view before correcting B3 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7910637885)
- Lane A · B5-A (follows B5) · work for A5 arising from B5 · add two seed 7 cases to A5's tests once Lane B's comparison is posted · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7910638170)
- Lane B · B6 · what to take next while B3 waits for A5 · option 1: the B2 camera pull request first, then the controls, one active item at a time · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7910860780)
- Lane A · A15 · closer passing still short of two bounds after the second sweep · passed to the owner, suggesting A2 stays held back with `move.sideBySide` on `today` · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7911110187) · `to=owner`
- Lane B · B7 · where the close-up reads stroke speed from · option 1: one shell source, passed through a small contract pull request ahead of B4 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7911110557)
- Lane C · C8 · the contract slot already taken by #84 · option 1: #84 stays open and Lane C holds the next slot · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7911338544)
- Lane B · C8-B (follows C8) · the contract order for B7 · Lane C's lamp-choice contract goes first, then Lane B's · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7911338846)
- Lane A · C8-A (follows C8) · the contract order after #84 · the next two slots are promised to Lanes C and B · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7911339239)
- Lane B · B8 · part of a face above the top inset in the close camera, after two tries · passed to the owner; #83 stays in draft with every capture held back · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7911341199) · `to=owner`
- Lane C · C9 · a merge opening for #77 · option 1: #77 takes the next opening on head `f85e78f`, for 30 minutes · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7911609363)
- Lane A · C9-A (follows C9) · the same merge opening · Lane A holds its merges until #77 has merged or 30 minutes pass · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7911609866)
- Lane B · C9-B (follows C9) · the same merge opening · Lane B holds its merges until #77 has merged or 30 minutes pass · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7911610276)
- Lane A · A16 · a standing turn away during a touch that also shows on unchanged main · passed to the owner, suggesting a test-first correction with dated new recordings · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7911610591) · `to=owner`
- Lane B · B9 · a face turned sideways before and after a long stroke in the B4 check · option 1: hold the B4 key poses for A5 and the owner's B8 decision · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7911843632)
- Lane A · B9-A (follows B9) · work for A5 arising from B9 · add one seed 80 case beside the B5-A cases · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7911843969)
- Lane A · A17 · how to mark the A5 package for pre-screen · option 1: technical review only, with no `gate-ready` label, once A18 is settled · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7912322824)
- Lane A · A18 · a companion's repeated route to an occupied resting place, after both tries · passed to the owner, suggesting a test-first correction of how it chooses a resting place · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7912323161) · `to=owner`
- Lane A · A19 · bowl approaches ending before a sip, also on unchanged main · passed to the owner, suggesting a test-first correction in its own small pull request before A4 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7912595249) · `to=owner`
- Lane B · B10 · what to build while B5 waits · option 1: D1's sheet locally and unmounted, with test data · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7912595746)
- Lane A · A20 · a pack id written into a test message · option 2: a wording-only correction in its own small pull request first · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7913137599)
- Lane A · A21 · a shorter gaze on a toss behind a watcher in the wider room · option 1: a first section 8.2 flag, so correct the behaviour, keep everything held back and screen again · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7913138007)
- Lane B · B11 · preparing the B5 package for G24 · option 1: once #66 is on main, prepare a held-back package locally · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7913692458)
- Lane A · A22 · whether #66 waits for the pre-screen line before merging · option 1: keep #66 open on head `7f8a991` until `PRESCREEN pr=66` reads pass · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7913974051)

### 2026-12-21 · C4b contract: Reserve the side lamp lighting choice ([#85](https://github.com/eatduckart/ninchendogs/pull/85), `0b78bec`)

C4b's ahead contract reserves the third G26 local-time option as an alias while the separate lamp feature is in preparation. Daytime remains provisional and the local-clock comparison remains recommended. The preceding clock, controls and simulation remain the same.

### 2026-12-21 · Read room dimensions and bed reach from the layout ([#84](https://github.com/eatduckart/ninchendogs/pull/84), `6f85325`)

The default home now supplies its room, sofa and bed dimensions and bed lookup through the shared layout. The capture bowl uses the same complete contract.

- **Automated** — Typecheck, lint, unit and pack, emulator, build and browser checks passed. The layout comparison matched all camera and simulation samples.
- **Emulated** — Preview on Chrome at 390, 340, 360, 884 and 1280 wide and WebKit at 390 wide passed.
- **Real device** — Not yet.
- **Not checked** — The wider room and G15.

### 2026-12-21 · Keep a counted play through a quick reload ([#82](https://github.com/eatduckart/ninchendogs/pull/82), `6c8befd`)

A counted play brings the next device write forward, including if another write is underway. One snapshot covers quick changes together. The normal merge and retry rules stay in place.

- **Automated** — Immediate reopen in each guest slot, completed writes, interrupted and overlapping batches, unit checks, emulator, build and browser checks passed.
- **Emulated** — Preview on Chrome at 390, 340, 360, 884 and 1280 wide and WebKit at 390 wide passed.
- **Real device** — Not yet.
- **Not checked** — Termination during a write, unavailable phone storage and the later G24 options.

### 2026-12-21 · A quiet garden visitor ([#77](https://github.com/eatduckart/ninchendogs/pull/77), `a7cc0bf`)

G26 C5 adds a small plain brown garden bird at the familiar sill behind the
separate outside-life switch, provisional at the still view. It uses a quiet
independent clock, shows only when the room is clear and the full perch is in view,
and leaves sideways. The simulation, the dogs, their shadows and the locked assets
remain unchanged.

- **Automated** — 197 targeted schedule, geometry, room integration, trace and asset-lock checks, typecheck, lint and bundle guard.
- **Emulated** — Two prop-only day/night motion clips, 320 decoded frames screened.
- **Real device** — Not yet.

Pending: Claude's pre-screen, G26 motion and in-room review and phone
acceptance.

### 2026-12-21 · Give each opening toy its own clear place by the basket ([#79](https://github.com/eatduckart/ninchendogs/pull/79), `ce35394`)

The third development toy gets the nearest clear floor landing when settling by a bed would put it into another toy. The ordinary two-pack start is unchanged.

- **Automated** — Both opening rosters, original toss and trace checks, typecheck, lint, unit, emulator, build and browser checks passed.
- **Emulated** — Preview on Chrome at 390, 340, 360, 884 and 1280 wide and WebKit at 390 wide passed.
- **Real device** — Not yet.
- **Not checked** — Combined A2 passing behavior.

### 2026-12-21 · Carry a water level for the Care control ([#78](https://github.com/eatduckart/ninchendogs/pull/78), `14e92aa`)

The HUD model can carry a quiet water-level description. It starts and stays unset until a later feature supplies a value.

- **Automated** — HUD identity, caption isolation, typecheck, lint, unit, emulator, build and browser checks passed.
- **Emulated** — Preview on Chrome at 390, 340, 360, 884 and 1280 wide and WebKit at 390 wide passed.
- **Real device** — Not yet.
- **Not checked** — Screen-reader output and G23 acceptance.

### 2026-12-21 · B2 prerequisite · Lids ease open on a still clock ([#72](https://github.com/eatduckart/ninchendogs/pull/72), `0fd88ca`)

When a clip pauses partway through its own blink, the actor now draws the opening part of the existing blink on elapsed time. Running samples, breathing and ambient timing are unchanged. On at merge after Claude’s pre-screen per the inbox ruling.

- **Automated** — Typecheck, lint, 2,002 unit and pack checks, 89 rules checks, production build and 37 browser checks passed. One optional source check and eight profile-specific checks skipped. The 7,200 running-frame readings matched.
- **Emulated** — Local Chrome, 390 × 844 at 2×. Original standing pose opens between ambient blinks in the room and local close-up. Hosted preview 50f1c5a passed at 390 × 844, 340 × 780, 360 × 844, 884 × 1104 and 1280 × 800. Checked guest Settings, Care and pickers, focus return, all scene-control options, safe areas and 200% text. At 390 × 844 the 625 running samples over 10.4 seconds showed both dogs breathing and blinking. State offered the five positive speeds and the public readout had only version and snapshot.
- **Real device** — Not yet.
- **Not checked** — Hardware and phone installation. No new owner gate.
- **Next** — Lane B bases the G20 close-up camera on the merged correction.

### 2026-12-21 · Builder questions Claude answered

Copied from the inbox issue: each `ANSWER ... by=claude` posted since the previous log pull
request, through 6:12 am Eastern. None was passed on to the owner (`to=owner`).

- Lane C · C1 · whether merged #64 still reaches a review page · option 1: it goes into the next batch with its existing package · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7908765995)
- Lane A · A1 · a gaze gap while rising in the floor-toy sweep · option 1: compare with the switch off, then use the remaining try on behaviour · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7908766346)
- Lane A · A2 · a hold near the bowls with closer steering · option 1: correct the route under the same bounds, two tries at most · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7908766694)
- Lane A · A3 · time facing away on the approach to a bed · option 1: improve the switched route and test both beds under the same bounds · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7908767177)
- Lane A · A4 · the viewer angle during the close-up stay · option 1: check the baseline, then correct the turn, entry and hand timing · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7908767603)
- Lane A · A5 · interrupted approaches to the lively bowl · option 1: check with the switch off first, then adjust the approaches · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7908767928)
- Lane A · A6 · a play tally that read lower after an immediate reload · option 1: check unchanged main first, then correct wherever it comes from · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7908768227)
- Lane B · B1 · merging #72 before the capture pre-screen · option 1: wait for the pre-screen result in the inbox · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7908768623)
- Lane A · A7 · how deep the cloud rules go for save shape 2 · option 1: keep the shallow validation with every bound and cover per-id rises in the sync code · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7908769081)
- Lane C · C2 · merging #70 while the newest deploy run is queued · option 1: wait until that run is itself in progress or green · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7908769395)
- Lane B · B2 · a touch during a toss with the close-up on · option 1: keep the toss view, answer at once, enter after landing only for a hand still down or the Pet key · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7908941511)
- Lane B · B3 · the close camera cutting across a face · option 1: fit the whole head in frame now and test again once A5 merges · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7909208102)
- Lane A · A8 · choosing key-pose stills near a blink · option 1: use open-eyed frames from the same uninterrupted recordings · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7909208377)
- Lane C · C3 · where the garden visitor perches · option 1: the exterior sill, for the painted view and every garden · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7909208694)
- Lane C · C4 · a preview still with a turned face · option 1: retake at a clear front-facing moment and keep every candidate held back · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7909424085)
- Lane C · C5 · whether #73 can proceed after the retakes · option 1: it waits for Claude's capture pre-screen · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7909673565)
- Lane A · A9 · new differences with closer passing alone · option 1: compare each case unchanged, correct it and replay the whole sweep · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7909673962)
- Lane B · B4 · the order of the dependent B2 and B3 pull requests · option 1: keep the merges in order and prepare B3 locally · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7909924057)
- Lane C · C6 · side lamps sharing the daylight key · option 2: a third option under the same key, as its own contract step · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7909924388)
- Lane A · A10 · opening toy spacing with the third development pack · option 1: a small separate placement fix before A2 · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7909924853)
- Lane A · A11 · a set-down turn that alternates near the wall · option 1: one turn chosen once and held, with every limit as written · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7910152373)
- Lane A · A12 · a toss asked on the step its toy is picked up · option 1: the nearest clear spot for the opening fix, and its own small correction for the same-step case · [answer](https://github.com/eatduckart/ninchendogs/issues/55#issuecomment-7910152803)

### 2026-12-21 · Three gardens behind the window ([#74](https://github.com/eatduckart/ninchendogs/pull/74), `85f0068`)

G26 C3 offers three code-built landscapes through the familiar window, provisional at the painted view. The selected landscape uses the local-clock palette if that earlier G26 choice is enabled, with a curved sky and separate scoped light. The two fixed untextured meshes give depth as the home camera changes and replace the painted plane only when selected. The simulation and existing dog assets are unchanged.

- **Automated** — Typecheck, lint, 196 targeted checks and bundle guard green locally. Full CI verify and Hosting preview green.
- **Emulated** — Twelve balanced phone-size game stills, all three choices at 13:00 and 23:00, in near and whole-floor views. The painted window and wall crop matches C4a with the garden off. Hosted preview walked at all four required sizes with the selected garden and local-clock setting.
- **Real device** — Not yet.

Not checked: creative direction and device acceptance, and the later garden bird and side lamps. Claude pre-screens the stills in the G26 review batch.

### 2026-12-21 · Define an optional drinking pace in each pack ([#75](https://github.com/eatduckart/ninchendogs/pull/75), `0319e55`)

Added an optional drink fit, bounded it in the pack tests and documented a development example. The home packs and water behavior stay as they are.

- **Automated** — Typecheck, lint, unit, pack, emulator, build and browser checks passed. The separate examples exercised all the bounds.
- **Emulated** — Preview on Chrome at 390, 340, 360, 884 and 1280 wide and WebKit at 390 wide passed.
- **Real device** — Not yet.
- **Not checked** — G23 pacing, appearance and acceptance.

### 2026-12-21 · Ease the camera toward the whole floor on a landscape toss ([#71](https://github.com/eatduckart/ninchendogs/pull/71), `f5a919f`)

The landscape camera now allows for braking as the view widens for a toss. The original desktop replay is below the existing bound, and the tests cover a moving slide toward either wall.

- **Automated** — Typecheck, lint, unit, pack, rules, build, browser and 2,916 synthetic camera checks passed locally.
- **Emulated** — Preview on Chrome at 390, 340, 360, 884 and 1280 wide and WebKit at 390 wide passed.
- **Real device** — Not yet.
- **Not checked** — Physical device timing and G15.

### 2026-12-21 · Measure the space each pack needs on the floor ([#67](https://github.com/eatduckart/ninchendogs/pull/67), `cc7d5b6`)

Measured the full body and outfits for going around each other and added a regression check for both directions of gaze. The existing steering still runs.

- **Automated** — Typecheck, lint, unit, pack, rules, build and browser checks passed. All three packs exercised the full cycles inside the same 15 mm allowance.
- **Emulated** — Preview on Chrome at 390, 340, 360, 884 and 1280 wide and WebKit at 390 wide passed.
- **Real device** — Not yet.
- **Not checked** — Closer steering and G22 acceptance.

### 2026-12-21 · The four food shapes ([#70](https://github.com/eatduckart/ninchendogs/pull/70), `258cf73`)

G25 C2 A offers distinct code-built food portions behind `care.foodLook`, provisional at the original heap. The game uses the familiar choices and care response. Each new food is drawn as one mesh at the usual bowl spot. The shared capture tool can show either look. Container motion follows in C2 B.

- **Automated** — Typecheck, lint, 90 targeted geometry, room, trace, engine, asset lock and shared-code checks, build guard locally. Full CI verify and Hosting preview green.
- **Emulated** — Both framings for each food, eight balanced phone-size game stills, plus four bowl details. Hosted preview walked at all four required sizes.
- **Real device** — Not yet.

Not checked: creative acceptance, the phone checks, and container motion. Claude pre-screens the stills for the review batch.

### 2026-12-21 · The room through the day ([#68](https://github.com/eatduckart/ninchendogs/pull/68), `6d62dcd`)

G26 first slice adds local-clock scene lighting and retints the painted window view. Four local time bands gently blend, with warm non-overhead light and a warm patch at the sunbeam spot in the evening or night. Settings can keep the usual daytime room. The gate remains provisional at daytime pending the owner's choices.

- **Automated** — Typecheck, lint, 157 targeted checks, build guard and the static room crop comparison green locally. Full CI verify and Hosting preview green.
- **Emulated** — Eight balanced Chrome stills, matching near/far views at all four hours. The night control measurements and the Settings daytime return are in the gate checks. Hosted preview walked at all four required sizes with the local-clock choice at 23:00 and the Settings round trip.
- **Real device** — Not yet.

Not checked: creative approval of the light and its gradual changes, the phone checks, and the later G26 pieces. Claude pre-screens the stills for the review batch, then the owner tries the selected direction.

### 2026-12-21 · Builder questions answered through the inbox

Docs only. Builders now post a `QUESTION` on the inbox issue and a new `inbox-answers`
scheduled task replies for Claude, so the owner no longer relays each one
(`docs/BUILDER-BRIEF.md` section 1, `docs/REVIEW-LOOP.md` "Builder questions", decision
entries of 2026-12-21). The two review tasks now run round the clock at the owner's request.

- **Automated** — CI `verify` on the docs pull request.
- **Emulated** — none; no game change.
- **Real device** — none.
- **Not checked** — a full question-and-answer round between a builder and the task.
- **Next** — the owner tells each lane to read the brief again; watch the first round.

### 2026-12-21 · C1 Wardrobe direction studies ([#64](https://github.com/eatduckart/ninchendogs/pull/64), `4d98c3c`)

Prepared G27's three alternatives for the review page with the locked model, plain seasonal fabrics and the clean-neck rule. The two code-built pieces are capture-only; the knit is a flat sketch. The seasonal-default question and a reversible manual choice are included. The wearable waits until the chosen direction is recorded and fitted after the Dec 24 build.

- **Automated** — Typecheck, lint, 20 targeted tests and the package hash checks passed locally; full CI `verify` and hosted preview green.
- **Emulated** — Fifteen standing engine stills at balanced quality, 390 CSS square at device ratio 2; one four-colour knit sketch. Hosted preview walked at all required sizes with both dogs, Care and guest Settings.
- **Real device** — Not yet.

Not checked: motion, in-game fitting and real-device acceptance. Claude pre-screens the package and publishes G27 in the review batch.

### 2026-12-21 · Shared daylight preference and view seam ([#65](https://github.com/eatduckart/ninchendogs/pull/65), `3549de5`)

Added a device-local daytime preference and an optional visual time reader on the view's creation options. Neither is used until the C4a feature. All existing behavior remains behind the same gate values.

- **Automated** — Typecheck, lint and 104 targeted tests passed locally; full CI `verify` and preview green.
- **Emulated** — Hosted preview walked at all required sizes.
- **Real device** — Not yet.

Not checked: the C4a light, Settings control and phone review. The feature follows this contract step.

### 2026-12-20 · Runtime asset lock ([#62](https://github.com/eatduckart/ninchendogs/pull/62), `7e49f3e`)

F5 pins all twelve shipped and development files across the four D35 directories to the agreed baseline and checks their paths, sizes and hashes in the regular unit job.

- **Automated** — Verified every listed blob against `ddcf35c`, the checkout and production build. Eighteen local fixture checks behaved as expected. Local and CI typecheck, lint, production build, 1,977 unit checks (one skip), 89 rules checks and 34 browser cases (eight skips) passed.
- **Emulated** — Preview `18e7fbb` reopened offline and kept both dogs available in Chrome at five sizes and WebKit at 390 px.
- **Real device** — Not yet.

The owner's phone runs are still open.

### 2026-12-20 · Oak across the room and a steady window sill ([#61](https://github.com/eatduckart/ninchendogs/pull/61), `6407cb7`)

F4 continues the board pattern across both axes and gives the sill top one continuous surface.

- **Automated** — Local and CI typecheck, lint, build, 1,956 unit tests (one skip), 89 rules checks and 34 browser checks (eight skips) passed.
- **Emulated** — At widths of 340, 360, 390, 884 and 1280 px the oak continued across the floor and the sill stayed steady. Both builds used 62 draw calls and had identical motion in 3,500 frame pairs. Hosted preview `133d05c` also reopened offline at all five widths in Chrome and at 340 and 390 px in WebKit.
- **Real device** — Not yet.

Phone checks and independent capture screening are still open.

### 2026-12-21 · B1 · Scene controls, G21 ([#63](https://github.com/eatduckart/ninchendogs/pull/63), `4dafb0a`)

Added three switchable treatments for the wordmark, Settings and Care, with a matching first-run hand, named controls, guarded hover and keyboard focus return. Plates remain provisional.

- **Automated** — Typecheck, lint, 1,983 unit and pack checks, 89 rules checks, bundle guard and 37 Playwright checks passed locally. One optional source test and eight profile-specific tests were skipped.
- **Emulated** — The five comparison sizes, narrow 200% text, forced colours, both theme pairs and reduced motion were checked in Chrome. Walked the hosted preview at all five sizes on build `0.1.0 · 782b889` (the GitHub test merge for `7bb2737`). Checked the default plates, all three icon sets, Guest play, Settings, keyboard return, drawer and pickers, 200% text, safe-area spacing, flat edges with reduced transparency and both live actors.
- **Real device** — Not yet.
- **Not checked** — Hardware, later lighting and owner acceptance. Plain ink needs more contrast on some backgrounds.
- **Next** — Claude pre-screen and G21 comparison, then phone acceptance. Lane B continues with B2.

### 2026-12-20 · Release switches and shared options ([#60](https://github.com/eatduckart/ninchendogs/pull/60), `180c0f1`)

F3 adds the 18 switches for G14, G15 and G20 to G26. A close-up with new expressions is its own option. No feature is accepted or switched on. The shell supplies one set of options to the sim, view and HUD. A close-up subject, an attend intent and a floor toy pick and aim are available to the next items.

- **Automated** — Local and CI typecheck, lint, build, 1,956 unit tests with one skip and 89 rules tests passed. Chrome smoke passed 34 cases with eight skips. Both local replays matched the eight recorded traces.
- **Emulated** — Local Chrome showed the release options at 340, 360, 390, 884 and 1280 px and WebKit at 340 and 390. Hosted preview `425fd30` opened offline at all five sizes in Chrome and at 390 in WebKit. At 340 and desktop the Gates choices persisted through reload and cleared together. With the F2 and F3 deploy bundles served locally, guest progress after Care continued through an update in one tab and in two, then through an offline reopen.
- **Real device** — Not yet.

Phone and creative acceptance follow the features. Live `180c0f1` matched all 123 archived files, and a fresh guest visit showed the same label in Settings and both dogs available. Lanes B and C can branch from this build.

### 2026-12-20 · Guest play on live and preview ([#59](https://github.com/eatduckart/ninchendogs/pull/59), `4c05e66`)

F2 holds new sign-ins and online sync on both hosts. Guest progress stays on the device and can travel by file. A previously signed-in player can still open separate local progress, save a copy and sign out. Settings, Privacy and DESIGN section 9 describe the hold.

- **Automated** — Local and CI typecheck, lint, build, 1,948 unit tests with one skip, 89 rules tests and 34 browser cases with eight skips passed. A local emulator account synced, reopened and signed out.
- **Emulated** — Chrome at 340, 360, 390, 884 and 1280 px and WebKit at 390 on hosted preview `09db1f5` reopened offline and copied progress. Chrome and WebKit at double text size kept a simulated returning account's progress separate through sign-out and a chosen file import.
- **Real device** — Not yet.

Live `4c05e66` matched all 123 files in the deploy archive. Fresh Chrome profiles at 340 and 390 px opened Care and Settings, copied progress, and reopened offline without a sign-in request. Hosted Google sign-in and online removal remain untested and on hold. Next check guest play in all six phone runs.

### 2026-12-20 · A shared reason for guest play ([#58](https://github.com/eatduckart/ninchendogs/pull/58), `1facdb8`)

The account view can distinguish guest-only play from a local copy or an in-app browser. A restored session can retain that reason. No runtime behaviour changes.

- **Automated** — Local types, lint and 110 focused tests passed. CI passed with 1,928 tests and one skip, 89 rules tests, 34 browser cases and eight skips. All 123 runtime files matched the preview.
- **Emulated** — Chrome walked the hosted preview at 340, 360, 390, 884 and 1280 px. Both dogs, the Care pickers and Settings were present and offline reopening worked.
- **Real device** — Not yet.

Hosted behaviour and its phone checks follow in F2.

### 2026-12-20 · One verified bundle for each site ([#57](https://github.com/eatduckart/ninchendogs/pull/57), `aa65744`)

F1 splits verification into eight jobs. Three browser projects use the same build that goes to Hosting. The required check keeps the name `verify`.

- **Automated** — Local typecheck, lint, build, workflow checks, 1,927 unit tests with one skip and 89 rules tests passed. The hosted checks matched those totals and passed 34 browser cases with eight skips. The main deployment at `aa65744` passed, publishing rules and indexes before Hosting. All 123 runtime files matched their archives on preview and live.
- **Emulated** — Chrome and WebKit reopened the downloaded build offline at five sizes. The hosted preview at 340, 360, 390, 884 and 1280 px also reopened offline. In local Chrome, Refresh as the first interaction with music on sometimes asked for more time. The two-tab case also reproduced on an earlier pair of builds. Refresh after Care succeeded in one and two tabs. Offline reopen kept the care choice. Live Settings showed `0.1.0 · aa65744`, matching main.
- **Real device** — Not yet.

Phone checks and hosted sign-in remain outstanding. Next is guest play under D33.

### 2026-12-20 · Loop kit on main and the review tasks scheduled

The loop kit merged as [PR #54](https://github.com/eatduckart/ninchendogs/pull/54) (merge
commit `e09a186`), and its
[deploy run](https://github.com/eatduckart/ninchendogs/actions/runs/50684515246) reached
live with the game unchanged. Since then:

- The owner added the permission block to their Claude settings; read back, the file parses
  and holds 16 allow and 7 deny rules.
- The builder inbox is [issue #55](https://github.com/eatduckart/ninchendogs/issues/55),
  pinned; the labels `contract` and `gate-ready` exist.
- The reviewer home `~/review-loop` was built from `origin/main` at `e09a186`.
- Three scheduled tasks are saved: `review-routine`, `review-risky` and `gate-batch`. Their
  cron lines, quiet hours and mode are in
  `docs/REVIEW-LOOP.md` step 1.4, "As set up on 2026-12-20".

Checks, by class. **Automated:** the loop's plumbing run (`--no-model --once`, role
`second`) ended with exit 0 and nothing posted, with no pull request open. **Emulated:**
none in this step. **Real device:** none.

The Gemini reviewer's dry run on this pull request's first head (`92b54dc`) returned a
structured verdict in under two minutes and posted nothing.

Builder lanes changed the same evening: Codex has no `/goal` any more, so Lane B runs on
`gpt-6.3-astra` in Persistent mode and Lane C is an ordinary `gpt-6.2-sol` chat that the
owner opens once F3 has merged (decision log, "Builder lanes after the Codex mode change (D34)").

Not checked: any run of a scheduled task; a posted Gemini verdict; the build label in the
live site's Settings; how a Persistent chat spends allowance while it waits.

Next: the owner's one sitting (Codex settings, the builder chats, the Gemini loop). This
docs pull request doubles as the loop's rehearsal: it is a `claude/` head, so it should
collect `verify`, `review/primary` from a scheduled Claude session and `review/second` from
the Gemini loop before it merges.

### 2026-12-20 · Handoff verified and the Dec 24 plan

The Codex handoff written today asked for an independent check against `origin/main`. It was
checked read-only at `ddcf35c` by 31 agents, with a skeptic on every map and three critics on
the plan. `main` is `ddcf35c`. PRs #29 to #53 are merge commits, each with a review on its
final head and three green checks; #53 merged before #52, and the decoder change was reviewed
again on that base with its six files unchanged. The live
[deploy run](https://github.com/eatduckart/ninchendogs/actions/runs/50645708478) reached
`ddcf35c` in 32 minutes 12 seconds: 1,927 tests plus 1 skipped, 89 rules checks, 34 browser
cases with eight duplicate profiles skipped, and an entry of 1,818,155 of 1,950,000 bytes.
Both model hashes are unchanged in roster order, at 24,983 and 24,939 of 25,000 triangles
drawn at once. All eight gate switches match the decision log. Nothing on GitHub is newer
than the handoff.

Corrections to the handoff. A fourth main verification reached the old 40-minute limit (the
run after #45 at `7c8fba8`; that change went live with `7f550ab`). The 320 px focus check
recorded 763 samples, not 764. The 345 account checks ran on `9096d65` and again on
`ec9b724`. The live entry is 1,818,155 bytes (the local build, 1,818,156). The 24,939 figure
is the most drawn at once; the second pack's model record lists 48,677 triangles including
wardrobe meshes. Every PR review is a comment from the shared account, so independence is a
procedure, not a GitHub rule. In practice a PR needs 45 to 75 minutes of verification, not 35.

Main finding: the hosted sign-in hold was procedural only. The live and preview sites offer a
working sign-in button in Settings and in the one-time invitation
(`src/account/account.ts:115-124`); nothing in the build held it back. The owner chose
guest-only for Dec 24 (D33), and item F2 switches those entry points off.

The owner's five findings, seen on "all screens, specifically tested on desktop and fold6
cover screen". Causes were read from the code, not yet reproduced on a device:

- The floor planks stop short of the right side: the planks texture never repeats
  (`src/scenes/home/room.ts:150-154`).
- The window sill flickers while the camera moves: two surfaces share one plane at sill
  height, and the reveal is double-sided (`room.ts:107-113` and `:132-134`).
- The beds go unused: no routine can send a dog to a bed.
- Toys on the floor hold the dogs up: each one is a keep-out 0.5 m wide
  (`src/sim/toyBodies.ts`).
- The dogs hold each other up: the centre-circle rule keeps them about 10 cm further apart
  than their drawn bodies need.

The plan, approved by the owner today:

- A switch-gated train released on Dec 24 (D32): a new feature is switched on only once the
  owner has accepted it on a phone. One freeze at noon Eastern on Dec 24 for every kind of
  change; small fixes the owner asks for until 3 pm.
- Guest-only on release day (D33). Phase 2 is exactly the 15 backlog items (D36), with G14
  and G15 pulled forward and new gates G20 to G28.
- The current 3D assets are locked byte for byte; new shapes are code-built first (D35).
- The three-agent loop (D34): Codex builds everything in three lanes; Claude is the primary
  reviewer and publishes the review pages; Gemini Neon gives a second opinion on risky PRs
  and on every `claude/` PR; the builder merges by rule. The reviewer roles were swapped later
  the same day ("swap the roles and tell the main session").
- Lane A starts with F1 (CI split), F2 (guest-only), F3 (switches and contract additions), F4
  (room look) and F5 (asset lock), then movement; Lanes B and C start once F3 has merged.
- Every new switch is provisional at today's behaviour, and the recorded sim traces stay
  unchanged while it is undecided.
- Where to read: `docs/DECISIONS.md` (D32 to D36, G20 to G28 and the log),
  `docs/BUILDER-BRIEF.md` (lanes, order, definition of done), `docs/REVIEW-LOOP.md` (setup
  and protocol) and `REVIEW.md` (the review checklist).

- **Automated** — This change is documents and review-loop scripts only; no game code
  changed. CI `verify` on the PR is the check; the loop scripts' own checks are reported in
  the PR.
- **Emulated** — None for this change.
- **Real device** — No device results exist yet. The six-phone run is on Dec 22.

Not checked: the hosted Firebase facts in the handoff (the guest preview's expiry on Dec 27
at 10:45 am Eastern, which build it serves, the byte comparisons with the hosted sites); the
handoff's emulated figures, which were not run again; the five findings on a device; the
review loop end to end. Next: the owner sets up the loop (`docs/REVIEW-LOOP.md`, steps 0 to
3), Lane A opens F1, and the loop is confirmed end to end on F1 before Lanes B and C start.

### 2026-12-20 · Start the model decoder with a complete room

The [verification allowance](https://github.com/eatduckart/ninchendogs/pull/53)
reached main at `fcb3bbc`. Its preview used `582b561`. The first
verification took 35 minutes 7 seconds and the browser step passed
34 cases with eight duplicate profiles skipped. This change brings
the same decoder code, tests and checklist from `c671422` onto that
base. Its earlier three runs stopped at the previous time limit.

The [decoder review](https://github.com/eatduckart/ninchendogs/pull/52)
records the independent checks, hosted preview results and selected
views. Check the [main runs](https://github.com/eatduckart/ninchendogs/actions/workflows/deploy.yml)
for deployment. Home and retry load in sequence. Before adding concurrent
views, keep the decoder ready for a second caller when the first cancels.

In WebKit we varied decoder response times during a model interruption.
On 13 of 16 returns the script started before the whole room was ready. Ten times its
temporary address was released before the browser reported a result. Once
WebKit reported a resource error. This explains that error. The earlier lone
promise report still has no confirmed source.

Download and check the decoder alongside the models and sofa. Create its script
only once all files arrive. Keep one deadline, cancellation and a fresh retry.
Restore the self-hosted address right after the constructor reads the temporary
one. The browser test now checks the script count and includes the step and
category for future reports. It keeps raw messages and addresses out of the log.

- **Automated** — Two new checks showed early startup before the change.
  Type checking, lint, 1,936 tests in 140 files with source models, 89 rules
  checks and the build passed. The entry used 1,818,156 of 1,950,000 bytes.
  All 17 checked files on the verification preview matched its archive.
  At `c671422`, 192,960 simulated first servings covered 40 seeds, every
  tick from 19 to 420, all four foods, the pair and both solo choices.
  Each gave exactly one credit and one player-started count at the first
  bite. The longest wait for that bite was 8.32 seconds. Separately,
  345 checks on local demo services covered profile changes and upgrades.
- **Emulated** — In the toy preview, 769 frames across Chrome and WebKit
  kept Back focused and the choices in place through pickup and release.
  We screened 67 views across 22 visits. At about 94 seconds in one quiet
  WebKit visit, one dog stood almost completely in front of the other. The
  meal view showed both clearly. In four local quiet replays at 390 × 844
  the nearer dog could cover the farther head for up to 9.25 seconds.
  Both models remained present. In two examples Care → Call brought both
  side by side within six seconds. Four further strokes in two visits
  reached the intended dog. Keep the approved Follow camera. Review
  any different movement with the owner first.
  On the verification preview, all 22 visits passed, with 67 views
  screened. The 763 samples at 320 px and double text kept Back in
  place. Three more WebKit visits opened, reloaded and reopened offline
  with both dogs. The account checks above used 30 isolated local
  browser contexts and a simulated popup. No hosted sign-in.
  In a local 200% text check with immediate input, focus could arrive
  92–263 ms before the centre of the first choice was visible. A faster
  reveal crossed a projected box twice. Keep the eased reveal. Reduced
  motion showed the choice immediately. With the decoder change, Chrome,
  WebKit and headless Chromium each passed 34 browser cases with eight
  duplicate profiles skipped. Across 100 extra WebKit returns, one short
  read recovered automatically and two waited for Try again. All brought
  both dogs back. No page or console errors. In 16 traced cases the
  incomplete rooms started no decoder script. Each retry started one. The
  three approved round B pages and portable copies opened offline.
  Separately, WebKit logged an empty decoder reply on four local
  HTTP 304 revalidations. Two full responses and two cache hits with
  the site's headers were clear. Keep the integrity check.
- **Real device** — Unverified. On December 22 check an interrupted load,
  a quick return, offline play and the first meal on the six screen and mode
  combinations. Try Toy as soon as Care opens at 200% text, both with and
  without motion. Check the focus ring and Back. Keep hosted Google sign-in
  and sync on hold. Use December 23–24 for stabilization.

### 2026-12-20 · Time for the required verification

The [steady toy controls](https://github.com/eatduckart/ninchendogs/pull/51)
reached main at `30e8395`. The preview used `73d1faa`. The
[deployment](https://github.com/eatduckart/ninchendogs/actions/runs/50616910487)
included the earlier [transfer check](https://github.com/eatduckart/ninchendogs/pull/50).
That earlier deployment had stopped at 40 minutes. Its log showed Back moving
before a press but did not identify which picker was open. The site remained
on `08693b2` until the combined update.

Verification of the care choices, toy controls and
[decoder timing](https://github.com/eatduckart/ninchendogs/pull/52)
also reached 40 minutes. Three runs on the same decoder change stopped
after 26 to 29 minutes in the browser step. Earlier checks passed and
the logs reported no assertion. The browser results remain open. A
successful verification on the earlier transfer change had 57 seconds
to spare.

Allow 60 minutes for both `verify` jobs. Keep every test, device profile,
per-test limit and publishing condition. Preview and deploy still need
a green check. Their own limits stay at 15 and 20 minutes. No game change.
Review the decoder separately on the new base before merging it.

- **Automated** — Checked both workflow files as YAML and as bytes. Only
  the two time allowances changed. Local type checks, lint, 1,932 tests in
  140 files including source models, 89 rules checks and the production
  build passed. The entry used 1,817,785 of 1,950,000 bytes. All 17 files
  checked on the combined live build matched its archive.
- **Emulated** — From `08693b2` both waiting and choosing Refresh with
  another tab open preserved guest progress through an offline return.
  Three WebKit visits opened the room, reloaded and reopened offline with
  both dogs. Chrome and WebKit each passed 34 local cases on
  the current build, with eight duplicate profiles skipped in each.
  WebKit used the site's cache headers.
- **Real device** — Unverified. On December 22 check six screen and mode
  combinations on the Fold6 and iPhone. Try a quick return, an interruption,
  offline opening and Toy with large text. Watch the first meal and quiet
  play separately. Keep hosted Google sign-in and sync on hold. Reserve
  December 23–24 for stabilization. Only the owner shares the build.

### 2026-12-20 · Steady toy choices through a pickup

The [complete transfer check](https://github.com/eatduckart/ninchendogs/pull/50)
reached main at `98ed170`. The hosted preview used `c824702`.

At 320 px with 200% text, picking up the macaron ball moved Back up by 64 px.
A tap aimed at its previous centre could choose Rope toy. Size each button for
the pending line and every possible holder from the current roster. Only the
current reason appears and is read. For an early tap, reveal the extra row
without moving its targets. Give the view time to clear the visual caption
each time the drawer grows. The live region updates immediately. Reduced
motion needs only the layout and draw. G2 settings and all five approvals stay.

The last CI verification finished with 57 seconds to spare. For the added
pickup check, group independent layout reads between presses. Each reduced-motion
press in the helper still checks two frames and its target centre. The eight
applicable local Chromium cases took 327 seconds before grouping and 294
after. Keep all profiles, inputs, assertions and limits.

- **Automated** — Type checking, lint, 1,932 tests in 140 files with the source
  models, 89 rules checks and the production build passed. The entry used
  1,817,785 of 1,950,000 bytes. Three simulation cases and one speed check
  ran long while browser suites shared the machine. All passed in the full
  run on its own with the same limits. The previous live build `08693b2` and
  the transfer preview each matched their CI archives on all 17 checked files.
- **Emulated** — In the transfer preview one interrupted read recovered on its
  own. After two, Try again brought both dogs back together. On this change,
  Chrome, WebKit and headless Chromium each passed 34 browser checks with
  eight duplicate profiles skipped. Across 38 Chrome and WebKit runs at
  100%, 150% and 200% text, including early taps and reduced motion, all
  2,512 sampled draws kept the visible drawer and caption clear of both
  projected boxes. All sampled button centres reached the right controls.
  At 320×844, 340×740 and 390×664 with 200% text, 2,084 frames through
  pickup and release kept Back focused and all five controls in place.
  One WebKit run reported an unhandled promise on an interrupted transfer.
  The same suite passed on rerun, as did 64 targeted replays. The source
  is unconfirmed. A separate decoder timing issue has its own follow-up.
- **Real device** — Unverified. Keep December 22 for the six runs. Check the
  first meal, including whether one dog stands in front of the other at the bowl
  as seen in one preview. Try an early Toy choice. At 200% text watch Back,
  the four choices and the caption through pickup and release. Keep hosted
  Google sign-in and sync on hold.

### 2026-12-20 · A complete room after a quick return

This follows [offline music](https://github.com/eatduckart/ninchendogs/pull/49)
at `08693b2`. In the WebKit report from [the Care review](https://github.com/eatduckart/ninchendogs/pull/48),
a model stream ended at 16,112 of 2,257,592 bytes with a 200 response.
Check the GLB header and decoded byte count before starting the scene. One short
prefix with a matching header gets a second read of that same version. Keep the
original 30-second limit and cancellation signal. A second incomplete response
leaves both dogs together off screen until Try again. The decoder, models and sofa
still download in parallel. A source capture with no recorded size uses the header.

- **Automated** — Type checking, lint, 1,931 tests in 140 files with the source
  models, 89 rules checks and the production build passed. The entry used
  1,817,303 of 1,950,000 bytes. Three runs reached the 40-minute CI limit
  during browser checks. Use both workers for independent Vitest files on
  two-CPU CI runners. With two logical CPUs locally, the same 1,924 cases
  passed in 478 seconds with one worker and 317 with two on the combined
  working copy. With source models, all 1,932 passed in 319 seconds there.
  Keep rules and browser checks serial in CI, with all the original time
  limits and assertions. All 17 checked files from the previous live
  build `5d090cd` and the music preview `b82b129` matched their CI archives.
- **Emulated** — Chrome and WebKit each passed 33 browser cases with six duplicate
  profiles skipped. The same 33 passed in headless Chromium. In three offline
  visits to the [music preview](https://github.com/eatduckart/ninchendogs/pull/49),
  Chrome produced an audio signal after a tap for each time of day, went quiet
  with Music off and resumed with it on. Listening on the phones still matters.
  In a combined local build 20 quick WebKit reloads, ten with delayed music, kept
  all six home files and all three tracks available offline. No cache or renderer
  messages appeared. With a worker controlling an offline visit, Chrome and WebKit
  each recovered from one simulated short read and offered Try again after two.
  Both also kept progress moving forward on slow transfers. A stalled transfer
  reached the original timeout and one tap restored the room after reconnecting.
- **Real device** — Unverified. On December 22 record the build and channel
  for [each phone run](docs/DEVICE-CHECKLIST.md). Check the first return,
  interruption, touch, sound, motion and screen reader responses. Keep hosted
  Google sign-in and sync on hold.

### 2026-12-20 · Music on an early return

The [Care decisions](https://github.com/eatduckart/ninchendogs/pull/48) reached
main at `5d090cd`. The phone-sized preview `32f0f4e` kept Wardrobe in Settings,
all four foods in reach and the full-bowl caption visible with sound off. The
guest invitation waited through a quiet visit and one stroke. A meal completed
the pair. Later held after reopening and in a second tab.

On a quick reload, WebKit sometimes closed the page during three music writes.
After the room opens, ask the active service worker to keep the three whole tracks
in its bounded audio cache. That work can finish after the page closes. Keep
the page fallback for development, an unavailable worker or a wait over 15 seconds.
Optional development packs stay on the page. Care and saves never wait for music.

- **Automated** — Type checking, lint, 1,924 tests including source models,
  89 rules checks and the production build passed. The entry used 1,816,691 bytes.
  The tests cover a first visit without a controller, optional packs, blocked
  registration, a long wait, a worker change, other sites and offline return.
- **Emulated** — Chrome and WebKit each passed 32 applicable cases with four
  duplicate profiles skipped. Chrome held one track until the last game tab
  closed, then inspected storage without opening the game again. Three more
  repeats passed. On both engines all three files matched their recorded sizes
  and served the requested two bytes offline. Separate quick returns also matched
  all three full digests. Chrome decoded three stereo tracks offline. The
  desktop WebKit runner lacked the offline audio decoder, so listening still
  belongs on the phones. The short model response needs its own check.
- **Real device** — Unverified. On December 22 try the early reload and listen
  after one tap on an offline return. The first visit still needs time online
  for downloads. Hosted sign-in and sync stay on hold.

### 2026-12-19 · A readable response to a stroke

A toy pickup could replace a stroke in the same step, or before the next HUD
refresh. This also changed what reached the live region. Keep a stroke visible for
the length of one keyboard stroke (1.5 seconds). A new stroke can replace it.
A refill or a toss without a clear spot still has priority. The enlarged-text test
now uses a different Pet control at each size, so it starts a new stroke each time.

- **Automated** — The two new cases reproduced the overlap before the change.
  The 66 focused tests passed after it. Type checking, lint, 1,917 tests and
  89 rules checks passed. The production entry used 1,816,130 bytes.
- **Emulated** — Chrome passed all 31 applicable cases with two duplicate
  profiles skipped. WebKit passed six enlarged-text runs across three profiles.
  Separately, in 30 instrumented quick reloads on the earlier revision, three
  reported a closing cache operation. One also received only 16,112 bytes of a
  2,257,592-byte model with a 200 response. No partial home appeared. One Try
  again opened the room, with a renderer message during recovery. Follow up
  separately on the music writes and the short transfer.
- **Real device** — Unverified. On December 22 check the response with touch
  and a screen reader, quick reload and offline return. Hosted sign-in stays on hold.

### 2026-12-19 · One stroke, one invitation and room for keyboard control

The [independent review](https://github.com/eatduckart/ninchendogs/pull/48#pullrequestreview-6427979538)
found that crossing a back paw during a stroke could move the offer forward twice.
A stroke now contributes its first accepted contact once, even if a paw tucks away.
Saved progress is unchanged. An open tab also checks for a choice made in another
tab before showing the invitation.

At double text size, focus on Pet or Call could leave only 16 px for the room.
The home now measures those controls. A narrow screen shows the focused pair,
then the next pair as focus moves. All four controls stay in the tab order.

- **Automated** — Type checking, lint, 1,915 tests, 89 rules checks and the local
  production build passed. The entry used 1,815,948 bytes. The new pointer cases
  cover a continuous stroke, contact starting on a paw and a new stroke after lift.
- **Emulated** — Chrome passed 31 applicable browser cases with two duplicate
  profiles skipped. In 16 additional Chrome and WebKit runs both second tabs
  remembered Later. Across 102 measurements, including folding, larger text and
  reduced motion, every visible control stayed reachable. The smallest measured
  gap to either dog was 18.9 px. WebKit’s external account helper request was
  blocked in each of its eight runs. No account was used.
  In two supplemental WebKit suites the iPhone-sized reload opened the home
  but reported a cache operation as the page closed. Each suite passed the other
  30 cases, with two duplicates skipped. Six focused repeats gave four clean
  returns, one cache message and one retry screen. The retry needs a separate check.
  In a timed comparison of the previous and reviewed builds, one of seven returns
  on each logged cache activity while the page closed with three music writes still
  pending. The room opened on all fourteen. In another eight visits on the reviewed
  build all six home files were staged and all three tracks served ranges offline.
- **Real device** — Unverified. On Dec 22 check the [six runs](docs/DEVICE-CHECKLIST.md),
  especially the shortest screen, keyboard focus, immediate reload and offline music.
  Use Got it on the Home Screen tip in Safari. Keep hosted sign-in and sync on hold.

### 2026-12-19 · Room for the guest invitation

The invitation could cover both dogs as a meal began. The home now measures its full
height, including wrapped text, before bringing it into view. It makes room again after
closing Food and waits through a throw. Reduced motion fits the view immediately.
The approved Follow and toss settings are unchanged.

- **Automated** — Type checking, lint, 1,912 tests in 140 files, 89 local rules checks
  and the build passed. The entry used 1,815,680 of 1,950,000 bytes. The new checks
  cover the card appearing, resizing and leaving, and a throw during the quiet wait.
- **Emulated** — Chrome passed 31 applicable browser cases with two duplicate profiles
  skipped. Five Chrome and four WebKit runs covered 320 × 680 through 884 × 1104,
  including 200% text and reduced motion. Across 63 samples the smallest measured
  space around either dog was 24 px. No visible action was covered. All 36 stills
  were screened privately. At 320 × 680 with larger text the dogs can look small.
  The WebKit checks blocked an external sign-in helper request in each run.
  In Chrome two solo games still earned progress. One stroke and the first bite
  brought the offer after three quiet seconds. Later held on reopening. With sound
  off a full bowl still got a caption and a brief glance.
- **Real device** — Unverified. Check the meal, the short view with larger text and
  the return from Food on the [six Dec 22 runs](docs/DEVICE-CHECKLIST.md).
  Choose only Later. Hosted Google sign-in and sync remain on hold.

### 2026-12-19 · Wardrobe, everyday care and the guest offer

The owner approved all five [round B choices](docs/DECISIONS.md#reviews-approved-on-2026-12-19)
after [#47](https://github.com/eatduckart/ninchendogs/pull/47) reached main at `a5ab73d`.
The original pages stay intact. Wardrobe remains in Settings and Food keeps all four
choices together. The brighter look and the glance with a full-bowl caption are decided.
Earlier dev selections no longer change them. A top-up leaves a nap or a drink in progress.

For G6 the implementation counts an accepted stroke, the first bite of a serving, the first
sip prompted by a pour or a completed game after a throw. Each player action counts once.
All care still earns progress. Two completed actions in one visit and three quiet seconds
allow the once-per-device offer. The hosted Google sign-in and sync hold stays in place.

- **Automated** — With both approved source fixtures and the recipe input, 1,910 tests
  passed, along with type checking, lint, 89 local rules checks and the production build.
  Across 13,080 steps of eight simulations the visible differences were 24 full-bowl
  acknowledgments and 20 gaze samples. No model bytes changed.
- **Emulated** — Chrome passed 31 applicable browser cases with two duplicate profiles
  skipped. At 390 × 844 the full bowl got its caption with sound off. In the seed 1
  visit the save kept two solo games without an offer. A stroke and a meal brought it
  up three seconds after the first bite. Later held across a reload and two more strokes.
  The card could cover the dogs at the meal. Keep this view in the layout checks.
- **Real device** — Unverified. Use the [updated checklist](docs/DEVICE-CHECKLIST.md)
  for the six Dec 22 runs and repeat affected checks after any Dec 23–24 changes.

### 2026-12-19 · Review pages and the phone run

All 18 PRs from #29 through #46 are on main. The latest game changes are in
`7f550ab`. A later documentation merge will also have a new build id. The preview and
live ids differ. Record the one shown in Settings for each run.

The [three review pages](docs/DECISIONS.md#open-reviews-prepared-on-2026-12-19)
keep the owner’s replies on the device. There are five choices and no new decisions.
The [device checklist](docs/DEVICE-CHECKLIST.md) now covers fast taps, the Settings
header, the first spoken result, updates with two tabs and the fold during a throw.

- **Automated** — The merged source tree matches the combined local check. Chrome
  and WebKit each ran 31 applicable browser cases with two duplicate profiles skipped.
  The local preview build used 1,815,427 entry bytes of the 1,950,000 budget.
  The three source pages and their three portable copies passed offline checks for
  navigation, 200% text, approvals, feedback, local storage and downloads. All replies
  in those checks were temporary test data. The earlier Wardrobe evidence is unchanged.
- **Emulated** — In desktop WebKit 27.2 three reload checks on local Vite reported
  an empty decoder response on HTTP 304, even though the home opened. This also
  happened without a worker. The full run passed with the Hosting cache headers.
  Three fresh visits to the #43 Hosting preview each reloaded without warnings and
  opened offline with both dogs and all six required files staged. In an iPhone-sized
  WebKit session, a simulated share, cancellation and fallback download preserved
  two care actions. No file was shared. All four gate images were screened under §8.
- **Real device** — Unverified. Preserve December 22 for the six phone runs and
  December 23–24 for stabilization. Hosted Google sign-in remains on hold. Check
  the same candidate again after any change that affects one of these runs.

### 2026-12-19 · Keep an early Food or Toy choice ([#46](https://github.com/eatduckart/ninchendogs/pull/46), `7f550ab`)

A fast second tap could open a picker just as the tray was about to move focus to the first button. The tray now prepares its opening focus before painting. The chosen picker keeps focus. The number of Care cues stays the same.

- **Automated** — Two tests reproduced the timing issue. The first CI browser run reached its 40-minute limit. After integrating #44 and #45 the two-file patch was byte-identical and reviewed again. The local check passed 1,901 tests, 89 rules checks, build and 31 browser checks with two duplicate profiles skipped. The new PR checks passed.
- **Emulated** — [Preview build 5596b26](https://github.com/eatduckart/ninchendogs/pull/46). All 24 fast pairs at ordinary and doubled text kept the intended picker, focus and both Escape paths. At 4× CPU slowdown all 40 pairs reached the right choice with focus. Of these, 39 started the second touch on an open button. In the other pair it came before the drawer appeared. A local 340 × 780 repeat with doubled text reached all 40 choices too. Screened the 37 captures.
- **Real device** — Unverified. Try both quick choices on each phone, including with larger text.

### 2026-12-19 · Keep Settings in reach and announce the first copy ([#45](https://github.com/eatduckart/ninchendogs/pull/45), `7c8fba8`)

Scrolling to a lower control keeps the title and Close in place. The Save a copy result has a polite status region even while empty. The same applies when loading a copy. A six-pixel inset leaves room for the focus ring at both edges of the scrolling body.

- **Automated** — The first tests reproduced a header above the viewport and an absent status role. Independent review added a check at the lower edge. Reproduced the zero gap without the inset. On the reviewed revision 1,899 tests, 89 rules checks, build and 31 browser checks passed. Two duplicate profiles skipped the single phone matrix. CI passed.
- **Emulated** — [Preview build 55c0fd0](https://github.com/eatduckart/ninchendogs/pull/45). Close stayed in place in 33 observations. Chrome exposed the status before the first copy and after both file actions. Three layouts had 6 px clear above and below the focused Save button. Install help and Escape worked at 340 and 390 px. Scrolling to About at 390 px can reveal the account section and prepare its library. In two such checks the browser harness blocked the script before it went out. The other eleven visits had no off-site attempts. No sign-in was selected. Screened all 23 captures.
- **Real device** — Unverified. Listen to the first copy result in VoiceOver or TalkBack, then check the next caption after closing Settings.

### 2026-12-19 · Less repeated verification work ([#44](https://github.com/eatduckart/ninchendogs/pull/44), `26dc8cc`)

Two layout tests now check that a control is enabled and still, measure its size and tap its centre. Other tests reuse identical model input bytes across fresh scenes, observe the same seeds once and project each camera corner once. Comparisons, isolated runs, timeout and browser coverage stay the same. No change to the game. The main deployment after #40 ran out of verification time before publishing. The next successful deployment (#41) included those changes. The deployment for #43 also reached the limit before publishing. Its changes remain on main.

- **Automated** — Local check passed 1,899 tests, 89 rules and 31 browser cases, with two duplicate profiles skipped. Build passed. Compared 10,000 projections and 19 decodes per pack. A local control probe held back presses for moving, covered, small and offscreen buttons. Independent review and all PR checks passed. The PR’s verify job took 27 m 43 s of 40 minutes. Runner speed varies.
- **Emulated** — [Preview build 268592f](https://github.com/eatduckart/ninchendogs/pull/44). All 96 menu targets fit. Four settled views gave at least 30.7 px of clearance. A throw with a storage notice kept its controls reachable in all 47 samples. Screened all 25 captures.
- **Real device** — Unverified. Keep physical refresh rate and touch timing in the phone checklist.

### 2026-12-19 · Room for Care through a fold and a toss ([#43](https://github.com/eatduckart/ninchendogs/pull/43), `395ad91`)

Open Care, the taller picker, a caption and a storage notice now share the measured screen. The camera keeps the tallest tray in mind through a throw and refits on a fold. The usual closed view keeps its 108 px allowance. Both approved camera choices stand.

- **Automated** — All 1,899 local tests with the two optional source inputs, 89 rules checks, 31 applicable browser checks and production build passed. Two duplicate profiles skipped the single phone matrix. A separate probe of 180 greeting poses per pack found the lowest point at floor level to within 2 mm. Independent review and CI passed.
- **Emulated** — [Preview build 2ee3445](https://github.com/eatduckart/ninchendogs/pull/43). Across 44 settled views the smallest gap was 20.9 px. All 242 button samples and 96 menu checks fit. The 694 measurements during folds, notices and keyboard file copies included a 0.7 px margin on a short screen. A supplemental probe expected a notice to tuck away at 340 × 844. It fit. Separate visits confirmed all five controls and the tuck, focus and return at 340 × 780. Screened all 168 captures. In a ten-minute local Chrome visit 26 care moments survived a reopen. A separate check confirmed offline export with the server stopped.
- **Real device** — Unverified. Check the opening motion, keyboard copies with safe areas, short screens and folding during flight. A ball can briefly pass behind the opening tray. Look for a caption continuing into the next moment of play.

### 2026-12-19 · A separate local save for each player ([#41](https://github.com/eatduckart/ninchendogs/pull/41), `7560eb2`)

A deliberate sign-in can join a fresh guest save once. Earlier shared saves stay local, playable and exportable. Changing players keeps later writes and copies with their own session. Both removal questions offer a copy. Removal waits for a usable local save and a complete sync. An installed redirect waits for all changes to reach storage.

- **Automated** — Local check passed 1,838 tests in 136 files with one source-dependent case skipped. The recipe and optional source checks passed separately. All 89 local Firestore rules checks and 30 browser checks passed. Production build passed, entry 1,808,460 bytes. Fakes cover both close reasons, returning tabs, stale sessions, opening storage, delayed sign-in and both removal paths while an import competes with a sync.
- **Emulated** — [Preview build b27c57b](https://github.com/eatduckart/ninchendogs/pull/41). The signed-out page, a temporary storage interruption, Retry and a guest copy worked. Offline reopen retained one care action. Loading that older copy after a second action kept both, including on another offline reopen. All six cached assets matched their hashes. Local demo emulators and a substitute sign-in flow passed 106 checks in 12 contexts on the final revision, including A → guest → B → A and the import limit. The preceding run covered 301 checks in 24 contexts. A second tab can show an earlier count until its next sync.
- **Real device** — Unverified. Hosted sign-in is still on hold. After clearance check installed return and private accounts. Use only emulator accounts for removal.

### 2026-12-19 · Care fits narrow screens and shows each toy’s turn ([#42](https://github.com/eatduckart/ninchendogs/pull/42), `3abaa1d`)

Food and Toy fit one row at ordinary size and reflow at larger sizes. A dashed “On its way” becomes “With …” at pickup. The drawer measures captions, notices, safe areas and the top bar for the camera. A crowded notice returns on focus or closing Care.

- **Automated** — Local check passed all 1,778 tests in 136 files. Production build passed at 1,801,184 entry bytes. All 31 applicable browser checks passed. Two duplicate projects skipped the one phone-width matrix. Reproduced late and replaced notices before the follow-up. All 16 focused checks passed after the change.
- **Emulated** — [Preview build e2751a1](https://github.com/eatduckart/ninchendogs/pull/42). 96 hit checks at 320–390 px and 231 further checks at 340–390 px. Checked Escape, focus, 200% text, the offer and the pending → held → available sequence. The camera uses these measurements in #43.
- **Real device** — Unverified. Check text scaling, touch targets and notice focus in tab and installed modes.

### 2026-12-19 · Follow the roll into the toss and review a water cue ([#40](https://github.com/eatduckart/ninchendogs/pull/40), `86243ef`)

Repeated tosses wait in order. Pickup clears them even during the wait. The fetcher follows the chosen toy through the roll and flight, including when another toy is already moving. Full-bowl taps keep the existing sound. G4 offers a caption or a caption with a brief glance, with no forced drink. Both G1 holds stay in place.

- **Automated** — Local check passed 1,778 tests and skipped one source-dependent case. Build and 24 browser checks passed. Overlapping toys kept the target for 70/70 and 126/126 steps. Seed 5’s fourth serving now falls after the minute. A check through 72 seconds covers its finish. Independent review and CI passed.
- **Emulated** — [Preview build c4ea2d9](https://github.com/eatduckart/ninchendogs/pull/40). Two guest runs at 390 × 844 each kept the rope as gaze target for all 63 floor and 80 flight samples. The held and both provisional water options were checked with a full bowl. Each eligible visitor responded in turn across two seeds, with no drink added. Screened the views and wording under §8.
- **Real device** — Unverified. Try both toy paths and the held refill response on both phones. G4 is open.

### 2026-12-19 · Room for offers, notices and Care ([#35](https://github.com/eatduckart/ninchendogs/pull/35), `975acb1`)

The sign-in and install cards wait during Care. Escape steps back to the picker opener first, then closes Care. Notices return on focus. Settings announces inside the dialog and offers repeatable iPhone install help. G6 timing is unchanged.

- **Automated** — 1,632 tests in 133 files, build, 24 browser cases, CI and independent review passed. The full-source recipe case was skipped here with LFS pointers and passed separately in #32.
- **Emulated** — [Preview build ade81ea](https://github.com/eatduckart/ninchendogs/pull/35). At 200% text on 340, 360 and 390 × 844, 231 button samples passed size and centre-hit checks. All six picker visits restored focus and the storage actions. Later held through reload. An iPhone user-agent check reached About help twice. Follow up on the narrow wordmark and room for the scene.
- **Real device** — Unverified. Check Safari install help, keyboard return, large text, VoiceOver and TalkBack.

### 2026-12-19 · A warm answer to meals and taps ([#37](https://github.com/eatduckart/ninchendogs/pull/37), `94eddc7`)

One first serving waits through the greeting. A curious sniff leads into eating and favourites keep their eager approach. A tap during a nap restores a look toward the player. The two held G1 switches stay held. Recheck two delayed synthetic paths before supporting a different pack order.

- **Automated** — 1,641 local tests, production build, 18 browser cases, CI and independent review passed. A delayed favourite and movement drift found in earlier verification were corrected without lowering the movement threshold.
- **Emulated** — [Preview build 8674968](https://github.com/eatduckart/ninchendogs/pull/37). At 390×844 an early serving led through a 1.6 s sniff to eating. Both favourites went directly to eating. Each run saved one meal. In two sandbox runs a quiet tap led to a happy look toward the player. Section 8 screening complete.
- **Real device** — Unverified. Check first servings, sharing, ordinary and favourite meals and waking. The remaining G4 choices stay open.

### 2026-12-19 · Account operations follow the starting session ([#33](https://github.com/eatduckart/ninchendogs/pull/33), `10c5287`)

Confirmations, redirects, cloud operations and sign-out check the starting identity and session through each wait. Preview can change only its preview record and cannot remove an account. Online removal waits for Web Locks support. Ordinary sign-in and sync can run without it.

- **Automated** — 1,657 local tests, 89 demo rules checks, build, 18 browser cases, CI and independent review passed. Includes two- and three-tab fakes and both return orders.
- **Emulated** — [Preview build 88ff331](https://github.com/eatduckart/ninchendogs/pull/33). The signed-out guest could export and reload one stroke at 390×844. No removal actions were shown. Settings regained focus and the open-screen layout fit at 884×1104. No hosted sign-in.
- **Real device** — Unverified. Check guest controls on both phones. Hosted Google sign-in stays on hold.

### 2026-12-19 · Complete home on retry and offline reopen ([#38](https://github.com/eatduckart/ninchendogs/pull/38), `fef62ce`)

A retry renews the decoder and discards late results. An update stages the shell, active models, marks, decoder and sofa together and checks full digests before activation. Optional packs and music keep their own warmup.

- **Automated** — 1,562 local tests plus pack recheck, build, 24 browser cases, CI and independent review passed.
- **Emulated** — [Preview build 00ba9c7](https://github.com/eatduckart/ninchendogs/pull/38). One interrupted decoder request gave a single retry and zero pet controls, then both returned without reload. Offline reopen kept all six staged assets. Separate loopback Chrome upgrades covered last-tab close, Refresh and incomplete installs retaining the previous version. Native Chrome and a server cut confirmed recovery after two inconclusive instrumented navigations.
- **Real device** — Unverified. Check an installed offline reopen after each upgrade path and a one-tap retry.

### 2026-12-19 · Toss timing and repeated choices ([#39](https://github.com/eatduckart/ninchendogs/pull/39), `6709793`)

Measure active play against the last view drawn. Keep choices in order and clear any still pending when the toy is picked up. The picker label and extra simulation coverage follow separately.

- **Automated** — Local check (1,550 tests plus 237 pack rechecks), build, 18 browser tests, CI and independent review passed. Covered 120 Hz sequencing, suspension, sustained slow play and pickup during a development skip.
- **Emulated** — [Preview build 06128bb](https://github.com/eatduckart/ninchendogs/pull/39). At 390 × 844 three quick selections launched three times. In a separate run pickup cancelled a repeat through the subsequent set-down. Simulated hidden visibility for 8.1 s advanced no play time.
- **Real device** — Unverified. Check a physical fold, a return from the background and toy timing at high refresh.

### 2026-12-19 · Storage retry and a safe refresh ([#34](https://github.com/eatduckart/ninchendogs/pull/34), `b74540e`)

Check that the current progress is on this device before activating an update and again before reloading. An update from another tab keeps this visit open. Show a copy and a retry when storage cannot be reached.

- **Automated** — Local check (1,557 tests and 237 pack rechecks), build, 18 browser checks, CI and independent review passed. Coverage includes slow and interrupted writes, a full history and a change during retry.
- **Emulated** — [Preview build 1160c4c](https://github.com/eatduckart/ninchendogs/pull/34). At 340 × 844 with storage temporarily restricted the exported stroke remained after retry and reload. Focus moved to Save a copy. At 390 × 844 the guest controls, both pickers and Settings worked through a resize to 884 × 1104.
- **Real device** — Unverified. Check the download, the retry and an installed update with progress on both phones.

### 2026-12-19 · Model builds and clip selection ([#32](https://github.com/eatduckart/ninchendogs/pull/32), `33ae8d2`)

Selection and receipts use all 32 excluded IDs and the actual pack. A temporary eyelid rebuild matched the approved model and manifest byte for byte.

- **Automated** — 1,544 local tests, the optional source fixtures, the build, 18 browser checks and CI passed. The models use at most 24,983 and 24,939 visible triangles.
- **Emulated** — [Preview build 1e83a13](https://github.com/eatduckart/ninchendogs/pull/32). Hosted model hashes matched both approved files. Both dogs loaded at 390 × 844 and 884 × 1104.
- **Real device** — Unverified. Check blinking and movement on both phones.

### 2026-12-19 · Music after reconnect and the sofa cache ([#36](https://github.com/eatduckart/ninchendogs/pull/36), `cbf5d4e`)

A trusted gesture can retry an interrupted track once. Only the versioned sofa received a longer cache header.

- **Automated** — 1,525 tests, 87 demo rules checks, the build, 18 browser checks and CI passed.
- **Emulated** — [Preview build 56e7f8e](https://github.com/eatduckart/ninchendogs/pull/36). Playback resumed on a tap after one controlled interruption and stopped at two requests after two interruptions. The sofa and receipt had separate cache lifetimes.
- **Real device** — Unverified. Check mute controls and return from interruptions in browser and installed play.

### 2026-12-19 · Level gaze during toy play ([#31](https://github.com/eatduckart/ninchendogs/pull/31), `8db4fc5`)

A nearby toy uses the measured pose height above its surface. The approved face direction and flight lift stay in place.

- **Automated** — 1,530 tests, build, 18 browser checks and CI passed.
- **Emulated** — [Preview build e5163a6](https://github.com/eatduckart/ninchendogs/pull/31). Two seeded 390 × 844 runs each sampled 25 frames of a resting look. The height and target were about 0.180 m. Both dogs remained in view.
- **Real device** — Unverified. Check the face at rest, during a toss and on pickup in the six phone runs.

### 2026-12-19 · A stroke can begin beside a dog ([#30](https://github.com/eatduckart/ninchendogs/pull/30), `14d30dd`)

After moving beyond tap distance, a finger can slide across the floor onto a coat.

- **Automated** — 1,531 tests, build, 18 browser checks and CI passed.
- **Emulated** — [Preview build 1bc4820](https://github.com/eatduckart/ninchendogs/pull/30). Exports at 340 and 390 × 844 counted each of four strokes once. A tap and a cancelled edge gesture added none.
- **Real device** — Unverified. Check strokes near the OS back gesture on each phone.

### 2026-12-19 · December checks reconciled ([#29](https://github.com/eatduckart/ninchendogs/pull/29), `f34ba9f`)

The six phone runs and open choices are now listed. Keep Google sign-in on hold.
December 22 is for owner checks and December 23–24 for stabilization.

- **Automated** — 1,522 tests, 237 repeated pack checks, build, 18 browser checks and CI passed.
- **Emulated** — [Preview build 7f5a969](https://github.com/eatduckart/ninchendogs/pull/29). Both dogs, Care, Wardrobe, guest export and a resize from 390 × 844 to 884 × 1104 checked.
- **Real device** — Unverified. Use a disposable guest profile for import and record the build and model hashes.

### 2026-12-19: Dec 25 work list, open gates, D25 scope and device checklist reconciled (branch claude/dec25-reconcile)

- **What changed:** reconciled `STATE.md`, `docs/DECISIONS.md` and `docs/DEVICE-CHECKLIST.md`
  against merged work on `main` through `75c2905`, including PR #28
  (`claude/g2-decided`, the owner-approved Dec 19 G2 follow-up: tuned Follow and `widen` toss
  view, merged with green CI and a documented 390 × 844 preview walk).
  - Replaced the stale Next actions list with the reconciled merged history, the explicit D25
    scope (what is in for Dec 25 and what is explicitly January), the open gates (G3 Wardrobe
    placement; remaining G4 care interactions, wants, boost and pantry; G6 sign-in offer timing;
    G1's two held proposals staying held), the Dec 19–25 delivery plan (fixes merged by Dec 21,
    owner phone run Dec 22, stabilization and release candidate Dec 23–24), and a separate
    low-cost owner timing item for close-up framing and daypart room lighting (music already
    follows local time per D31 while room light stays fixed warm daylight).
  - Updated `## Approvals on record` in `STATE.md` and the gate status table in
    `docs/DECISIONS.md` so both match the decision log (including G1's two held switches, G2
    follow-up, G3 Wardrobe placement, G4 play vs. open care choices, G6 sign-in offer timing,
    and G8 rounds 1–2).
  - The phone checklist now includes a per-run header and six-run results table
    recording build id, channel and both model hashes for Fold6 cover, Fold6 unfolded and
    iPhone (each in browser tab and installed mode); checks for slide-on strokes, fold during
    widening and flight, the three independent sound switches (Sound effects, Dog sounds,
    Music), soft blink and level gaze, enlarged text with the sign-in offer, offline restart and
    reopen with an update waiting, save export/import, and both dogs staying visible above Care,
    Food and captions; and the Sign-in and sync section marked blocked until the owner clears
    the hosted sign-in hold (guest play, offline care and accessibility can proceed during the
    hold; once cleared, Google return and cross-device sync use a separate test account, and
    removal checks stay on disposable local emulator accounts only).
- **Independent review.** The builder supplies both model hashes for the recorded build.
  Import checks use a disposable guest profile. The first-load retry check starts online,
  then interrupts loading. The one-row drawer and full spoken-feedback checks are explicit.
- **Checks:**
  - **Automated:** `npm run check` green (typecheck, lint, Vitest 128 passed / 1 skipped of 129 files, 1,522 tests; pack checks 9 files, 237 tests).
  - **Emulated.** The PR body records the preview walk separately from phone results.
  - **Real device:** not verified (no physical phone runs recorded yet).
- **Not checked:** no real phone, hosted sign-in or gate captures in this PR.
- **Next:** publish fresh pre-screened gate artifacts for G3 Wardrobe placement and the
  remaining G4 care choices, and fold merged Dec 19–21 hardening PRs into `STATE.md`.

### 2026-12-19: G2 follow-up decided: the tuned Follow goes live, and the view eases out for a toss (branch claude/g2-decided)

- **What changed:** the owner approved both cards on "The follow view, tuned" with no notes.
  `home.tossView` is decided `widen` in `src/config/gates.ts`; `stay` stays a dev-mode choice, as the
  page promised. Logged in `docs/DECISIONS.md` (2026-12-19). The tuned Follow and the toss view reach
  the live site with this branch's merge.
- **Checks:** see the PR for this branch (automated: `npm run check`, build, e2e; emulated: the preview
  walked at phone size).
- **Not checked:** real-device play (Fold6 and iPhone); a real fold mid-toss; reduced motion and 120 Hz
  drawing on a phone.
- **Open, separate work:** where the dogs stand at the bowls (one dog can stand between the camera and
  the other's bowl); a dog looking down from the high whole-floor view shows the top of its head (G8);
  the view reverses back out when the toy picker opens while it is still coming in.
- **Next:** merge after CI and the preview walk; then the bowl placement fix.

### 2026-12-18: G2 follow-up settled for review: the camera always comes to rest calmly for a toss (branch claude/g2-decided)

- **What changed** (after an independent review, recorded before/after clips and two frame audits):
  - A toss goes only once the camera stands still in the view it is judged in. `widen`: the whole
    floor, as before. `stay`: it now waits a moment for the follow to come to rest where it is (median
    0.02 s, longest 0.35 s), instead of stopping the camera dead in one frame (that stop was up to about
    180 m/s/s). A wider view slow to come gives way after 5 s to resting where it is; 2 s more and the
    toss goes as things are. The queue is its own pure module, `src/shell/tossQueue.ts`, used by the
    shell and the tests.
  - A hold that finds the camera moving (only on that last path now) brakes it within its bound; the
    toss's view reports where it will rest (`CameraDirector.restingAt`, `tossCameraOf`), so every view
    on the way was judged. A `still` ask (`CameraFrame.still`) does the same without a toss in the air.
  - A fold or rotation while a toss is waited for, waits or flies cuts to the whole floor of the new
    shape (it cut to the near follow framing and froze there, with the front floor corners off screen).
    The home scene keeps the toss flags for a refit.
  - The game view's toss flags are a pure helper, `src/engine/tossFrame.ts`.
  - Nits: graze tolerance 1.25 px (1.12 px measured; 2 px before), `faceLevel.ts` note on camera heights
    brought up to date (8 to 17 degrees above a dog's head at the near framing, 31 to 42 at the far one).
- **Contract changes** (their own commit, every implementer in it): `src/engine/types.ts`
  `GameView.askTossView(ask: TossViewAsk)` with `TossViewAsk = 'follow' | 'widen' | 'still'` replaces
  `widenForToss(wide)`; `tossViewReady()` now means "still as last asked". `src/sim/types.ts`
  `TossCamera.goal` is documented as where the camera comes to rest (no change of shape). Implementers:
  `gameView.ts`, `homeScene.ts`, `shell/game.ts`, the `game.test` and `gameView.test` stand-ins.
- **Measured, toss acceptance** (throwaway probe through the shell's own queue and the game view's
  flags, 100 seeds x 180 s per screen, the Toy picker open 1 s before each pick; accepted / no clear
  spot / a dog partly off screen):

  | Toss every | Screen | widen | stay |
  |---|---|---|---|
  | 6 s | 390x844 | 88.6% / 9.4% / 0 s | 75.3% / 23.6% / 306 s (248 s while held) |
  | 6 s | 884x1104 | 88.4% / 10.3% / 0 s | 81.6% / 17.7% / 48 s |
  | 20 s | 390x844 | 93.0% / 3.9% / 0.5 s | 85.2% / 14.6% / 55 s |
  | 20 s | 884x1104 | 92.7% / 6.3% / 0 s | 85.5% / 14.0% / 8 s |

  Pause before a toss, every 20 s: `widen` median 2.05 s, longest 2.58 s (phone), 1.23 / 1.43 s
  (Fold); `stay` median 0.02 s. Mean standing height on the phone, every 20 s: `widen` 78 / 54 px,
  `stay` 115 / 78 px; every 6 s `widen` 43 / 32 px (about the live Wide view's size). The view drawn
  moved from the one judged in 0 frames of any hold, either option; the largest change of speed of any
  part as a hold began: 2.9 m/s/s. The follow's own hurried moves still peak at 7.5 to 8.5 m/s/s per
  part in this measure (arrival and the zoom's metres; not toss-related, unchanged).
- **Measured, clips** (seed 7, one take each, headless installed Chrome; before = origin/main d4db8cf
  with Follow switched on in dev mode, after = ed6d50b; heights median CSS px, taller / shorter dog):

  | Run | Today, Follow | Tuned Follow | Wide (live) |
  |---|---|---|---|
  | c1 phone busy | 113 / 83; Remy past the right edge 1.8 s | 65 / 48; none past an edge | 45 / 33 |
  | c2 phone tosses | 102 / 74 | 42 / 31 | 44 / 33 |
  | c3 phone rest | 93 / 71; Loki past the right edge 0.35 s | 104 / 75 | 45 / 33 |
  | c4 Fold busy | 171 / 115 | 155 / 105 | 108 / 80 |
  | c5 phone corner | 138 / 91; Remy past the left edge 0.3 s | 82 / 63 | 45 / 33 |

  Tuned Follow: no dog's box past an edge in any run (closest 11 px); camera peak 2.2 m/s (0.1 s
  resampled) against 5.4 m/s today; 8 of 8 tosses through the air and none declined (today 4 of 8:
  the first ball rolled in along the floor every run). The after takes match the earlier dbed36b takes
  within a few px (the widen path is unchanged).
- **Owner clips:** five side-by-side clips (Today, Follow / Tuned Follow), muted, in the scratch `owner/`
  folder with `MANIFEST.json` (hashes, seconds, numbers): the Fold toss widening and returning
  (0-16 s), a phone toss widening and returning (0-15.8 s), after play on screen and calm while today's
  lets Remy trot past the edge (c1 25-35 s), the Fold after play, lower and larger (29-37 s), and toss after
  toss staying wide (c2 9-22 s). Every after-side frame read at 5 fps against LOKI section 8, with
  full-size crops of Loki's face in the wide view; all pass. Held back: Loki's meal (c1 and c4: Remy
  stands side-on in front of him at the bowl, his head hidden for the whole meal), the rest run c3
  (Loki walks away from the camera for about 5 s, then lies with his head low and heavy lids; later he
  faces into his bed, back to the viewer, about 3.5 s), and c1 35-37 s (Loki's face behind Remy).
- **Tests:** new `src/shell/tossQueue.test.ts`, `src/engine/tossFrame.test.ts`; new cases in
  `camera.test` (braking within the calm bound and resting where it said, calm and hurried; a hold at
  rest stays even asked to widen; folds mid-toss; the rise keeping pace and its calm top speed; the
  box reaching the navigation radius; the safe rectangle inside the screen), `homeScene.test` (folds
  mid-toss through `fit`, braking), `gameView.test` (the ask and the hold passed to the camera),
  `game.test` (the wider view itself, resting after a slow widen, the longest wait, `stay` waiting for
  rest), `tossPath.test` (`usableCamera` with a NaN rise; the resting rise in the toss's views).
  `tossView.test` and the framing test's tosses now go through the shell's queue and the toss flags
  (the framing test also checks the box the camera keeps, not the navigation circle). Mutation runs:
  23 mutants, 22 fail the tests, 1 equivalent (a fold during a widen reaches the whole floor by either
  branch).
- **Checks:** automated: `npm run check` (Vitest 129 files, 1530 tests; pack checks 9 files, 237
  tests), `npm run build`, e2e 18 of 18 in installed Chrome. Emulated: the five after runs recorded
  again on ed6d50b, telemetry scans, every after-side frame of the owner clips read at 5 fps, before
  sides skimmed at 2.5 fps. Real device: none.
- **Not verified:** a real fold mid-toss on the Fold6 (only the director and the home scene in tests);
  `stay` and the slow-widen path in a browser (probe and tests only); reduced motion and 120 Hz in a
  real browser; a /watch motion audit of the new takes (frames read from contact sheets and crops).
- **Left open, for the owner or other owners:** the toss view's price (dogs at about the Wide size during
  busy toss play, about 2 s of pause on a phone, the view turning back out if the picker opens while it
  comes in) is the owner's choice between `widen` and `stay`; a decline line for the rare decline
  with open floor (about 0.5% of tosses); where Remy stands while Loki eats (sim); Loki's face from the
  high whole-floor camera when he looks at the floor and his lids lying with his head low (face and
  lids, G8); tosses sent with no camera still use a fallback framing without the dogs' radius (only
  before the view is ready).
- **Next:** waits on the owner's G2 follow-up review (the clips above, `widen` against `stay`).

### 2026-12-18: the follow view widens for a toss (branch claude/g2-decided, gate switch `home.tossView`)

- **What:** a new provisional G2 switch, `home.tossView` (`src/config/gates.ts`), for the follow-up review.
  `widen` (recommended, provisional): while the toy picker is open the camera eases out to the whole-floor
  framing (the one reduced motion holds) at its calm, capped pace; a toss waits until the camera stands
  still there (a short pause at most, `TOSS_VIEW_WAIT_MS` 5 s as a safety), is judged in that very view,
  the camera holds it while the toy flies, and once the toy is down the follow carries on as usual (it
  comes nearer after the dogs settle). `stay`: today's behaviour, exactly (the same probe numbers as the
  merge step). Flippable in dev mode's Gates tab; read as each home loads.
- **Camera** (`src/scenes/home/camera.ts`): `CameraFrame.widen`, `CameraDirector.widened`; while widening
  it settles briskly (`widenSettle` 0.1 s, braking planned on 0.7 of its accel bound so it comes to rest
  without a jolt), the rise keeps pace with the zoom, and the slide heads for the whole floor's only as
  far as keeps every dog (and where it is heading) in view. Speed, accel and scale-rate bounds unchanged.
  `tossCameraOf` shares the toss read-out between the scene and the tests.
- **Contract changes:** `src/engine/types.ts` `GameView.widenForToss(wide)` and `GameView.tossViewReady()`;
  `src/ui/types.ts` `GameActions.choosingToy(choosing)` (the Care drawer reports the toy picker open and
  put away, after asking for the toss). Implementers and mocks updated in this step: `gameView.ts`,
  `homeScene.ts`, `shell/game.ts`, `ui/hud/Care.tsx`, `ui/test-harness.tsx`, `shell/game.test.ts`.
  `src/sim/types.ts` is unchanged.
- **Measured** (throwaway probe, the merge step's method: 100 seeds x 180 s per screen, the Toy picker
  open 1 s before each pick; `stay` / `widen`). A toss every 6 s, 390x844: accepted 76.8% / 88.6%, no
  clear spot 22.5% / 9.4%, a dog partly off screen 265 s / 0 s; 884x1104: 80.8% / 88.4%, 55.5 s / 0 s.
  A toss every 20 s, 390x844: 85.6% / 93.0% (94.8% if the picker is open 2 s), no clear spot 14.1% /
  3.9%, off screen 53.3 s / 0.5 s; 884x1104: 84.9% / 92.7%. Pause for the view (every 20 s, phone):
  median 2.05 s, longest 2.58 s; at a toss every 6 s, median 0. The price: the dogs show smaller while
  the view is wide (mean standing height on the phone, every 20 s: 114.2 and 78.0 px / 78.2 and 54.4 px).
- **Tests:** new `src/scenes/home/tossView.test.ts` (acceptance, view held, dogs on screen, the pause,
  both options on fixed seeds at 390x844); new cases in `camera.test` (bounds and a still arrival on two
  screens from three starts, a dog walking out to the side, the follow resuming), `homeScene.test`,
  `game.test` and `Care.test`. Each fails with its part of the change reverted (targeted mutation runs).
- **Not verified:** how the widening and the pause look and feel (no browser or phone walk-through, no
  motion audit), reduced motion in a real browser, 120 Hz drawing, desktop aspect. Real device: none.
- **Next:** the G2 follow-up review artifact shows `widen` and `stay` side by side, with the pause and
  the smaller dogs during play as the trade-offs.

### 2026-12-18: main's toy play and faces joined with the decided Follow camera (branch claude/g2-decided)

- **What:** main (d4db8cf: toss round 4, G4 play decided; G8 round 2, faces kept up) merged into the G2
  branch. The camera is the decided Follow only (no Wide or Close, no `CameraMode`, `home.camera` decided
  `follow`), with this branch's tuned director; everything else is main's.
- **The toss hold under Follow:** a toss is judged in the view the player has at the press (`TossCamera`),
  and the director now holds exactly still while a toss waits its turn or a toy is in the air
  (`CameraFrame.hold`, as main had it), so the view judged is the view drawn throughout; the dogs' paces
  keep up while it holds, and it sets off again from rest. `TossCamera` gains `lift` (and `goal.lift`;
  absent reads as 0), `tossPath` builds the view from the near and far framings with the same slide
  limit as the director, and `homeScene.tossCamera` reports a `goal` only while the camera is still
  easing (the hold stops it from the next frame). Contract change: `src/sim/types.ts` `TossCamera`,
  every implementer and caller in this step.
- **Tests:** main's tests use the near and far framings; scenes they set up for the old Wide now say so;
  floor rolls (arc 0) are held to tossPath's own rule; a few counts lowered with dated notes, because the
  tuned framing shows less open floor; two trace fingerprints recorded again with a dated note; the
  framing test given 120 s under a full run.
- **Measured** (throwaway probe, 100 seeds x 180 s, a toss every 6 s of a toy not held, through the Toy
  button's target and camera): tosses accepted 76.8% on 390x844 and 80.8% on 884x1104 (main's untuned
  Follow in the same probe 79.7% and 82.5%, main's Wide 86.7% and 87.0%; round 4's own figures were
  Follow 80.5%, Wide 94.3%). A dog's body partly past a screen edge: 265 s of 36,000 dog-seconds on the
  phone (215 s of it while the camera holds for a toss), 56 s on the Fold; past it by its middle, 15
  times on the phone (longest 2.1 s), never on the Fold.
- **Checks:** see the merge report (automated: check, build, e2e in installed Chrome). Real device: none.
- **Open:** in Follow a dog can still walk partly off screen while the camera holds for a toss, and about
  1 toss in 4 to 5 finds no clear spot; a wider view while a toy flies (judged in that view) would answer
  both and is an owner choice for the G2 follow-up.

### 2026-12-18: toss round 4 settled; G4 play decided (branch claude/toss-path)

- **What this round is:** main merged in (faces kept up, G8 round 2), then tosses and fetch, spacing
  between dogs, seated poses and a blink hold, each reviewed independently and recorded against main
  with the same seeds; this step fixes what the review and the recorded audits found.
- **Fixes (sim):** a hold is counted against whatever goal a dog has, and the body itself stands a dog
  still (its idle) when it really gets nowhere for 0.8 s (to and fro, rocking, creeping), while a dog
  really getting somewhere always shows its gait (no idle sliding along); giving way never makes a dog
  let its meal or drink be; giving way counts as arriving only within 0.6 m of the goal; a wait for room
  to put the head down never carries over to the next one-shot, a pickup waits up to 2.5 s for room and
  a dog standing about makes room for it; a queued pickup or set-down nobody wants any more is dropped;
  a dog turns a little before setting a toy down where another lies ahead; a toy already under or
  pinning a dog stops holding it after 1.5 s; a seated dog with nothing else to look at looks at the
  player; a dog standing about (idle, sniff, play) or watching turns no further than side-on to the
  viewer; soft toys come in or go back in a low lob rather than sliding along the floor; the taken-toy
  wait starts when the toy lands; a later toss goes to the busy dog not already waiting for one.
- **Fixes (engine, input):** a toy lying out is looked at like a spot on the floor, never above the eyes
  (no bowed head toward the camera); a seated dog with no target looks at the camera; the blink hold
  measures the head turning on its body, and a dip only below 8 degrees under level; the eyes never stay
  open longer than 8 s whatever the rate; a stroke that starts beside a dog and slides onto it pets it.
- **Numbers (200 seeds x 180 s each framing, before 5c5a014 / after):** tosses accepted follow 79.5% /
  80.5%, wide 91.1% / 94.3%; picked up follow 77.4% / 79.1%, wide 81.6% / 81.8%; a gait on the spot
  longest 11.2 s / 0.85 s (runs over 1 s 37 / 0); soft toys sliding in along the floor 2646 / 840
  (follow), 492 / 71 (wide). Meal-and-toss probe (30 seeds): treading longest 15.0 s / 0.5 s; meals let
  be as a dog gave way 17 / 9 (6 of the 9 are a dog sent after a toss, 3 are not). Seated spells turned away: 0 / 0. Heads as drawn in the recordings: one
  overlap of 5 mm for 0.13 s (it was 3.1 cm).
- **Tests:** new `src/sim/tread.test.ts` (gait on the spot with meals and tosses, meals kept while
  giving way, the give-way distance bound, the room-wait reset, the set-down turn, pruned pickups);
  new cases in `seated.test`, `restingToys.test`, `tossPath.test`, `tossFromWhereItLies.test`
  (pickup room judged by an independent check), `vitals.test`, `blinkHold.test` (fixed thresholds),
  `gazeTarget.test`, `gestureMachine.test` and `face.test` (main's cases unchanged in intent).
  Each new check fails with its fix reverted (targeted mutation runs). Five trace fingerprints recorded
  again with a dated note. The step-time benchmark now takes the best of three 1000-step stretches (the
  0.2 ms bound unchanged); the calm-fetch chase share threshold went from 95% to 92% (94% over 16 seeds,
  98.6% at 5c5a014: the soft-toy lobs).
- **Checks:** automated: `npm run check`, `npm run build` and the e2e smoke in installed Chrome
  (Vitest 126 files and 1463 tests, pack checks 9 files and 237 tests, e2e 18 of 18). Emulated: all seven runs recorded again on the final build with the round's
  seeds; zoomed grids, telemetry scans and every /watch frame read (local engine). Real device: none.
- **Not verified, and left open:** the follow framing still declines about 1 toss in 5 (a wider camera
  for tosses needs a contract change); toys still hop from where they lie and the ball still rolls back to
  the hand; the poodle's tail is not in his footprint, so the white Maltese can pass right behind it; a
  dog can still stand up to 4.4 s at the basket with its back to the room while it waits for a toy and
  sniffs (both builds); a held turn blocked by the other dog can stand longer; the backward give-way step
  and room-wait step are not motion-checked; flights from the hand stay slow (1.3 s); the follow camera
  can hide the white Maltese behind the poodle at his bed.
- **Gate:** the owner approved both cards of the G4 play review on 2026-12-18 (the new toy play; faces to
  the room), with no notes; logged in `docs/DECISIONS.md`.

### 2026-12-18: faces kept up where the eyes can be seen (branch claude/level-gaze)

- **Why:** frame audits found faces drawn 7 to 16 degrees below level while a dog looked at the
  floor, sat or rose from a sit; from the high home camera the brow then covered the eyes (a head
  carried low, eyes hooded). A begging dog faced the player's place a hand's width away, so its
  head sat twisted at the edge of its turn, and rising after a toss dropped the head about 20
  degrees in 0.4 s.
- **Engine** (`src/engine/faceLevel.ts`, `look.ts`, `dogActor.ts`): in head-up clips the face is
  lifted toward the line to the camera (no more than 20 degrees below it while turned toward it,
  never below -3 degrees facing any way), as far as the reach allows: 12 degrees, or up to 24
  while it looks at the player (aiming 6 degrees below the camera). The lift rides on the clip:
  quicker motion (a gait's nod, idle sway) still shows, within 3 degrees below and 1 above; it
  raises a face no faster than 90 degrees a second (no toss of the head after the bowl), and the
  floor and the face's level come down no faster than 20 degrees a second. A lying dog looking
  at something lifts its head to level. Clips that lower the head on purpose keep their motion.
  Every dog alike.
- **Where a dog looks** (`gameView.ts` `lookTargetFor`): it follows a toy in the air; on its way
  (moving, turning to set off, rising) it looks ahead at eye height, and never back at the player
  over its shoulder.
- **Sim:** begging, the hopeful sit by the bowl and sitting with the player after coming over
  face out toward the viewer (`plan.ts` `viewerPoint`), so a dog already sitting there keeps a
  heading that needs no twist. Four trace fingerprints recorded again, with a dated note.
- **Gate:** G8 round 2, decided 2026-12-18: the owner chose to keep the faces up (logged in
  `docs/DECISIONS.md`); the comparison switch is removed.
- **Tests:** `src/dogs/face.test.ts` (both shipped packs in a NullEngine, wide and follow: begging
  sat and standing, called over, at rest, floor toys, lying, rising after a toss, a toy in the
  air, head-down clips against the gaze as it was, the rise after eating, clip motion kept),
  `src/sim/facing.test.ts`, `src/engine/faceLevel.test.ts`, `src/engine/lookTarget.test.ts`; each
  part has a deliberate change it catches.
- **Checks:** automated: `npm run check`, the build and the e2e smoke in installed Chrome (results
  in the commit's report). Emulated: five headless Chrome runs at 786x1704 (wide and follow;
  calm, toss, petting) before and after, read with local `/watch` and face crops, with a scratch
  telemetry build: no look back on the way, no face below level facing the camera for more than
  about 0.5 s. Five before-and-after owner clips. Not checked: reduced motion, the close framing,
  the sofa perch, the dev pack, any real device.
- **Open for the owner:** in the wide framing the 12 degree reach leaves floor looks 27 to 28
  degrees below the camera line, eyes visible but under the brow; widening it is a G8 choice. The
  sleepy seated pose and the petting lid flicker are unchanged (mood and eyelids, not the gaze).

### 2026-12-17: G8 decided; one whole eyelid pose per frame (branch claude/g8-blink)

- **G8 round 1:** the owner chose "Use the softer blink" (saved 2026-12-17 10:56 pm), logged in
  `docs/DECISIONS.md`. Loki's new lids are Codex's PR 24 (`codex/soft-lids`), which waits on this.
- **Shared blink fix** (Codex's request in `artifacts/g8a/SCREENING.md`): `writeVitals` took the
  largest value of each lid shape across the clip, the expression and the ambient blink, so a
  half lid and a closed lid could show together (lid steps adding up to 2, or 3 with an idle
  clip's own blink) and push the lid forward in side close-ups. New `src/engine/eyelids.ts`: each
  source makes one whole pose (the lid steps plus the shapes the authored blink moves with them,
  such as an eye retreat) and the most closed one shows as it is; on a tie the clip's own pose
  stands, then the expression's. The authored blink keeps its timing and brings its own eye
  retreat. An expression lowers the lids only and leaves the other eye shapes as the clip has
  them, so a resting sleepy or petted eye looks just as before. No contract or pack field changed.
- **Review round:** a first draft also moved the eye retreat with sleepy and petted lids; the
  visual check showed that changed his resting close-up (the eye sat further back and looked
  duller), so it was taken out (an owner gate if it is ever wanted). New tests: the clip's own
  blink shows in full, the authored blink replays frame by frame at its own pace, a blink never
  opens sleepy or petted lids first, the tie order, the held eye shapes, and standing scenes (the
  test dog's rest clip keeps its eyes shut). Each catches the matching deliberate code change.
- **Checks:** automated: `npm run check` (1,190 tests, 124 pack tests), the build, the e2e smoke
  in installed Chrome (18 of 18); the eyelid and pack tests also pass on PR 24's model. Emulated:
  game renders at 70 and 86 degrees either side with PR 24 merged locally (both dogs petted,
  sleepy and with overlapping blinks; Loki sleepy with a chin stroke), audited frame by frame with
  local `/watch`: the lid no longer pushes forward and his resting eye matches the earlier build;
  Remy's renders match the first draft's and the two G8 portraits the approved ones, frame for
  frame. Not checked: CI, the rules tests (no rules change), a phone preview, any real device.
- **Next:** merge this, then PR 24, then a look on a phone preview (`docs/DEVICE-CHECKLIST.md`).

### 2026-12-17: G2 decided, the home camera is Follow (branch claude/g2-decided)

- **Decision applied:** the owner chose Follow, keep this room, and an unseen hand
  (`docs/DECISIONS.md`, 2026-12-17). `home.camera` now offers only `follow` and is decided.
- **Wide and Close removed:** the `CameraMode` contract is gone (`src/engine/types.ts`:
  `CAMERA_MODES`, `cameraModeFrom`, `GameViewOptions.camera`, `GameView.setCamera`), with
  every implementer and caller (`gameView.ts`, `homeScene.ts`, `game.ts`, the dev Gates
  tab). The camera director always follows; the two framings it moves between stay as internal
  ends, renamed `fitNearFraming` and `fitFarFraming`. Reduced motion still holds one still
  framing of the whole floor. The Gates tab keeps its framing line (how tall each dog stands
  on screen), which captures read.
- **Follow tuned (the G2 follow-up, to be shown to the owner before it goes live):** the dogs sit
  larger and lower, no dog goes past a screen edge, and the camera moves at a bounded pace
  (`src/scenes/home/camera.ts`).
  - Framings: the near framing comes closer (the window's arch at the top, its crown just cut, a
    10 degree tilt); the far framing uses a wider lens and keeps a whole dog's body beyond the
    walkable edge. In between, the distance changes by an even ratio.
  - Lower: the camera rises (at most 0.5 m) until the lowest dog sits just above the Care button
    (`lowLine` 0.84). It comes down as a dog walks to the front and rises again only after the
    dogs settle.
  - Calm: one safe rectangle (sides 0.03/0.97, top 0.06, bottom 0.86); each dog's pace is
    averaged and looked ahead 0.8 s; the slide (metres), the rise and the zoom each have a top
    speed (1.2, 0.6 and 2.5 m/s), the dogs grow or shrink on screen by at most 45 percent a
    second widening and 15 coming nearer, and speed is gathered and shed gently (`easeToward`).
    The old `hurry` catch-up and the 0.08 sides are gone. A dog trotting toward the edge raises
    the bounds for widening, sliding and coming down, smoothly and only so far (1.1 per second,
    2, 1.2 and 3 m/s).
  - Each dog's framing box now reaches at least its navigation radius (the game passes
    `pack.radius`, `src/engine/gameView.ts`).
  - Measured (24 seeded 150 s sessions per screen; origin/main first, then final): on 390x844
    no dog past an edge (52.5 s before); mean standing height 93.6/66.8 px to 107.9/76.0 px;
    settled at hello 100 to 129 px and on the rug 107 to 128 px (0.5 m dog), feet at 0.78 to
    0.79 of the height (0.68 to 0.79 before); mean feet line 0.747 to 0.756; peak speed 6.1 to
    2.9 m/s; largest frame-to-frame speed change 0.56 to 0.22 m/s. Unfolded Fold: 154 to 195 px,
    peak 2.3 to 1.7 m/s. Toys tossed to a front corner every 4 s (three screens) and two dogs
    trotting apart at once to opposite corners (six screen shapes): no dog past an edge (the
    first tuning was up to 82 px past). The full before-and-after tables go in the PR body.
  - The price: the camera moves more often than on origin/main (0.57 of the time on a phone
    against 0.47; 6.5 moves a minute against 5.4; on the Fold 0.41 against 0.22) because the
    view is nearer. The smallest dog at the far framing is about a tenth smaller (39 against
    44 px). Reduced motion holds one framing that sits lower (the rug at 0.63 of the height,
    was 0.53) with the dogs a little smaller (40 against 44 px on a phone).
- **Captures and docs:** `scripts/gates/capture-home.mjs` captures only the decided framing
  (follow, with no gate override set) and the G3 shots; a new run keeps the earlier Wide and
  Close shots listed under `earlier` in `artifacts/g2/INDEX.json`, beside their files.
  `artifacts/g2/INDEX.json` records the decision; the device checklist's camera line and
  `docs/DESIGN.md`'s home line describe Follow; the G2 row in `docs/DECISIONS.md` marks
  its bracket as the first recommendation.
- **Tests:** the mode comparisons are gone. `framing.test.ts` runs the real dogs on four screens
  (phone, unfolded Fold, small phone, a tall cover screen) through quiet, sleepy, play and
  front-corner runs: no dog past an edge, feet above the Care button, under 3.6 m/s, and the
  velocity changing by under 0.25 m/s a frame in any direction; under reduced motion the camera
  never moves. `camera.test.ts` adds two dogs trotting apart to the front corners (every frame on
  screen, the slide staying near the middle) on six screens, the calm and hurried bounds as
  numbers, the rise and its wait, and a finite camera that never leaves its near and far
  framings at any frame time. The smoke test checks that every dog at home is on screen.
- **Checks:** automated: `npm run check` passes (typecheck, lint, `npm test` 965 of 965,
  `npm run check:packs` 106), `npm run build` passes, and the Playwright smoke passes on the
  built bundle in installed Chrome (`NINCHENDOGS_E2E_CHANNEL=chrome`, 18 of 18). Firestore
  rules tests not run (nothing they cover changed).
- **Not checked:** emulated or on a device: how the nearer view, the rise, the slower glides
  and the brisker catch-up after a trotting dog look and feel on a phone, and the slide showing
  up to 0.3 m more side wall than the far framing. The framing box is each dog's navigation
  circle, not its model: a nose, tail or carried toy past that circle is not checked.
- **Next:** show the owner the tuned Follow (the G2 follow-up) before it goes live, then the
  Dec 25 slices under Next actions.

### 2026-12-17: Google sign-in and sync (branch claude/google-sync)

- **Sign-in:** Google only, from Settings ("Sign-in and sync") and a one-time card after two care
  moments, with Later remembered. Popup in tabs and previews, redirect in the installed app on
  our own host; "still waiting" after about a minute with Try again and Cancel; messaging-app
  browsers get a "use Safari or Chrome" note with Copy the link. Firebase is a lazy chunk
  (`src/account/firebase.ts` is its only importer); a guest never loads it.
- **Sync:** `src/save/sync.ts` joins the online copy and the device save with the additive merge
  and writes a higher `rev` in one transaction, only when progress differs. A newer or unreadable
  online copy is never overwritten (sync holds; an unreadable one is kept aside on the device).
  Pulled progress refreshes outfits and the HUD. Only the real save syncs (main, or preview on
  preview hosts; never the sandbox).
- **Deletion and privacy:** "Delete the online copy" and "Delete account" (Google confirms first
  when it needs a recent sign-in); the device save always stays. About and privacy rewritten.
- **Guards:** `scripts/build/check-dist.mjs` fails the build if the entry chunk holds Firebase, is
  not precached or grows past budget (now 1,724,981 bytes).
- **Checks:** automated: `npm run check` (1,175 tests, 106 pack tests), the build, the rules tests
  in the emulator (87), the e2e smoke in installed Chrome (18 of 18); three independent reviews
  (14 findings, all fixed). Not checked: a real Google sign-in anywhere (on hold, above), any
  device, installed-iPhone sign-in.

### 2026-12-17: tapping a dog opens nothing (branch claude/no-dog-card)

- **Owner's request:** "remove the dog menus that open when a dog is tapped, it breaks
  immersion". Logged in `docs/DECISIONS.md` as a G3 change.
- **Card removed:** `DogCard.tsx`, its tests and styles, the card's strings and
  `GameActions.watchSceneTaps`. A tap on a
  dog still reaches the sim (`tap-dog`: the dog notices); every floor tap now reaches the dogs,
  and the input layer's empty-tap signal is gone.
- **Keyboard access:** focus-only "Pet <name>" and "Call <name>" buttons per dog (`DogKeys.tsx`),
  hidden until focused, 44 px. Nothing on screen reads a mood or want; each Pet button carries
  the card's warm lines ("<name> seems content. <name> is ready for a snack.") as a
  description only screen readers read (`dog-about-<id>`, from `DogChip.mood`/`want`), so
  players who cannot see the scene are not left out (review finding; trade-off in DECISIONS).
- **Outfits:** a Wardrobe section in Settings (`WardrobeSection.tsx`, replacing the Outfits
  section); where outfits live is an open G3 item with no switch (one option so far; a new
  test holds every open switch to at least two options). D20's seasonal default unchanged. The "Tap a dog" first-run hint is removed.
- **Checks:** automated: `npm run check` (938 tests, 106 pack tests), `npm run build`, and
  `npm run e2e` (18 passed, run in installed Chrome via `NINCHENDOGS_E2E_CHANNEL=chrome`; the
  keyboard test now also reads the Pet description and hears the petted line in the live region).
  Not checked: emulated preview walk-through, the G3 capture script (updated, not run), or a
  real device (`docs/DEVICE-CHECKLIST.md`, Touch).
- **Next:** the owner confirms "Where outfits live" (or names another place) at the next G3
  review artifact; then log it in `docs/DECISIONS.md`.

### 2026-12-17: care fixes and honest dev switches (branch claude/care-fixes)

- **G4 switch works:** `care.boost` is read when a session starts and passed to the sim as
  `SimContext.careBoost`; "Nothing extra" keeps `attentive` at 0 while care still eases wants.
- **Still hand keeps petting:** a finger resting on a dog sends a gentle zero-speed pet move
  about once a second; release, cancel, blur, hide, rotate, fold, a lost pointer capture or a
  release over the HUD end the stroke.
- **Held toys:** the Toy picker shows a toy a dog is holding as "With <name>", unavailable,
  in words and a dashed outline (the sim already ignored the toss; now tested).
- **Escape:** with Settings open over a dog's card, Escape closes Settings and leaves the card.
- **Sound:** "Sound effects" quiets effects only; music keeps its own switch; a new "Dog
  sounds" switch (LOKI 5.10). Older saved settings with sound off stay silent.
- **Docs:** state, gate table and owner list refreshed; the checklist and `artifacts/g2` now
  name `wide` as the provisional camera, matching `src/config/gates.ts`.
- **Checks:** automated: `npm run check` (950 tests, 106 pack tests) and the build pass.
  Not checked: emulated or on a device (pointer capture order on iOS and Android especially).

### 2026-12-17: both dogs live on their new packs

- **Packs merged:** PR 17 brought in Loki's approved pack (Remy's came in with PR 14), and PR 18
  (`claude/pack-integration`) put both packs in the game with the shared pieces from the
  2026-12-16 entries below: body-shaped footprints that keep the dogs a gentle distance apart,
  the meal pose at the bowls (glide in, eat, back straight out), toys changing hands at the
  clip's contact cue, and the softened seated tail. Both phone models are inside the 3 MB
  budget (`PHONE_BUDGET`: Remy 2.83 MB, Loki 2.17 MB).
- **Grip reports:** PR 19 brought in the refreshed `assets-source/meshy/{remy,loki}/grip.json`,
  re-run at each pack's contact cue, so the earlier note that they were stale is settled.
- **G5 decided:** PR 20 logged the owner's in-game choices (both dogs "Ready for the live
  site", and "They share the room well"; `docs/DECISIONS.md`, 2026-12-17). The merge to `main`
  deployed both packs to ninchendogs.com.
- **Checks:** automated: CI `verify` green on each PR (typecheck, lint, Vitest, rules tests,
  build, Playwright smoke). Emulated: the live site checked in a desktop browser at phone size.
  Real device: not yet.
- **Not checked:** anything on the Fold6 or the iPhone, including Remy rising from his curl and
  the rest of `docs/DEVICE-CHECKLIST.md`; the wider paths the dogs now take round each other,
  seen at length on a phone.
- **Next:** the Dec 25 slices under Next actions, starting with the care fixes.

### 2026-12-16: dogs keep their long bodies apart (branch claude/pack-integration)

- Dogs used to keep apart only as circles round their centres, so in a frame-by-frame audit one dog carrying a toy pushed its muzzle and the toy into another's rump and sweater for about a second. Each dog now also has an oriented footprint (`src/sim/footprint.ts`): a capsule along its heading from its rump (one navigation radius behind the centre) to its nose (grip reach + 3 cm, or + 5 cm while carrying a toy), half a radius wide each side, all from existing pack data (no pack edits, no contract change). Steering eases round another dog's body (never pushed back the way it came), and every move or turn (walking, hops and the meal glide, backing out of a bowl, the reach before a pickup's contact, turning on the spot) keeps 3 cm of floor between footprints, or, already closer, never closes in: moving apart or sliding along is always allowed, so a dog held up waits, slides or goes round. The way round another body no longer depends on the heading (it swapped with every small turn, so a dog could trot on the spot with its heading rocking for a whole routine), and the glide into a meal pose and the step back out of one are kept apart by the footprints alone (the circles, wider than the bodies, held a dog a few centimetres short of the bowl); elsewhere the circle checks are unchanged. Holds now always end: a dog short of its goal counts as held up while it stays within 5 cm of where the hold began (stepping to and fro included), a meal pose counts as reached only when exact, a turn on the spot held by another body for GIVE_UP_S ends the routine (the body reports it as `held`), a carry back to the player held for GIVE_UP_S sets the toy down where it is, and any other hold past GIVE_UP_S + 1 s that is not close enough to settle for ends the routine; the next routine is then chosen as usual (it may be the same one again).
- Evidence: automated (footprint unit tests; `keepApart.test.ts`: the audit case, which circle spacing alone reproduces and the footprints keep clear; a walker carrying a toy up behind a dog in its meal pose that then backs out toward it, which fails on the committed sim with the walker's muzzle inside the eater; a turn on the spot held until the other dog walks on; in the world, a fetch past a seated dog that gives up in about 7 s with no heading flicker, a meal pose beside a seated dog that is eaten, and a turn blocked for good by a dog lying still that ends its routine GIVE_UP_S after the hold began; 2- and 3-dog random play over five seeds with no overlap, moves and turns within their caps, no goal hold over 7.4 s, no held turn over GIVE_UP_S, and nobody standing still in a walk or trot for 6 s or more). In the same random play the committed sim overlapped by up to 10 cm on 2532 of 45000 three-dog steps; now none. Single-dog runs are byte-identical (the default-trace single-dog fingerprints, plus 12 single-dog random-play traces compared against the committed sim, and 16 more of 240 s each, routines included, compared before and after the hold changes); the four multi-dog fingerprints were recorded again (three of them twice). The reviewer's three hold cases were also run with the real roster in a throwaway probe: the fetch ends at 7.0 s (was a 45 s trot on the spot), the meal is eaten at 3.6 s (was a 47 s stand short of the bowl), and the held turn ends 4.1 s after it began (was 40 s). Over 30 seeds of 180 s three-dog play: no overlapping step (the committed sim: 14064, worst 10 cm), the longest stand in a walk or trot 5.1 s (committed: 16 s). Not verified: no /watch audit, no emulated or phone check; dogs now walk a little wider round each other, which needs a look in the game. Still open: steps of sustained heading wobble near another dog (3 or more large reversals in 6 steps) are about a third higher than in the committed sim (30.0k against 22.6k steps over those 30 seeds); most of it is an older wobble while trotting to the places by the player, which the committed sim shows nearly as much (14.8k against 13.7k).
- Next: /watch a fetch past a dog at the bowl and a crowded call to the player at phone size, then the in-game gate.

### 2026-12-16: meal pose at the bowls (branch claude/pack-integration)

- New optional pack field `meal` (`reachM`, `clipAimsHead`): a dog with it walks to the ordinary stand-off, glides straight in (eased) to its meal point inside the bowl's circle, turns square to the bowl centre and only then starts its eat loop; while the eat clip plays the sim sends no gaze target, so the look layer eases out (a player's tap glance still lifts the head). It applies to both bowls; the drink falls back to the eat clip. Leaving the pose (a call, the bowl emptying, the walk from the water pose to the food pose, or settling after a stroke) it backs straight out, keeping its heading, and turns only once clear, so its hind end never swings over the bowl. Loki sets 0.26 m and true. Packs without it are unchanged (default trace test).
- Evidence: automated (meal, navigation, world, places and default-trace tests in src/sim, including no-pop, hind-end-clear-of-the-bowl and stroke-mid-meal cases; contract meal-fit bounds; the engine test that his mouth lowers inside the bowl rim from the pose with the gaze eased out). Not verified: no /watch audit of the glide in, the eat and the back-out; no emulated or phone check; the slow back-out plays the walk clip at a low rate and needs a look for foot slide.
- Next: /watch a single-dog serve and a two-dog serve in the game at phone size, then the owner's motion and in-game gates.

### 2026-12-16: toys change hands at contact (branch claude/pack-integration)

- New optional pack fields `ActionBinding.contactSeconds` (once bindings) and `DogPack.gripReachM`. Remy hands toys over at 23/30 s with a 0.239 m grip reach, Loki at 12/30 s with 0.232 m. The toy changes hands at the contact cue and the clip plays on to its end; before contact the body eases a little (speed-capped) so the grip meets the toy, and a pickup with a cue starts within 0.1 rad of square (0.3 without). On screen a short handoff blend (toyHandoff.ts) eases the toy between its rest and the grip, a set-down toy keeps the heading it was carried at, and a held or easing toy is kept above where its dog stands (or the real surface under it), never the hop curve across a perch band. check-grip.mjs now takes each clip's cue from the pack.
- Evidence: automated (fetch, world, default-trace and navigation tests in src/sim; toyHandoff tests; the engine contact test that the grip meets the floor ahead of the dog at the cue; contract bounds on cues and grip reach). Not verified: check-grip.mjs was not re-run, so assets-source/meshy/{remy,loki}/grip.json are stale (one `cueSeconds`, `transferredInHold` false); no /watch audit; no emulated or phone check.
- Next: re-run check-grip for both packs, then /watch the pickups and drops, then the owner's motion and in-game gates.

### 2026-12-16: seated tail softening (branch claude/pack-integration)

- New optional pack field `seatedTailGain` (0 to 1, absent = 1): while the sit action plays, the mood layer's added tail height and wag ease (3 per second) to that share; the authored tail, ears, head, breathing and blinking are untouched. Loki sets 0.05. Packs without it are unchanged.
- Evidence: automated (pure mood-layer tests; per-pack engine tests for seated breathing and blinking and for the tail staying within 2 mm of the floor in all 13 seated moods: Loki's plume lowest -0.60 mm at 0.05, -12.99 mm at 1). Not emulated or on a device; his seated wag is now very small and needs the in-game phone gate, with petting while seated still to measure.
- Next: Dog lab sit in all 13 moods on both coats (normal and reduced motion), re-measure petting while seated, then the in-game phone gate.

### 2026-12-15: G5 round 2 rendered in-engine and with the owner

- Round 1 feedback logged in docs/DECISIONS.md (Remy: switch before Dec 25; Loki: repair and look again).
- Remy round 2 (assets-source/meshy/remy/combined-r2.glb): today's motions carried onto the Meshy rig with ears; new authored lie and paws-up from the owner's photos; paws planted; yawn retired (also unbound in the shipped pack). Meshy petted sit and fawn jump left out.
- Loki round 2 (assets-source/meshy/loki/combined-r2.glb): today's motions carried with grafted ear and jaw bones and today's skin weights (no rump crumple, no flank crease). His higher paws-up is held back: the tail plume hangs while upright; posing and reskinning both failed cleanly (notes in round2.json); it needs a reshape of the rump-plume coat with its own review.
- New scripts/assets/capture/: renders any dog GLB through the game engine and shading to MP4 and PNG; every review render now comes from it.
- Review page: gates/g5-rerig/page-r2, artifact "Meshy re-rig review, round 2". Two independent pre-screens passed every row shown.
- Evidence: automated (Blender measurements, frame differences, typecheck, lint, tests); emulated (in-engine captures viewed on a desktop). Not on a real device; not yet the owner's approval.

### 2026-12-15: second review round on the gate build (same branch)

Branch `claude/gate-decisions` (not merged). From the second independent review.

- **Held until the owner confirms (G1):** two switches, `dogs.newMoods` and
  `captions.newHabits`, both held by default: nothing is shy or mischievous (something new reads
  as curious, teasing play as playful) and the paws-up, lap rest, play-flee and touching-nap lines
  stay quiet. Dev mode flips them. Proposed shy is now at most twice a session, a pointed-to spot
  stays known all session, a floor tap that only closes a dog's card no longer reaches the dogs,
  and a call, a tap on the dog or a stroke ends a shy look at once.
- **Paw grumble:** at most once in five minutes, never for a dog lying down or napping; other
  strokes on the back paws are strokes along the back.
- **Camera (G2 still open):** `wide`, the gate's recommended fixed diorama, is provisional again;
  follow and close stay in dev mode to compare.
- **Home layout:** the bowls moved to the rug's left side by the sofa's front and the toy basket
  under the window, so the places dogs take beside the player no longer sit on the bowls' or the
  toys' places (`src/sim/places.test.ts`); dogs start toward the back of the rug. The G2 captures
  in `artifacts/` predate this and need retaking.
- **Hop:** a dog stopped part-way through a hop onto or off the sofa or a bed finishes it first.
- **UI:** a tap on the wall or window puts a dog's card away; the outfit choice unfolds in place of
  the card's lines and buttons; the Care choices wrap instead of squeezing under large text; the
  card's mark keeps its size so the name has room; marks in a Settings list show all or none.
- **Bundle:** packs import only the mark hash, so the receipts' notes no longer ship.

### 2026-12-15: review fixes on the gate build (same branch)

Branch `claude/gate-decisions` (not merged). From the independent review of the gate build.

- **Camera (G2 still open):** `follow` is now the provisional option: `close` is fixed and, on a
  portrait phone, cuts the sides of the room (a dog curled on the sofa sat half off the left
  edge). Follow holds still while the dogs potter about (it aims with room to spare and re-aims
  only when a dog nears the edge), never moves by itself under reduced motion (it holds one
  framing that fits the whole floor), and a resize cuts only for a new screen shape (rotation,
  fold). `src/scenes/home/framing.test.ts` runs the real dogs (naps on the sofa and in the
  sunbeam included) and fails if the option the family sees ever lets a dog off screen.
- **Portrayal:** a call or a tap is always met warmly, however long it has been (the two-minute
  shy answer is gone); shy shows only about something new (a new spot tapped on the floor, a toy
  not seen this session), only as a brief look, never at a dog's own favourite toy. A sitting or
  lying dog always faces the room (never within 90 degrees of the window wall); the sunbeam faces
  the room. The attention bark stops after three unanswered barks. The paw-grumble caption now
  describes the paw being tucked away. `docs/LOKI.md` 4.1 now separates the owner's words from
  the build's reading, which is marked proposed, with every shy trigger listed (also in
  `docs/DECISIONS.md`, G1).
- **Habits and home:** paws-up greet, lap rest and touching nap are each told once as they
  happen. Beds are obstacles and low perches: walking dogs go round the rims; a dog whose nap
  spot is a bed steps in from the room side. A dog curled on the sofa can be tapped and stroked
  (the sofa's box never wins over a dog).
- **HUD:** Food and Toy show their choices in place of the drawer's four buttons, one row with
  Back, so the begging dog stays in view; a tap on the floor puts a dog's card away
  (`GameActions.watchDogTaps` became `watchSceneTaps`, null for a floor tap). `DogMark.alt`
  dropped (marks are decorative). e2e taps a dog on the canvas and flips the camera live;
  `NINCHENDOGS_E2E_PORT` moves the preview port.
- **Checks (automated):** typecheck, lint, Vitest (pack checks included), build, Playwright smoke
  (12 of 12, installed Chrome, port 5351), Firestore rules tests (emulator on 5361).
  **Emulated:** G2 and G3 retaken in headless Chrome at 390x844 and 884x1104, with nap shots;
  each viewed and pre-screened before replacing the old set (three held back and described in
  the INDEX files: a back-turned moment at 884x1104 under close and under follow, and a mid-blink
  frame behind a dog card). Standing height in CSS px (mean of settled and care, larger and
  smaller dog): 390x844 wide 45 and 33, close 125 and 74, follow 125 and 74; 884x1104 wide 108
  and 78, close 163 and 103, follow 170 and 99. Close at 390x844 puts the dog napping on the
  sofa partly off the left edge (`close-390x844-nap.png`); follow keeps it in view.
- **Not checked:** anything on a real phone; follow in a long live session.

### 2026-12-15: gates G1, G3 and G6 (with G6b) built; G2 framings ready to compare

Branch `claude/gate-decisions` (not merged). Decisions logged in `docs/DECISIONS.md`.

- **G1 who they are:** moods `shy` and `mischievous` added to `MOOD_IDS` (`docs/LOKI.md` 3
  and 4.1 carry the owner-decision note); habits as pack data, shown only when a dog's
  personality numbers fit: Remy's attention bark, keep-away, paw grumble (one soft huff, no
  growl sound), paws-up greet and lap rest; Loki's begging when Care opens, play-flee and
  touching nap; barking at strangers and coming along stored for walks. Remy's macaron toy
  (procedural) and his sofa nap spot: the earlier game's sofa, optimised to 139 KB with a
  receipt, against the left wall, with a 0.35 m seat the dogs hop onto. Bowls, toy basket and
  the second bed moved to make room for closer framings.
- **G3 HUD:** nothing on screen but the wordmark, Settings, an occasional hint or caption and
  one Care button (Food, Water, Toy, Call). A tap on a dog opens its card (mark, name, how the
  dog seems, what the dog would like, Pet, Call, outfits); focus-only buttons reach it from a
  keyboard. Switches `hud.status` and `hud.care` decided; no tab bar.
- **G6 and G6b brand:** Loki's mark is the original krea-3 candidate as drawn (alpha 252 to
  254 raised to 255), Remy's is his approved mark; both lossless WebP with receipts, shown in
  the dog card and Settings, kept for offline play. The icon stays the letter; first run goes
  straight in.
- **G2 home framing (open):** `home.camera` now offers `wide` (today's view), `close`
  (provisional) and `follow`. In dev mode the Gates tab switches the camera live and reads how
  tall each dog stands on screen. Measured (standing height in CSS px, mean of the settled and
  care shots, larger and smaller dog): 390x844 wide 45 and 33, close 125 and 84, follow 113 and
  74; 884x1104 wide 109 and 78, close 152 and 107, follow 161 and 99. Captures and measurements:
  `artifacts/g2/` (`INDEX.json`), G3 captures in `artifacts/g3/`; re-take with
  `scripts/gates/capture-home.mjs`.
- **Found in the captures and fixed:** a dog could sit or lie across a bed's rim (the second bed
  now stands in the open floor): wander goals keep clear of beds and a dog about to rest across
  one steps just clear of it first (only a dog whose nap spot is a bed lies in it) (`BED_REACH`,
  `bedUnder` in `src/scenes/home/layout.ts`). The idle "watch" sent a dog to sit at the window
  with its back to the room, which `docs/LOKI.md` 8.4 lists as a red flag (waiting at a window);
  it now watches the room from where it is, and a dog settling down with nowhere in particular
  to face turns toward the room rather than the window wall. The dog card covered both dogs on a
  phone; it now opens near the top with the outfit choice folded. `src/sim/resting.test.ts`
  holds the sim fixes.
- **Shell:** marks in the HUD model, `care-open` sent each time Care or its food picker
  opens, taps on a dog routed to the UI, the camera option passed to the view; the sofa and
  marks cached for offline (`props-v1` runtime cache).
- **Checks (automated):** typecheck, lint, Vitest, pack checks, build, Playwright smoke in
  installed Chrome (phone, iPhone-sized, desktop), Firestore rules tests; results in the PR.
  **Emulated:** headless Chrome captures at 390x844 and 884x1104, each viewed.
- **Not checked:** anything on a real phone; how follow feels in motion; the sofa hop seen
  live in a long session; VoiceOver or TalkBack on the non-modal card.
- **Next:** publish G2 as a fresh artifact from the captures; the owner reads the new copy
  (habit captions, card lines) and the softened paw grumble; a real-device pass.

### 2026-12-15: repository bootstrapped; M0 foundation under way

- **Repository:** created and pushed with the LF policy (`.gitattributes`), Git LFS for
  `assets-source/**` binaries, and `references/` gitignored (only its README is tracked).
  `main` is protected: pull requests only, with the `verify` check required (D27). Work
  continues on `claude/m0-foundation`.
- **Foundation contracts in place:** `src/dogs/types.ts` (dog packs), `src/sim/types.ts`
  (world, intents, events, `WANT_CAP`), `src/save/types.ts` (additive saves, slots),
  `src/engine/types.ts` (both-or-neither loading), `src/ui/types.ts` (HUD model and actions),
  `src/scenes/home/layout.ts` (provisional floor plan), `src/game/ids.ts`, `src/config/*`
  (build, Firebase, gate switches, settings).
- **M0 build under way** (multi-agent, on the branch, not yet merged): CI and deploy
  workflows, Firebase config and rules, design tokens copied with a receipt, strings and the
  strings lint, the UI shell, dev mode, the save layer, audio with the approved Home Again
  tracks, the PWA pieces, both dogs' packs and phone-size models plus the dev-only third-dog
  test pack, engine pieces, the gate kit with draft gate pages, Meshy proof stage 1 renders,
  and these agent docs (`AGENTS.md`, `docs/LOKI.md`, `docs/DESIGN.md`, `docs/DECISIONS.md`,
  `docs/DEVICE-CHECKLIST.md`, `docs/RESEARCH.md`).
- **Checks:** none recorded yet for the integrated build; each module reports its own.
- **Not checked:** anything on a phone (no preview exists until the CI secret is set).

## Gates

G1 through G6 and G8 rounds 1 and 2 have decisions for Dec 25. The owner approved
all five choices on the three round B pages on 2026-12-19. **G1's two proposals stay
held** behind dev switches (`dogs.newMoods`, `captions.newHabits`) until the owner confirms.
Close-up framing and daypart room lighting are tracked separately as a quick owner timing item,
not a Dec 25 blocker (details below and in `docs/DECISIONS.md`).

2026-12-20: the backlog for the Dec 24 release (D36) opens G20 to G28 and pulls G14 and G15
forward; the timing item above is answered by G20 and G26. Each new switch is provisional at
today's behaviour and recommended at the new one until its gate is decided.

| Gate | Topic | State |
|---|---|---|
| G1 | Who they are | **Decided 2026-12-15**; built. Two proposals stay held (`dogs.newMoods` held, `captions.newHabits` held) until the owner confirms |
| G2 | Home | **Decided 2026-12-17** (Follow, keep the room, an unseen hand); `home.camera` decided `follow`, Wide and Close removed; earlier captures in `artifacts/g2/`. Follow-up **decided 2026-12-19**: tuned Follow goes live and `home.tossView` is decided `widen` (`stay` kept as a dev-mode choice; PR #28). 2026-12-20: the painted view and fixed daylight give way to G26 and the room's size to G15 if accepted; "keep this room" stands for the interior; Follow stays untouched |
| G3 | HUD and navigation | **Decided 2026-12-15** (`hud.status` none, `hud.care` drawer, bottom tabs only once other places exist). Changed 2026-12-17 (PR #22): a tap on a dog opens nothing; outfits moved to Settings Wardrobe. [Wardrobe stays in Settings](gates/dec25-20261219/g3-wardrobe/index.html), confirmed 2026-12-19. 2026-12-20: the tap and the Wardrobe's place give way to G20 (close-up, Wardrobe icon) and the Toy-button-only toss to G24, each behind its switch; controls drawn on the room follow G21 |
| G4 | Care loop | Play and strokes that slide onto a dog **decided 2026-12-18** (toy tosses and fetch, resting faces to the room, PR #27). [Everyday care](gates/dec25-20261219/g4-care/index.html) **decided 2026-12-19**. Keep touch and wake responses, individual ways of asking, meal routines and all four foods. A brighter look (`care.boost`) and a glance with a caption for a full bowl (`care.waterRefill`) are decided. 2026-12-20: strokes in the room view give way to G20, water as a pour to G23 (the refill caption stays), the fetch mix to G24 and the rest places to G22, each behind its switch |
| G5 | Meshy re-rig | **Decided 2026-12-17**; both dogs live on their Meshy packs (PRs #14, #17, #18, #19, #20). 2026-12-20: both models stay locked byte for byte (D35); "side by side without touching" gives way to G22 |
| G6 | Brand and first run | **Decided 2026-12-15** with G6b (Loki's mark: original krea-3 as drawn; plain letter icon; straight into home). [Offer timing](gates/dec25-20261219/g6-offer/index.html) **decided 2026-12-19**. Only care the player starts counts. Hosted Google sign-in remains on hold. 2026-12-20: guest-only for Dec 24 (D33); item F2 switches the sign-in entry points off on live and preview |
| G8 | Expressions | Round 1 **decided 2026-12-17** (Loki's softer blink, PRs #24 and #25); Round 2 **decided 2026-12-18** (faces kept up where the eyes can be seen, PR #26). Round 3, close-up expressions (item B4, with G20), **open** for Dec 24; the rest is January |
| G14 | Economy and shop | **Pulled forward 2026-12-20** (D36); open. Built last, off until accepted, otherwise the first January update. Switches `economy.wallet`, `economy.shop` |
| G15 | Wider room, pieces and arranging | **Pulled forward 2026-12-20** (D36); open. Built last, off until accepted. Switches `home.room`, `home.arrange` |
| G20 | Close-up view (the view, petting only there, Wardrobe icon, the stay) | **Open** (2026-12-20). Switch `home.closeUp` |
| G21 | Scene controls (icon-only wordmark, Settings and Care) | **Open**. Switch `hud.sceneControls`: `plates` (today), `plain`, `outline` (recommended), `outline-scrim`; one three-way review page |
| G22 | Sharing the room (toys on the floor, going around each other, beds in turn) | **Open**. Switches `move.toys`, `move.sideBySide`, `rest.beds` |
| G23 | Water bowl | **Open**. Switch `care.waterBowl`: `steady` (today), `lively` (recommended) |
| G24 | Throwing and fetch | **Open**. Switches `play.dragToss`, `play.tossFeel`, `play.fetchPractice` |
| G25 | Food looks and pour | **Open**. Switches `care.foodLook`, `care.pour` |
| G26 | Outside the window, day and night | **Open**. Switches `home.outside`, `home.outsideLife`, `home.daylight`; the small day-and-night step (C4a) comes first |
| G27 | A second wardrobe | **Open**. Options page in the first review batch (C1); the wearable piece after the release |
| G28 | Optional food prep | **Open**, January |

## Dec 24 scope

Since 2026-12-20 the release is on Dec 24 as a switch-gated train (D32), guest-only (D33),
with phase 2 exactly the 15 backlog items (D36). What ships: the Care core already on `main`
(the list below, without Google sign-in and sync), items F1 to F5 switched on at merge, and
each backlog feature the owner has accepted on a phone by the freeze; everything else ships
switched off and stays for January. The working order and the forecast are in
`docs/BUILDER-BRIEF.md`.

### Dec 25 scope as recorded until 2026-12-19 (history)

- **In for Dec 25 (Care core — D3, D11, D20, D25, D31):**
  - Home diorama with tuned Follow camera and `widen` toss view (G2, PR #28).
  - Both dogs on their approved Meshy packs (G5, PRs #14, #17, #18, #20) with approved softer
    blink and faces-up gaze (G8 rounds 1–2, PRs #24, #25, #26).
  - Care interactions: direct petting (including slide-on strokes), feeding (ordinary and
    favourite servings), watering, toy tosses and fetch, and Call through one Care button and
    a drawer that can wrap for large text. A tap opens nothing over a dog (G3 and G4).
  - Wardrobe stays in Settings with the seasonal default and manual override (D20, G3).
  - Daypart Home Again music, soft touch and bowl cues, and existing synthetic dog cues with
    three independent switches (Sound effects, Dog sounds, Music; D31, PR #21).
  - First-run hints, Settings (comfort, display, who's home today, Wardrobe, save export and
    import, account settings, about and privacy) and hidden dev mode (D8).
  - Local-first additive saves, installable PWA and offline play with both dogs precached.
  - Google sign-in and online sync are in D11. Signing in is optional for the player.
    Hosted testing still needs clearance from the owner.
- **Explicitly January (out of Dec 25 scope):**
  - Washing (G7); remaining face controls and emotes (G8 beyond rounds 1–2); tricks and
    own-word voice matching (G9, D3, D14); walks (G10, D3); disc (G11); agility (G12); contests
    (G13, D3); economy and shop (G14); interiors (G15); new sounds and music (G16); texture
    refinement on copies (G17, D22); keepsakes, photo mode and hand-built scrapbook (G18);
    phone sign-in with Blaze budget alert and SMS allow list (G19, D11).
- **Separate owner timing item (not a Dec 25 time sink):**
  - **Daypart music vs. fixed room light (and close-up view):** today, Home Again music follows
    local device time (D31, `src/audio/daypart.ts`: morning, midday, evening) while room
    lighting stays fixed warm daylight (`src/scenes/home/lighting.ts`). Both the close-up view
    and morning/midday/evening room light were deferred from G2 (2026-12-17) to a separate
    gate. Confirm timing separately with the owner (recommended: keep fixed daylight for Dec 25
    and revisit both in January) rather than spending Dec 19–22 stabilization time on them.

## Waiting on the owner

Done: the CI secret `FIREBASE_SERVICE_ACCOUNT_NINCHENDOGS` is set and PR previews work;
ninchendogs.com (the custom domain) and ninchendogs.web.app are live; Firestore exists and
rules deploy from `main`.

1. **The loop setup** (`docs/REVIEW-LOOP.md`), in order: step 0, check the tools; step 1,
   merge the permission block into `~/.claude/settings.json` and let Claude create the three
   scheduled tasks (`review-routine`, `review-risky`, `gate-batch`) and the pinned inbox issue;
   step 2, open the three Codex chats, Lane A first, Lanes B and C once F3 has merged; step 3,
   install the Gemini loop, run `--no-model`, the required `--dry-run`, then start it. Confirm
   the loop end to end on F1 before the other lanes start.
2. **Review pages**, ready about 9 am and 6 pm Eastern each day; answers in by 10 am on
   Dec 24. An unanswered feature ships switched off.
3. **Dev-mode acceptance:** a backlog feature is switched on only after the owner has tried it
   on a phone in dev mode (seven taps on the version label, or `?dev=1`, then the Gates tab) on
   the live site or a PR preview.
4. **Dec 22 six-phone run:** the Fold6 (cover and unfolded) and an iPhone, each in browser tab
   and installed mode, with `docs/DEVICE-CHECKLIST.md`. Guest play, offline care, camera,
   touch, sound and accessibility. Then the Dec 23 evening second pass with the candidate set
   switched on.
5. **Hosted Google sign-in** stays on hold: keep account tests on fakes and local emulators;
   no hosted Google sign-in on PR previews or live. Dec 24 is guest-only (D33). Whether to switch the
   Google provider off in the Firebase console is the owner's choice.
6. Any time: add hand-picked reference images and video to `references/remy/`,
   `references/loki/` and `references/together/`.
7. January: Blaze plan with a budget alert, the Phone provider, and the SMS region allow list.

## Delivery plan (Dec 19 to 25) and next actions

Merged work through #28 (`75c2905`) includes the M0 foundation (#1), G1/G3/G6/G6b
decisions (#3), G5 Meshy re-rig packs and in-game approval (#14, #17, #18, #19, #20), Care
fixes and three sound switches (#21), tap-opens-nothing and Settings Wardrobe (#22), Google
sign-in, sync, account settings, sign-in card, deletion and privacy page (#23 — hosted sign-in
on hold), G8 round 1 softer blink and shared eyelid fix (#24, #25), G8 round 2 faces kept up
(#26), G4 play decided (#27), and G2 follow-up decided 2026-12-19: tuned Follow + `widen` toss
view (#28, `75c2905`). The review branches for #10, #12 and #15 closed without merging.

### Review coverage since #28

The review supplied 14 regression cases, nine follow-up cases, a browser scenario and two
camera cases. They were checked individually against the running code. The table points to
the coverage that ships, including the cases where the fix changed the expected result.

| Area | Cases and outcome | Changes |
|---|---|---|
| Player and site | Main stays intact on preview, preview cannot remove an account, changes of player end both a pending operation and an open question, and both empty return orders settle. One batch covers the in-scope documents. Test the separate account outcome instead of expecting a partial per-document write. | #33 |
| Local progress | Isolate players on one browser and wait for durable changes before an installed redirect. Keep a copy available before removal. Earlier shared saves remain local until deliberately copied. | #34, #41 |
| A stroke starting beside a dog | Both the first move and a later move onto a dog begin one stroke. A lift ends it without a tap. | #30 |
| Serving a meal | Everyday food leads from a sniff into eating. Favourites at ticks 75, 300, 360 and 420 are covered, including the greeting and posture changes. | #37 |
| Controls | Both picker Escape paths, busy file controls and button-centre checks with the offer and Food at double text. Care defers the offer and restores it on close. Keyboard saves and wrapped captions share the available screen with the drawer. | #35, #42, #43 |
| Gaze | Both raised-surface cases, measured height after the first frame and the second part of a rolling toss. | #31, #40 |
| Camera | Paused time does not spend a wait. At 120 Hz the last drawn frame determines readiness. Dynamic framing also checks Care with a caption and safe areas. | #39, #43 |

The other checks cover the complete home across updates (#38), a bounded music retry and
the sofa cache rule (#36), and model rebuilds, excluded action IDs and test discovery (#32).
The earlier review files stay outside the repository history.

**Additional automated checks** at `86243ef` covered 10,392 first meals across the four
foods and serving ticks 19 to 420. All 4,872 paired runs and 2,760 per solo choice finished
with exactly one meal credit. A synthetic reversed pair at seed 7, taps at ticks 15, 45 and
75, still waits through tick 3,720. In normal order the first bite is at 439 and the meal
finishes at 859. `rosterFor` retains registry order even if selected IDs arrive reversed.
Recheck routing before supporting arbitrary roster order.

**Additional shared-browser checks** ran on `9096d65` and again on the combined
revision `ec9b724`. Each run used only local demo services and gave the results below.

- **Automated** — Eight sequences covered first sign-in, sign-out, a second player, the
  first player returning, upgrades, removal during a session change, interrupted visits
  and the history limit. All 345 assertions passed. No write went to another profile.
- **Emulated** — The 30 isolated browser contexts used a substitute popup in preview
  mode with service workers disabled. The harness blocked 226 outside resource requests
  and counted 48 expected storage-support callbacks separately. This did not establish
  immediate updates across tabs.
- **Real device** — Unverified. Hosted sign-in remains on hold.

**Still held** — The proposed first-toy look can be skipped with the provisional moods
enabled. A long provisional caption can also reach the dev badge on a small screen.
Recheck both before any new G1 proposal. Both held switches stay unchanged.

**Account testing** — Google sign-in, sync and online removal checks use only local
fakes and emulators while the hold stands. Online
removal requires Web Locks. If a browser lacks them, removal is unavailable. The player
can still export, sign out and play.

### Schedule (Dec 20 to 24, Eastern)

1. **Dec 20** — The kit PR lands; the owner sets up the loop; Lane A opens F1, which doubles
   as the first run of the whole loop.
2. **Dec 21** — Lane A works F2 to F5, then movement; Lanes B and C start once F3 has merged.
   Review pages about 9 am and 6 pm.
3. **Dec 22** — The six-phone run in `docs/DEVICE-CHECKLIST.md` (Fold6 cover, Fold6 unfolded
   and a recent iPhone, each in browser tab and installed mode), recording the build label and
   both model hashes per run. Noon checkpoint: anything not yet in review moves to "merged
   off".
4. **Dec 23** — Review pages as usual; Claude's weekly allowance resets at 1 pm. Evening:
   the second pass with the candidate set switched on; its live build label is recorded as
   the fallback.
5. **Dec 24** — Owner answers by 10 am; last push about 11 am; last merge at noon (the
   freeze). From noon the release pass: `docs/LOKI.md` section 8 on every screen, clip and
   string, an offline reopen, and the live build label confirmed. Small fixes the owner asks
   for until 3 pm. The family link goes out that evening once the owner accepts (D2).

## Approvals on record

- **2026-12-19** — [Round B](docs/DECISIONS.md#reviews-approved-on-2026-12-19) confirms
  Wardrobe in Settings, everyday care and offer timing. The hosted sign-in hold is separate.
- **2026-12-19:** gate G2 follow-up decided: tuned Follow goes live and `home.tossView` is
  decided `widen` (`stay` kept in dev mode; `docs/DECISIONS.md`, decision log).
- **2026-12-18:** gate G4 play decided: new toy play and resting faces to the room
  (`docs/DECISIONS.md`, decision log; PR #27).
- **2026-12-18:** gate G8 round 2 decided: faces kept up where the eyes can be seen
  (`docs/DECISIONS.md`, decision log; PR #26).
- **2026-12-17:** gate G8 round 1 decided: softer blink for Loki (`docs/DECISIONS.md`, decision
  log; PRs #24 and #25).
- **2026-12-17:** gate G2 decided: Follow camera, keep this room, an unseen hand
  (`docs/DECISIONS.md`, decision log).
- **2026-12-17:** gate G3 change: tapping a dog opens nothing; outfits moved to Settings
  Wardrobe, placement open for confirmation (`docs/DECISIONS.md`, decision log; PR #22).
- **2026-12-17:** gate G5 decided: both dogs ready for the live site in the game, and they
  share the room well (`docs/DECISIONS.md`, decision log); both packs live with PRs 17 and 18.
- **2026-12-16:** G5 motion approved for both dogs (Remy round 6, Loki round 7;
  `docs/DECISIONS.md`, decision log).
- **2026-12-15:** gates G1, G3, G6 and G6b decided (`docs/DECISIONS.md`, decision log).
- **2026-12-15:** the plan approved, with decisions D1 to D31 (`docs/DECISIONS.md`).
- **2026-09-28 (earlier project):** the owner's portrayal rule for Loki, carried over
  unchanged by D17 (`docs/LOKI.md`).
