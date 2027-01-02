# Device checklist

The checks only a real phone can close. The owner runs them; **only these results count as
device-verified** (automated and emulated checks are reported separately, see `AGENTS.md`).
An unchecked item is unverified.

## Devices that must pass (D9)

| Device | Screens | Modes |
|---|---|---|
| Samsung Galaxy Z Fold6 | Cover screen and unfolded | Chrome tab, and the installed app |
| A recent iPhone | Portrait | Safari tab, and the Home Screen app |

Desktop browsers should work but are not tuned and are not part of this list.

## Record each run

Every must-pass run below (all six device, screen and mode combinations) needs its own entry
in the results table at the end, with the exact build id and both model hashes recorded so a
release candidate can be traced to the exact assets tested. The owner records the version
label from Settings and the channel. The builder matches that build to its commit and fills
in the two SHA-256 values from `src/dogs/<id>/model.generated.json` in roster order.
These are build records. The Build tab on the phone shows the commit and channel.

Per-run header:

- **Run:** Fold6 cover (tab or installed), Fold6 unfolded (tab or installed), or iPhone (tab
  or installed)
- **Date, OS and browser version**
- **Build id and channel:** version label in Settings; preview link or live
- The builder adds both model hashes for the recorded build.
- **Notes:** what you saw, in your own words, including anything that felt off

Use a **preview link** and a fresh guest profile for progress checks. In Settings, “Load a
copy” merges into the device save even during sandbox play. Use only a disposable profile
and a file made in that profile. Never reset real progress.

**While the hosted sign-in hold stands:** guest play, offline care, Wardrobe, camera, touch,
sound, updates and accessibility can all be checked during the Dec 22 phone run. Only the
Sign-in and sync section below waits for owner clearance of the hold.

## Install and launch

- [ ] The link opens and the game looks right before installing.
- [ ] iPhone: Share, then Add to Home Screen, works, and the in-game help explains it (and is
      reachable again from Settings -> About while outside the installed app).
- [ ] Fold6: installing from Chrome works.
- [ ] The installed app opens full screen without browser bars, with the right icon.
- [ ] Opening it again from the icon carries on where you left off.

## Loading and both dogs

- [ ] The first load shows a calm "getting things ready" view with progress, then both dogs
      together.
- [ ] On the first online visit, interrupt the connection after the app opens but before the
      models are ready. A short transfer may recover on its own. If Try again appears,
      both dogs stay off screen. Reconnect and choose Try again. In either case, check
      that both dogs appear together and the progress bar moves forward.
      A first visit fully offline needs a connection to get the app itself.
- [ ] Both dogs look right: no stiff starting pose, nothing stretched or twisted, eyes and
      coats present; Loki stands at about three quarters of Remy's height.

## Signs of life, blink and gaze

- [ ] Watch for 90 seconds before starting Care. Both dogs breathe and blink at their own pace. If one stands in front of the other, record how long it lasts and whether both are easy to follow. Give a slow stroke, serve a meal and let the first bite, hints and any Home Screen tip pass. After a quiet moment and again on reopening, check that there is no sign-in invitation. In Settings, Guest play explains how to take a copy to another device. There is no sign-in button.
- [ ] In the same fresh preview profile, reopen offline. Save a copy, then load that file. Check both confirmations and that progress stays whole on reopening.
- [ ] Blinks look soft and natural at room distance and closer (no harsh line, no lid pushing
      forward in side views, no stuck half-blink, and eyes never stay open unnaturally long).
- [ ] Gaze stays lively and level: dogs keep their faces up toward the room when sitting,
      begging or watching, follow a tossed toy through its roll and flight, look ahead while
      walking, and never sit turned away with half-closed eyes.
- [ ] Pick two different toys in quick succession. A dog watching the first throw can
      follow the second toy from the moment it starts fetching. Check a roll and a throw.
- [ ] With Reduced motion on (in Settings, or the phone's own setting), the dogs still breathe
      and blink.
- [ ] With Settings or a sheet open, the dogs keep breathing behind it.
- [ ] Lock and unlock, or switch apps and come back: the dogs are moving, nothing is frozen,
      and no burst of sounds plays.

## Screen and layout

- [ ] Fold6 cover screen: nothing cut off, nothing under the camera or the gesture bar.
- [ ] Fold6 unfolded: a centred portrait stage, nothing stretched.
- [ ] iPhone: nothing under the notch or island, or the home indicator.
- [ ] Turning to landscape shows a gentle "turn back" view; turning back resumes with nothing
      lost.
- [ ] Open Care as the greeting caption appears. Go straight to Food, back and then Toy.
      Watch the opening as well as the settled view. Can you see both dogs clearly above
      the caption and choices? Try this with large text and with reduced motion. In
      a browser tab, leave the address bar showing for the shorter view. Close Care
      and check the usual Follow view returns.
- [ ] Folding or unfolding mid-touch leaves no stuck touch and loses nothing.
- [ ] Folding or unfolding while the camera is widening for a toy choice or while a toy is in
      flight settles calmly on the whole floor of the new screen shape, keeping both dogs on
      screen and leaving nothing stuck. With larger text, try folding in both directions.
      Reopen Care before the ball lands. Repeat with Care already open and watch the
      next caption, including the return to Follow.

## Touch

- [ ] A gentle stroke or a resting hand feels responsive. Look for a brighter
      expression after care, especially in a quiet moment.
- [ ] Slide-on stroke: starting a touch on the floor just beside a dog and sliding onto the
      dog begins petting smoothly (one stroke, no accidental tap, clean end on lift).
      Repeat with a longer path across the floor, then try an ordinary tap.
- [ ] Tapping a dog opens nothing over the scene: the dog notices and brightens, a dog
      curled on the sofa too (a napping dog begins a gentle wake). Tapping the floor or a bowl
      invites the dogs over.
- [ ] In Settings → Wardrobe, choose an outfit and check that it appears right away.
      Choose “Follow the seasons” to return to the December sweater.
- [ ] A long press never selects text or opens a menu; a double tap never zooms.
- [ ] Every button is easy to hit with a thumb.
- [ ] A stroke that starts near the screen edge does not go back a page.

## Care

- [ ] Care opens Food, Water, Toy and Call. Tap Food as soon as it appears, then try
      the same with Toy. The picker should stay open and focus its first choice.
      Kibble, salmon, chicken and biscuit are all in the Food picker.
      Back comes first in a single row at ordinary text size. With larger text the
      choices can wrap. Check that both dogs stay fully visible above the drawer and
      caption throughout, including on the narrow Fold6 cover screen.
- [ ] The camera (tuned Follow with `widen` toss view, decided at G2 on 2026-12-17 and
      2026-12-19) keeps both dogs in view wherever they go, with no part of a dog past the
      screen's edge and their feet clear of the Care button. Settled, the dogs sit low, just
      above the Care button, with little bare floor below them. Choosing a toy eases the view
      out smoothly to the whole floor, waits calmly until the camera is still before tossing,
      holds the whole floor during flight (check on 120 Hz screens too), and glides back in
      after play. With reduced motion on it holds one still framing of the whole floor and
      never moves by itself.
- [ ] Serve as the greeting starts. The serving stays ready. Try an everyday meal, then a
      favourite. Watch for the curious sniff followed by eating, a clear view of the bowl and
      a comfortable turn for the other dog. Check whether one dog stands in front of the
      other at the bowl. Tap the bowl during a sniff and check again.
- [ ] Reopen Toy while a choice is still waiting. “On its way” stays visible until the
      choice is answered. A toy that is picked up shows who has it. Setting it down does
      not start an old throw. Switch apps during the wait and check the return.
- [ ] Top up a full bowl. Listen for the gentle cue. Turn Sound effects off and try
      again. “Fresh water is in the bowl.” still appears. An awake dog with a clear
      view can glance at the bowl for a moment. A nap or a drink can continue.
      Nobody needs to drink on cue.
- [ ] Captions use the third person and a gentle voice.
- [ ] Wants read warmly ("ready for a snack"); nothing is red, draining, or a "last fed"
      time.
- [ ] Each dog's reactions feel like them.

## Sound

- [ ] Sound starts on the first tap, not before; nothing barks on launch.
- [ ] The three sound switches (**Sound effects**, **Dog sounds**, and **Music**) each turn on
      and off independently, alongside the volume slider; levels stay quiet and gentle.
- [ ] iPhone: note what plays with the ringer switch on silent.
- [ ] Lock the phone or switch apps, then return. Listen for a single, quiet music track.
      If a track was loading when the connection dropped, reconnect and tap once.
      Check that music can resume and later taps leave it playing smoothly.
- [ ] Each time-of-day track loops at least three times with no harsh seam and no voices.

## Saves and offline

- [ ] Care for the dogs, close the app completely right afterward, and reopen: everything is
      still there (nothing lost from an in-memory write).
- [ ] After one online visit, turn on airplane mode, close the app completely, and restart it
      offline: the installed app opens, both dogs load together (never one dog alone), care
      works, and progress is kept across another offline restart.
      Also try reloading as soon as the room first opens online. Give the tracks time to
      download, then reopen in airplane mode. With Music on, listen after one tap.
- [ ] In a disposable guest profile, use “Save a copy” in Settings to download a file (or
      share it on iPhone) both online and offline. Make another care choice, then “Load a
      copy” with the earlier file. The newer choice stays.
- [ ] If a notice says progress is still on this screen, save a copy before closing.
      Retry when storage is available. After a confirmed save, reopen and check the last
      care choice. Keep using the disposable guest profile.
- [ ] Progress made on a preview link never appears on the live site.

## Sign-in and sync (blocked — owner hold)

**Blocked until the owner clears the hosted sign-in hold** while checking CI service-account
roles. Guest play, offline care and accessibility can run during the hold. Passing the local
emulator checks does not change this hold.

Once the owner clears the hold, use **two separate test Google accounts** for the
shared-browser check. Keep the family’s real progress separate.
- Use test account A for Google return and cross-device sync. Keep test account B fresh
  for the shared-browser check. Installed-app redirect needs the first-party host
  (`ninchendogs.com`).
- **Removal checks stay on disposable local emulator accounts only** — never run account or
  online-copy removal checks against a real Google account.

- [ ] *(Blocked — hold)* In a browser tab, Google sign-in completes with the test account and
      returns cleanly to the game.
- [ ] *(Blocked — hold)* In the installed app on the first-party host, Google sign-in
      completes with the test account. Note exactly what happens, step by step, especially on
      the iPhone.
- [ ] *(Blocked — hold)* After signing in with the test account, the same progress shows on a
      desktop browser signed in to that same test account.
- [ ] *(Blocked — hold)* In a fresh profile, make a guest care choice. Sign in deliberately
      with test account A. Check that A receives the choice. Sign out, then use test account
      B. It starts separately. Add two different choices, sign out and reopen A. A still
      has its own choice. No “which save?” question appears.
- [ ] *(Blocked — hold)* An earlier shared save stays separate. In a disposable test profile
      with such a save, check that it is still available to export in guest play. Only load
      a file you made for that test account. Check that the other account stays separate.
- [ ] *(Blocked — hold)* If storage becomes unavailable while playing, check that sign-in
      waits before leaving the installed app. Keep the tab open. Use “Save a copy” for
      the current visit and check progress on return after storage is available again.

## Updates

- [ ] After a new release, an "update ready" prompt appears, nothing reloads in the middle
      of play, and refreshing keeps the latest care changes.
- [ ] In two guest tabs, choose Refresh in one after a care action in the other. The
      other tab keeps playing without a forced reload. If saving is still in progress,
      the app waits or offers a retry. Check the latest progress after Refresh.
- [ ] Offline reopen with an update waiting: when an update prompt is waiting, turn on
      airplane mode, close the last tab or app completely, and reopen offline; both dogs still
      load cleanly rather than falling into Retry.

## Performance and warmth

- [ ] Dev mode on (seven taps on the version label): note the frame rate and frame time after
      1 minute and after 10 minutes at home.
- [ ] After 10 minutes: is the phone cool, warm or hot? How much battery went?
- [ ] If anything stutters, note the quality tier dev mode shows, try a lower one, and note
      the difference.

## Dev mode

- [ ] Seven taps on the version label turn dev mode on, and it turns off again.
- [ ] Ordinary play never stumbles into it.

## Accessibility

- [ ] With a keyboard, Escape returns from Food or Toy to its opener, then closes Care.
      In Settings, check focus after saving a copy, loading that copy, dismissing the
      iPhone instructions and closing the sheet. Move down to the version label and
      back to Wardrobe. The Settings title and Close button should stay in place
      with the entire focus ring visible on the selected control.
- [ ] Use VoiceOver on iPhone or TalkBack on Fold6. Every button has a name and both
      dogs are announced as present and available. Listen for the first Save a copy
      confirmation in Settings and for the result of loading that file in the same
      fresh preview profile. Check that captions are read again after closing Settings.
      Check spoken account updates only after the hosted sign-in hold is cleared.
- [ ] At up to 200% text, check Care, Food, Toy and Settings with the address bar and a caption showing. Reach Save a copy and Load a copy, then read Guest play and Privacy without sideways scrolling. Scroll to each action and check that its focus ring stays in view. Move focus through Pet and Call for both dogs, including after a throw. Both stay in view and the room stays clear of a sign-in card.
- [ ] At 200% text, check the caption grows, every choice is reachable and the next
      caption never pushes Care below the home indicator. During play, give a stroke
      and check there is time to read or hear the response before the next play caption.
      A crowded notice should stay reachable by keyboard. It can wait through a throw.
      Check that it returns when there is room, without covering either dog. If a notice
      offers a copy in a fresh preview visit, focus it with Care open. Save a copy and
      check that the confirmation, Settings and the focus ring are clear. Check that
      “Later” still works.
- [ ] With large text, choose a ball, reopen Care immediately and leave it open through
      pickup and the next caption. Keep both dogs in view during the return to Follow.
      At 200% text on the narrowest screen, toss the macaron ball and reopen Toy.
      Watch Back and all four choices as “On its way” or a name appears and clears.
      They should stay put. Tap Back and check that focus returns to Toy.
      Open Toy as soon as Care appears. Watch for the first focus ring as the drawer
      opens. With reduced motion, the whole first choice should appear immediately.

## Loki on the real screen

- [ ] Walk the red-flag checklist (`docs/LOKI.md` section 8) on the phone itself: face, pose,
      motion, sound and words. Anything that feels wrong stops the release, even when every
      check passed.

## Rows from the Dec 24 push

Copied from the "Checklist rows" of each merged pull request, newest first. A row that names a
gate applies once that gate's choice is accepted; until then the switch stays at today's
behaviour.

### The small opening on the cheek is closed (G8) ([#194](https://github.com/eatduckart/ninchendogs/pull/194), `a7038e2`)

- [ ] Pet the smaller dog in the room and, with the close view on, up close: no dark speck below an eye.

### Come closer to a dog at a tap (G20) ([#196](https://github.com/eatduckart/ninchendogs/pull/196), `adf168f`)

- [ ] Tap a dog: the camera comes closer and Back is at the bottom. Pet slowly there, then tap beside the dog: the room is back, with Care and Settings.
- [ ] On an Android phone, the phone's own back gesture leaves the close view and stays in the game.
- [ ] Stroke a dog in the room: it is petted there and the camera does not come closer.

Log note: with the close view decided, some earlier rows read differently and are left as they were written. Under Touch, "Tapping a dog opens nothing over the scene" still holds for what opens, but a tap on a dog now comes closer. Rows that use the Pet key (#170, #161) meet the close view first, since the key comes closer too and Escape returns to it. The rows that begin 'With "Close-up view" at "Come closer"' (#186, #189, #191) now describe the game as it is, with nothing to choose in dev mode.

### Open the shop, arranging and the wider room for January 3 ([#184](https://github.com/eatduckart/ninchendogs/pull/184), `71fe53d`)

- [ ] On a phone that has the first family release, open the game and tap Refresh when it offers the new version. Shop is in the Care drawer and the balance is 10 dollars. A copy saved before and one saved after show the same care counts.
- [ ] Buy a piece and set it down, close the game and open it again with no connection. The piece stands where it was.
- [ ] Right after the update both dogs come over awake, and the room is the wider one.

### The close camera slows gently to a stop, behind `home.closeUp` (G20) ([#191](https://github.com/eatduckart/ninchendogs/pull/191), `12a7a84`)

- [ ] With "Close-up view" at "Come closer": tap a dog, then tap the other one. The camera comes to rest both times without a small jump at the end.

### Small notes on the close view settled, behind `home.closeUp` (G20) ([#189](https://github.com/eatduckart/ninchendogs/pull/189), `2bd0985`)

- [ ] With "Close-up view" at "Come closer": stay close for half a minute without touching, then tap the dog in view. It turns to you again.
- [ ] Tap a dog and, at once, the other one: the view stays with the first. A moment later the same tap moves over.

### A tap on a dog brings the camera close, behind `home.closeUp` (G20) ([#186](https://github.com/eatduckart/ninchendogs/pull/186), `25e1459`)

- [ ] With "Close-up view" at "Come closer": tap a dog. The camera comes close, and the dog has noticed you.
- [ ] Stroke slowly for five seconds and lift: the dog leans in, wags softly and answers once. Nothing looks nervous or repeated.
- [ ] Go back each way: a tap beside the dog, Back, and the phone's own back gesture. The page stays open.
- [ ] Lift your hand and go back at once: the ears, the tail and the small hop settle softly, with no jump.
- [ ] Serve food and tap a dog on its way to the bowl: it eats.
- [ ] Stay until the other dog comes past: a moment in front is fine, and you never end up behind the head you are stroking.

### Call the shop's balance dollars ([#182](https://github.com/eatduckart/ninchendogs/pull/182), `c72e4d6`)

- [ ] In dev mode turn on the wallet and the shop and reload. Open Care, then Shop. The balance and each price say dollars, and one line says where they come from.
- [ ] Buy a piece. The question names the piece and its price in dollars, and the balance is lower by that much afterwards.

### Keep the January set steady on release day, and wait for the save before a reload ([#181](https://github.com/eatduckart/ninchendogs/pull/181), `83751bc`)

At the test address, with dev mode on:
- [ ] Give a meal, and once a dog has begun to eat tap "Try the January set": the meal is still counted after the reload.

Log note, from the pull request's own words for the shared log: two earlier rows of this file (its lines 385 and 387 when that was written) and the rows from #105 still describe the Dec 24 start and its button. Since #181 the dev link at the family site opens on today's game, which changes the Dec 22 request (inbox A114, #137). Those rows are left as written.

### Try the January set with one tap in dev mode ([#179](https://github.com/eatduckart/ninchendogs/pull/179), `38ab0a4`)

At the test address, with dev mode on:
- [ ] Dev, Gates, "Try the January set". The game reloads by itself, the room is wider and Care has Shop.
- [ ] Buy a piece and set it down. Tap "Back to today": the usual room, no Shop. Tap the set again: the piece stands where it was and the balance is the same.
- [ ] Do not tap the set at ninchendogs.com before the release that can read the new save is live.

### Offer the home 30 cm wider on each side, switched off ([#178](https://github.com/eatduckart/ninchendogs/pull/178), `f1dd14f`)

With `home.room` on `wider` in dev mode, both dogs home:
- [ ] The dogs still read well at arm's length in the everyday view, and while the room is arranged.
- [ ] With arranging on too: set a piece beside the rug, switch the room to the usual size, reload, and switch back. The piece is where it was.
- [ ] Throw a toy to each front corner. Both dogs stay in the picture.
- [ ] Give food and water. Both dogs reach the bowls round the front.
- [ ] The room is steady while the view slides along the wider wall, also after folding and unfolding.

### Keep a dog's feet above the caption line on wide screens ([#176](https://github.com/eatduckart/ninchendogs/pull/176), `9683175`)

- [ ] In a desktop window wider than tall and at least 800 px high, throw a few toys and watch a dog come to the front edge: its feet stay clear of the Care button, and the view moves calmly.

### Offer a place for a piece only where a dog can still walk by ([#177](https://github.com/eatduckart/ninchendogs/pull/177), `d7322d1`)

No new step: it takes a square away and draws nothing. The rows for arranging (#173) and the wider room (#178) cover it.

### Arrange the room in the running game, behind its switch ([#173](https://github.com/eatduckart/ninchendogs/pull/173), `1db1417`)

With `home.arrange` on in dev mode, in the sandbox, after "Add one of each piece" on the Save tab:
- [ ] Care, Room: bring out the shelf and tap a square with a thumb. It lands where meant.
- [ ] Turn, then Put away, then bring it out again.
- [ ] Stroke each dog while arranging. Both answer as usual.
- [ ] The view and the tray keep still while pieces change.
- [ ] Setting the first shelf down does not hold the picture for long.
- [ ] With the shop on too: the six choices in the Care drawer are easy to hit with a thumb. Buy a piece, set it down, close and open the game: it stands there.

### Keep the ordinary view for a toss, and throw a dragged toy at once ([#172](https://github.com/eatduckart/ninchendogs/pull/172), `e0baf32`)

- [ ] Drag a toy up into the room and let go: the view does not pull back to the whole floor, and the toy flies at once. Try it slowly and as a quick flick.
- [ ] Choose a toy with Care then Toy: the view stays, and the toy goes within half a second.
- [ ] Aim at a dog, and just after the hello aim past both dogs: the toy lands somewhere clear in view, never on or behind a dog. Is it near enough to where you aimed?
- [ ] Throw several toys quickly: if there is no clear spot, the caption says so and the toy is back where it lay.
- [ ] Throw while a dog is walking off to one side: both dogs stay in the picture, and the view moves calmly.
- [ ] Fold or unfold while a toy is in the air: the toy stays in view and lands.
- These replace the rows about the camera widening for a toy choice ("Folding or unfolding while the camera is widening", the `widen` part of the tuned Follow row, and the row about a quick lift while the view starts to widen).

### Leave a Pet key behind with the home it was pressed in ([#170](https://github.com/eatduckart/ninchendogs/pull/170), `9d720a7`)

- [ ] Press the Pet key for a dog, change "Who's home today" at once so that this dog stays, then stroke the same dog slowly: one stroke, one pat sound, and the dog stays with the hand until it lifts.

### Turn past a close toy rather than stand with its back turned ([#160](https://github.com/eatduckart/ninchendogs/pull/160), `1157c99`)

- Toss several toys around the dogs and watch for a few minutes: a dog that ends up with its back to you turns round within a few seconds, even with a toy right beside it, and walks clear of the toy.

### Open the shop from Care and keep each piece bought, behind its switches ([#169](https://github.com/eatduckart/ninchendogs/pull/169), `7d87742`)

- [ ] In dev mode turn on Wallet and Shop and reload. Open Care, then Shop. Check that all five Care choices are easy to press and the balance shows only in the sheet.
- [ ] Buy one piece. The sheet closes and the caption says where the piece is. Reload and check the count and balance.
- [ ] Buy another piece and reload as soon as the storage line shows. The piece is still there.
- [ ] Press Not now, then buy nothing. The count and balance stay as they were.
- [ ] Turn Shop off and reload. The Care drawer has its four usual choices.

### Add a shop visit and a single offer to the UI contract ([#168](https://github.com/eatduckart/ninchendogs/pull/168), `2859b09`)

No new player-facing step for this contract. Keep the separate G14 phone check open for the connected sheet. No device acceptance is claimed.

### Count player care in the shared wallet behind its switch ([#166](https://github.com/eatduckart/ninchendogs/pull/166), `c6bb381`)

Use a disposable preview guest and files from test profiles only. Record date, device, OS, browser version, browser or installed, Settings build label and channel, and notes for Fold6 cover, Fold6 unfolded and iPhone. Roster model hashes are `fa5817e7d785446a4f72e908539c125597c906b221ac9c01849823f3a4890160` and `b5bdd61990681ab0d59e2dd26c95cbdfb445a9de1d0aaf9f3a093dac00f59559`.

- [ ] With the wallet off, try Care and return promptly. Check the ordinary counts. Switch on and try a player action, self-chosen play and two distinct strokes for the same dog within 20 seconds of play. Check that only the player action and the first stroke earn. Look for any prompt, balance or timer on the home.
- [ ] In two tabs sharing a new guest, stroke the same dog in each and then the other dog. Reopen. Check for three strokes and two credits.
- [ ] Give the sample credit in the sandbox, reset and reopen. Check the guest counts and wallet. A sandbox started during a pending or interrupted read withholds the sample until a reset after a complete read. A browser that never keeps saves never shows a balance or permits a purchase. During two early retries, compare a visit with a complete record and a guest still waiting for one. The first keeps earning. The second starts after a complete read or 20 seconds of active play if storage stays unavailable. Check the next meal and the separate interval for each dog's strokes.
- [ ] A requested import brings its purchases, so the spendable amount can go down. On a disposable guest with 1 available, request a file with a new payment of 2. Check for 0 after import, 0 after one credit and 1 after the next. Earned never falls. Repeating the import leaves both records as they were.
- [ ] With a test guest already holding one copy of a piece, request a file with one copy at the same price. Check that one stays one. When the shop is connected, check that a second confirmed purchase increases the count to two. Record the payment each time.

### Add an optional small wag after a long, slow pet in the room ([#161](https://github.com/eatduckart/ninchendogs/pull/161), `7d3392f`)

No physical-device run yet. After motion approval, try a long slow stroke, then a second stroke just after the first lift and a short touch. Try both Pet keys, a turn, a seated visit and reduced motion. Compare both choices at ordinary room size. Keep the usual response until a phone decision is recorded.

### Keep Care and wallet progress together across both save formats ([#165](https://github.com/eatduckart/ninchendogs/pull/165), `dddc291`)

Use a disposable preview guest and files from test profiles only. Record date, device, OS, browser version, browser or installed, Settings build label and channel, and notes for Fold6 cover, Fold6 unfolded and iPhone. Roster model hashes are `fa5817e7d785446a4f72e908539c125597c906b221ac9c01849823f3a4890160` and `b5bdd61990681ab0d59e2dd26c95cbdfb445a9de1d0aaf9f3a093dac00f59559`.

- [ ] Start with ordinary Care. Save a copy, load it twice, reopen and check Care and outfit choices. The file stays in shape 1.
- [ ] In a separate profile, load a test file with owned items and a stamped plan. Save a copy and reopen. Check the counts, paid totals and complete plan. Repeat the import and check that nothing doubled.
- [ ] Take the requested Care export from the reader back into this test profile. Check the extra stroke, wallet data and plan before and after a second import.
- [ ] With a prepared pair whose histories exceed the limit together, check the visible Care view and requested file. Reopen and compare both records. Neither should have changed. A selected outfit in the displayed copy should match the wardrobe and the room.
- [ ] In a disposable profile, interrupt a pending guest write, switch back to that guest and start or reset the sandbox. Use a local test account only while sign-in is on hold. When the wallet is available, check that its sandbox sample is held through recovery until a fresh reset. The guest file and backup should stay unchanged by sandbox actions.

### Show wardrobe choices from another tab after a save ([#163](https://github.com/eatduckart/ninchendogs/pull/163), `38b6187`)

Record Fold6 cover, Fold6 unfolded or iPhone, browser or installed, date, OS, browser version, Settings build label, channel and notes. Model hashes in roster order are `fa5817e7d785446a4f72e908539c125597c906b221ac9c01849823f3a4890160` and `b5bdd61990681ab0d59e2dd26c95cbdfb445a9de1d0aaf9f3a093dac00f59559`. Use disposable test profiles only.

- [ ] Open two guest tabs in one browser. In Settings in tab B choose “No outfit”. After saving, check that tab A keeps its earlier choice while idle. Then give a stroke in tab A. Compare the room and the wardrobe selection in tab A, then reopen.
- [ ] Repeat with “Follow the seasons”. Check that a later choice made in tab A is kept. Give another stroke without changing a choice. The outfit stays as selected.

### Read shared Care from newer saves and keep writing shape 1 ([#114](https://github.com/eatduckart/ninchendogs/pull/114), `5a390e0`)

Record Fold6 cover, Fold6 unfolded or iPhone, browser or installed, date, OS, browser version, Settings build label, channel and notes. Model hashes in roster order are `fa5817e7d785446a4f72e908539c125597c906b221ac9c01849823f3a4890160` and `b5bdd61990681ab0d59e2dd26c95cbdfb445a9de1d0aaf9f3a093dac00f59559`. Use disposable test profiles only.

- [ ] Save a copy during guest play, load it twice in a second test profile and reopen. Check the earlier and added progress, including the outfit choice.
- [ ] In a prepared newer test profile, check the newer-version notice, count a stroke and save a copy. Reopen and compare both original records. Only the file includes this visit’s extra stroke.
- [ ] In that second test profile, try a shape 2 file. The existing message appears and the earlier progress remains.
- [ ] While a guest tab is open, use a separate test tab to put a newer copy with a later outfit in its slot. Count a stroke. Check the selected outfit and the one in the room, then repeat with a later local choice waiting to be written.

### Keep Care with its guest through an interrupted first read ([#162](https://github.com/eatduckart/ninchendogs/pull/162), `84dc2cb`)

For each Fold6 cover, Fold6 unfolded and iPhone run in the browser and installed app, record the date, OS, browser, Settings build and channel, both model hashes and notes. On a disposable preview guest, try Care, save a copy and reopen. If a storage retry is offered, check that the guest's progress stays with that visit. Physical checks remain open.

### Count the wait of a dog still backing out from a bowl ([#158](https://github.com/eatduckart/ninchendogs/pull/158), `cd3fc2c`)

- Leave a toy behind a dog while it eats: it backs away from the bowl within a few seconds of finishing.

### Vary familiar captions behind the January wording switch ([#156](https://github.com/eatduckart/ninchendogs/pull/156), `197a314`)

**Caption wording (G29)**

After the text choice, use a fresh guest on the approved test build. Compare Current wording and More varied wording in the Gates tab. Open Care and Food. Call, then open Care again. Check that the familiar Care line stays the same, even when opening Care during a walk. Try petting several times with short and long gaps. The words should stay steady while a line is still showing. Compare a fetch return with an ordinary toy set-down and try a meal and a drink. Read the varied lines for fit and tone. Listen for one announcement per line. At double text size check clearance above Care and focus after closing a picker. After turning developer mode off, reload before checking the ordinary wording. Check that the current words stay in place while the choice is undecided.

| Run | Date, OS and browser | Build id and channel | Both model hashes in roster order | Notes |
| --- | --- | --- | --- | --- |
| Fold6 cover, Chrome tab | Pending | Pending | Match to tested build | Not yet run |
| Fold6 cover, installed | Pending | Pending | Match to tested build | Not yet run |
| Fold6 unfolded, Chrome tab | Pending | Pending | Match to tested build | Not yet run |
| Fold6 unfolded, installed | Pending | Pending | Match to tested build | Not yet run |
| iPhone portrait, Safari tab | Pending | Pending | Match to tested build | Not yet run |
| iPhone portrait, Home Screen | Pending | Pending | Match to tested build | Not yet run |

*Log note: this row is not run yet. The words are with the owner on the review page of 2026-12-26 am; the phone step follows an approval of them.*

### Set the first toy down before going after another ([#145](https://github.com/eatduckart/ninchendogs/pull/145), `569cfb8`)

- Toss several toys one after another for a few minutes: every toy ends on the floor or in one dog's mouth, and none hangs in the air.

### Let more trips to the water end in a drink ([#144](https://github.com/eatduckart/ninchendogs/pull/144), `a4d0745`)

- Watch the water bowl for a few minutes: a dog that sets off for it mostly drinks, or turns to something else calmly.

### Let a dog finish its last turn to its food beside a toy ([#142](https://github.com/eatduckart/ninchendogs/pull/142), `644133e`)

- Leave a few toys near the food bowl and serve food several times: a dog that reaches the bowl turns to it and eats within a few seconds, and does not stand on a toy.

### Let a dog reach its food and water with toys lying about ([#150](https://github.com/eatduckart/ninchendogs/pull/150), `942091d`)

- Leave four toys by the bowls, then serve food and water: a dog gets there without standing about.

### Draw a held-up dog's heading steady ([#149](https://github.com/eatduckart/ninchendogs/pull/149), `2e5e53b`)

- Leave several toys about and play for a few minutes: a dog that is held up stands calmly, and walks on without a hitch.

### Let guests drag a toy or use the Toy button ([#148](https://github.com/eatduckart/ninchendogs/pull/148), `e9ee963`)

- [ ] In ordinary play, drag a resting toy a short way and let go. Try a quick flick and a cancelled drag. Throw a toy with the Toy button in Care as well. Check that the hint makes room and returns with reduced motion.
- [ ] Record each run separately for Fold6 cover and unfolded in Chrome and installed, and iPhone in Safari and from the Home Screen. Include date, OS and browser version, Settings build id, channel and notes. Match the build to both model hashes in roster order.

Model SHA-256 values for this head in roster order

1. `fa5817e7d785446a4f72e908539c125597c906b221ac9c01849823f3a4890160`
2. `b5bdd61990681ab0d59e2dd26c95cbdfb445a9de1d0aaf9f3a093dac00f59559`

### Check the five accepted phone choices against their recorded values ([#146](https://github.com/eatduckart/ninchendogs/pull/146), `b7db562`)

No new phone step. The #137 and #141 checks still apply. When the Dec 24 set matches ordinary play, both Try the Dec 24 set and Back to today show today’s game. Confirm Still garden before checking the set.

### Study one garden visit in daylight ([#143](https://github.com/eatduckart/ninchendogs/pull/143), `666dc1d`)

After the in-room choice only, on Fold6 cover, Fold6 unfolded and iPhone in browser and installed modes, record date, OS, browser, Settings build and channel. Check ordinary play with the approved light and park. Watch the quiet approach, level flight, short perch and departure. Check that neither dog turns to the window, that two faces and shadows stay clear and that the visit adds no sound or caption. Check reduced motion and a toss keep the sill clear. Compare pacing, warmth and battery. Return to ordinary settings.

Model hashes in roster order are `fa5817e7d785446a4f72e908539c125597c906b221ac9c01849823f3a4890160` and `b5bdd61990681ab0d59e2dd26c95cbdfb445a9de1d0aaf9f3a093dac00f59559`.

*Log note: this row is not run yet. The owner approved the look in the room on 2026-12-23; the phone step waits for how a visit begins and ends in play (inbox C53 to C55). By the owner's answer of 2026-12-23 (inbox C56) the visitor stays away through the Jan 3 release, with no phone card before then.*

### Evening phone choices ([#141](https://github.com/eatduckart/ninchendogs/pull/141), `feb5387`)

- [ ] In ordinary play, try Care and Settings with the outlined controls. Check the park, local light and Keep daytime on and off. Serve with room around the bowl. Check immediate serving with reduced motion and when space is occupied.
- [ ] Log separate runs for Fold6 cover and unfolded in Chrome and installed, and iPhone in Safari and from the Home Screen. For each, record date, OS and browser version, Settings build id, channel and notes. Match the build to both model hashes in roster order.

Model SHA-256 values for this head in roster order

1. `fa5817e7d785446a4f72e908539c125597c906b221ac9c01849823f3a4890160`
2. `b5bdd61990681ab0d59e2dd26c95cbdfb445a9de1d0aaf9f3a093dac00f59559`

### Check the Dec 24 set as phone choices become defaults ([#140](https://github.com/eatduckart/ninchendogs/pull/140), `06eb6f5`)

No new phone step. Keep the entry and return checks under #137. When today's game and the Dec 24 set have the same choices, the Gates tab says the device is set to today's game.

### Start dev mode on the Dec 24 set ([#137](https://github.com/eatduckart/ninchendogs/pull/137), `4e3f087`)

- On a device with dev mode off that has never stored a choice in Gates, open `https://ninchendogs.com/?dev=1`. The Gates tab says the device is set to the Dec 24 set.
- Tap "Back to today", then open the same link again. It stays on today's game.
- On another such device, tap the version label in Settings seven times. The game reloads once and the Gates tab says the device is set to the Dec 24 set.

With these rows (inbox answer A132): tap "Back to today" before baseline readings or single comparisons; tap "Try the Dec 24 set" to move an earlier six-option device to the five; confirm "Still garden" before checking the set.

### Turning to the player with toys beside it, and fewer long stands ([#123](https://github.com/eatduckart/ninchendogs/pull/123), `9d85230`)

- Stroke a dog that has its back to you with a toy beside it: it takes a small step or turns the other way, and faces you within about three seconds.
- Watch its feet as it does: it is a short shuffle, and it does not stand on the toy.
- Open the game and watch for half a minute: a dog that goes to a toy picks it up, and does not stop and start beside it.
- Call a dog with several toys about: it comes, or turns and looks at you. Note any that stays on one spot for long.
- Watch the two dogs side by side: one that has its back to you turns round once the other walks off.
- With the close view on, visit a dog that has toys beside it: it comes round to you within about three seconds, and the other dog does not stay turned away.

### Study the four lamps and an evening visit on the sill ([#136](https://github.com/eatduckart/ninchendogs/pull/136), `5b8637e`)

For each Fold6 cover, Fold6 unfolded and iPhone run in both browser and installed modes, record date, OS and browser version, Settings build label and channel, and the owner's notes. Model hashes in roster order are `fa5817e7d785446a4f72e908539c125597c906b221ac9c01849823f3a4890160` and `b5bdd61990681ab0d59e2dd26c95cbdfb445a9de1d0aaf9f3a093dac00f59559`.

- After motion acceptance, compare 19:00 and 23:00 by lamplight with midday and ordinary local time. Try Keep daytime both ways, and check dusk and dawn at ordinary speed. Look for two clear, warm faces, two soft shadows, gentle changes in the park and clear controls in Follow and reduced motion. Compare frame pacing, heat and battery.
- After the separate visitor choice, watch a full approach, perch and departure during ordinary play. Check for a level flight, a steady sill, no sound or caption, no response from either dog and no visitor with reduced motion or a toss. Return to the ordinary settings.

*Paused (owner answer C49 of 2026-12-22; inbox answer A134): the lamp look waits until after the Dec 24 release, and the visitor's phone step waits for how a visit begins and ends in play (inbox C53 to C55); by the owner's answer of 2026-12-23 (inbox C56) the visitor stays away through the Jan 3 release, with no phone card before then. Neither row is run until then.*

### Read whether this device has a stored gate choice ([#138](https://github.com/eatduckart/ninchendogs/pull/138), `49517df`)

None. The dev-mode entry checks belong with #137.

### Aim a little further with a flick ([#133](https://github.com/eatduckart/ninchendogs/pull/133), `5d611fd`)

For each Fold6 cover, unfolded Fold6 and iPhone run, note the date, tab or installed mode, OS, browser and version, Settings channel and build, and the owner's words. Try each preview in a disposable guest after the pre-screen. The models in #129 and #133 have the same SHA-256 values. Record them with the Settings build in roster order.

1. `fa5817e7d785446a4f72e908539c125597c906b221ac9c01849823f3a4890160`
2. `b5bdd61990681ab0d59e2dd26c95cbdfb445a9de1d0aaf9f3a093dac00f59559`

- In separate fresh visits try the first throw from Care, Toy and the first drag. Note any pause when the view opens, the toy starts moving, or a throw waits for space. Repeat with a little room and with the room busy.
- Keep Widen and the usual timing. Use the same lift point once with a slow drag and again with a short quick flick. Try the centre, the side and a diagonal. Compare pickup alone in #129 with pickup plus a flick here. Does the change feel useful? Is a landing at the same spot or nearer clear?
- Pause at the end or turn back just before letting go. Check for precise aim. Cross a subject, tap a toy and then cancel a drag. Check toy and shadow together, no stray stroke, hint or throw. Try a second finger. Fold before lifting, then again after release.
- Start slowly through the first few pixels and then speed up. Try the same slow start with just a small slide at lift. Turn back before the toy leaves the floor. Compare with a flick after a hold. During a pause, let the finger shift slightly along the throw or to one side, then slide a little at lift. Does a resting hand keep its aim? Repeat with a small step back, a very slight shift at lift and a slower finish. Try again after holding still without moving at all.
- After a slow start, compare a short, quick finish with a slightly longer one. Does the distance change abruptly? Repeat after a hold with a slight wobble backwards. Try lifting with a tiny shift along the throw. Compare the same movement on both phones.
- Try a short turn and then flick the other way. Vary the pause between them. Try a quick lift while the view is starting to widen, then repeat it after the view settles.
- Try a quick drag with a gap in the middle, then one with a single movement at lift. A 60 px step over 60 ms without intermediate reports can give the exact point if only a short movement follows. Try a press and lift with no move in between. At the far edge, flick sideways tilted a little toward the wall and then into the room. Try a downward flick over the wall. Record whether each difference feels clear.
- Choose a different toy while waiting. The second choice can go ahead when the view allows it. Try the Toy button, keyboard, reduced motion and the steadier arc with ordinary play. Look for both subjects moving, breathing and blinking throughout. Record any approach toward an empty-looking spot, long wait, no-room line or interruption.

### Shorten the wait to save counted care before a quick reload ([#134](https://github.com/eatduckart/ninchendogs/pull/134), `dfa1086`)

No phone result yet. Use a disposable guest on a preview in each phone mode. Check that care and bond are still present after a quick reload. Record the build, channel, model hashes, date, OS and browser with each result.

### A different toy can still use the wide view ([#129](https://github.com/eatduckart/ninchendogs/pull/129), `a5207ab`)

For each Fold6 cover, Fold6 unfolded and iPhone run, record tab or installed mode, date, OS and browser version, Settings build id and channel, and notes in the owner's words. Use a disposable guest. No supported phone shape is expected to reach the extra wait. On the approved phone check, fold after a drag and choose a different toy from Care. Check one response per accepted request, the widening view, spacing, both subjects breathing and blinking, and how promptly the second toy responds. Repeat on button alone.

### Describe the optional nearer view for a toss ([#132](https://github.com/eatduckart/ninchendogs/pull/132), `11d52d1`)

None for this contract. The feature will carry its camera checks.

### B1 · Paper fill and darker letters in the room (G21 round 3) ([#131](https://github.com/eatduckart/ninchendogs/pull/131), `0843b8d`)

Proposed runs only. Record the actual build, date, OS and browser. Confirm the two model hashes against that build in roster order.

1. `fa5817e7d785446a4f72e908539c125597c906b221ac9c01849823f3a4890160`
2. `b5bdd61990681ab0d59e2dd26c95cbdfb445a9de1d0aaf9f3a093dac00f59559`

| Run (device, screen, mode) | Date | OS and browser | Build id & channel | Model hashes in roster order (builder) | Result | Notes |
|---|---|---|---|---|---|---|
| Fold6 cover, Chrome tab | — | — | 0.1.0 · 4a49a50 · preview | 1, 2 above | Not yet | Read the wordmark and try both symbols at large text. |
| Fold6 cover, installed | — | — | 0.1.0 · 4a49a50 · preview | 1, 2 above | Not yet | Check the paper inside the hand and the bottom safe area. |
| Fold6 unfolded, Chrome tab | — | — | 0.1.0 · 4a49a50 · preview | 1, 2 above | Not yet | Read the letters and gear across the window edge. |
| Fold6 unfolded, installed | — | — | 0.1.0 · 4a49a50 · preview | 1, 2 above | Not yet | Open Care, fold and return from a picker. |
| iPhone portrait, Safari tab | — | — | 0.1.0 · 4a49a50 · preview | 1, 2 above | Not yet | Check the gear at the top safe area and both accessible names. |
| iPhone portrait, Home Screen | — | — | 0.1.0 · 4a49a50 · preview | 1, 2 above | Not yet | Check the Care plate, lower inset, focus and return to play. |

### Settle with the player during a close visit ([#122](https://github.com/eatduckart/ninchendogs/pull/122), `a9afb42`)

- [ ] After G20 motion clears, use a disposable preview guest for each Fold6 cover, Fold6 unfolded and iPhone run, tab and installed. Record date, OS, browser, Settings version, channel and notes. The builder adds both model hashes in roster order.
- [ ] Compare ordinary play with the paired visit for each dog. Try a tap, Pet key, moving stroke, resting hand and lift. Include a hand near the back paws, the usual sit and one soft cue. Check that the dog wakes, gives room gently, finishes a pickup and goes back to its plans about 20 seconds after lift.
- [ ] In ordinary and reduced motion check breathing, blinking, both dogs together, a companion crossing the view, a new call or toss and Back. Keep the room selected until the phone answer.
- [ ] With the hand at a tucked paw let the companion start walking, look around and choose a rest. Tap or begin a stroke during a toy set-down. Until A97 lands the toy can settle without the play count or proud moment. Record the build and both results.

### Add a nearer choice for the toss view ([#130](https://github.com/eatduckart/ninchendogs/pull/130), `4d7074a`)

None for this contract. The fresh comparison will carry its phone checks.

### Daytime browser checks keep plain text only ([#128](https://github.com/eatduckart/ninchendogs/pull/128), `eaced05`)

None.

### The built game in real browser engines, every night ([#126](https://github.com/eatduckart/ninchendogs/pull/126), `a018d45`)

None.

### Pick up a loose toy by dragging ([#121](https://github.com/eatduckart/ninchendogs/pull/121), `8ce9741`)

For each Fold6 cover, Fold6 unfolded and iPhone run, record tab or installed mode, date, OS and browser version, Settings build id and channel, and notes in the owner's words. Use a disposable guest for the preview. Builder model hashes in roster order are `fa5817e7d785446a4f72e908539c125597c906b221ac9c01849823f3a4890160` and `b5bdd61990681ab0d59e2dd26c95cbdfb445a9de1d0aaf9f3a093dac00f59559`.

- First launch, under C27. In a fresh guest, watch whether the view and both subjects continue moving smoothly as the first throw starts. Try the drag and the Toy button in separate fresh visits. Record any pause on either and check the next throw separately. Also try a drag with little room and note any hesitation on the first launch or while the throw waits for space.
- On the usual button setting, choose Care, Toy, use a toy, then repeat with a keyboard. Check the view and landing and return of focus.
- When G24 is offered for the phone, try `drag`. Tap a loose toy, then drag it across a subject and release. Notice when it and its shadow leave, whether the wait is clear, and where it lands. Check for a single throw from the hand without petting or a hint.
- Put a finger down again, drag, then cancel or fold before release. Check the toy comes back without a throw. Try a fold after release and a nudge or a dog taking the toy while waiting. A held toy stays visible.
- Repeat with reduced motion and with steady timing and practice together. Check both subjects' spacing, blinking and breathing. Record any no-room line, visible nose movement toward an empty spot or hesitation at the first Care opening.

### The point chosen when a drag ends ([#127](https://github.com/eatduckart/ninchendogs/pull/127), `d54763c`)

No new row for comments alone. The G24 phone try keeps the first launch from Care and the first drag in separate fresh visits. The flick step adds slow and quick lifts at the same point.

### Individual food pieces in the bowl ([#125](https://github.com/eatduckart/ninchendogs/pull/125), `66687a0`)

- [ ] During the release pass, use a disposable guest in ordinary play. Record build, date, device, browser and tab or installed mode. Serve each food, check that the pieces appear at once and that fewer remain as the meal goes on. Reload and check the same choice.

### A robot player for the checks and the night ([#119](https://github.com/eatduckart/ninchendogs/pull/119), `a523b15`)

None.

### Keep the close view clear past a companion by the player ([#120](https://github.com/eatduckart/ninchendogs/pull/120), `0f5826c`)

Proposed owner checks only. Record the actual build, OS, browser and date for each run. Both model SHA-256 values below are from this branch in roster order. Recheck them against the tested build if it changes.

1. `fa5817e7d785446a4f72e908539c125597c906b221ac9c01849823f3a4890160`
2. `b5bdd61990681ab0d59e2dd26c95cbdfb445a9de1d0aaf9f3a093dac00f59559`

| Run (device, screen, mode) | Date | OS and browser | Build id & channel | Model hashes in roster order (builder) | Result | Notes |
|---|---|---|---|---|---|---|
| Fold6 cover, Chrome tab | — | — | 754b330 · PR preview | 1, 2 above | Not yet | After G20 pose and motion approval, check the eyes and muzzle on both sides of a turn. |
| Fold6 cover, installed | — | — | 754b330 · PR preview | 1, 2 above | Not yet | Wait for the companion to pass in front. Check the feet, face and caption stay clear. |
| Fold6 unfolded, Chrome tab | — | — | 754b330 · PR preview | 1, 2 above | Not yet | Check the angle on the rug and by the player with the companion in front. |
| Fold6 unfolded, installed | — | — | 754b330 · PR preview | 1, 2 above | Not yet | Fold and open again while close, then return to the room. |
| iPhone portrait, Safari tab | — | — | 754b330 · PR preview | 1, 2 above | Not yet | Check breathing, blinking and the coat outline at the closer distance. |
| iPhone portrait, Home Screen | — | — | 754b330 · PR preview | 1, 2 above | Not yet | Check the reduced-motion cut and the first toss after Back. |

### A per-toy question for the view ([#118](https://github.com/eatduckart/ninchendogs/pull/118), `e73a563`)

For each Fold6 cover, Fold6 unfolded and iPhone run, record tab or installed mode, date, OS and browser version, Settings build id and channel, and notes in the owner's words. Use a disposable guest for the preview. Builder model hashes in roster order are `fa5817e7d785446a4f72e908539c125597c906b221ac9c01849823f3a4890160` and `b5bdd61990681ab0d59e2dd26c95cbdfb445a9de1d0aaf9f3a093dac00f59559`.

- Check that Care, Toy still offers the same choices and a button throw completes in a fresh guest at default settings. The drag preview in this contract is the earlier version. Hold the pickup phone check for the next build.

### The merge audit reads the lists of the day ([#117](https://github.com/eatduckart/ninchendogs/pull/117), `7fd9e2c`)

None.

### B5 contract · A waiting drag ([#115](https://github.com/eatduckart/ninchendogs/pull/115), `2ebea8e`)

Proposed checks only. Record the build actually used. Model SHA-256 values in roster order.

1. `fa5817e7d785446a4f72e908539c125597c906b221ac9c01849823f3a4890160`
2. `b5bdd61990681ab0d59e2dd26c95cbdfb445a9de1d0aaf9f3a093dac00f59559`

| Run (device, screen, mode) | Date | OS and browser | Build id & channel | Model hashes in roster order (builder) | Result | Notes |
|---|---|---|---|---|---|---|
| Fold6 cover, Chrome tab | — | — | Version 0.1.0 · 1f46ded · preview | 1, 2 above | Not yet | Choose Toy with Care. |
| Fold6 cover, installed | — | — | Version 0.1.0 · 1f46ded · preview | 1, 2 above | Not yet | Reopen and try a second throw. |
| Fold6 unfolded, Chrome tab | — | — | Version 0.1.0 · 1f46ded · preview | 1, 2 above | Not yet | Check Toy by keyboard. |
| Fold6 unfolded, installed | — | — | Version 0.1.0 · 1f46ded · preview | 1, 2 above | Not yet | Check the view after unfolding. |
| iPhone portrait, Safari tab | — | — | Version 0.1.0 · 1f46ded · preview | 1, 2 above | Not yet | Check Care and the Toy picker. |
| iPhone portrait, Home Screen | — | — | Version 0.1.0 · 1f46ded · preview | 1, 2 above | Not yet | Reopen and check both actors. |

### Working rules for the Dec 24 and Jan 3 releases ([#106](https://github.com/eatduckart/ninchendogs/pull/106), `5941eae`)

None.

### A separate wording choice for January ([#109](https://github.com/eatduckart/ninchendogs/pull/109), `301ea91`)

For each Fold6 cover, Fold6 unfolded and iPhone run, record tab or installed mode, date, OS and browser version, Settings build id and channel, and notes in the owner's words. Use a disposable guest for the preview. Builder model hashes in roster order are `fa5817e7d785446a4f72e908539c125597c906b221ac9c01849823f3a4890160` and `b5bdd61990681ab0d59e2dd26c95cbdfb445a9de1d0aaf9f3a093dac00f59559`.

- In dev Gates, check that Caption wording opens on Current wording. Select More varied wording, reload and check the selection is remembered locally. Restore Current wording. The contract alone keeps the room's existing captions for both choices.
- After text approval, check word wrapping, the live region, care responses and repeated play in the separate feature build.

### Getting the home back on screen ([#107](https://github.com/eatduckart/ninchendogs/pull/107), `7e2eef3`)

- [ ] Fold6: open the game on the cover screen and unfold it while it is loading. The home fills the screen and nothing looks stretched.
- [ ] Fold6 and iPhone: keep the game open in the background for a long time while using other apps, then return. Both dogs are there, either at once or after a short loading view.
- [ ] On a weak mobile connection, first visit: the loading bar keeps moving and the home opens without Try again.

### A quick Escape in Care ([#112](https://github.com/eatduckart/ninchendogs/pull/112), `eddf220`)

None.

### Opening hello and turning round ([#111](https://github.com/eatduckart/ninchendogs/pull/111), `9c0c9ae`)

- Open the game ten times: both dogs come over and greet each time.
- Open the game and toss a ball straight away: both dogs say hello first, then one goes for the ball.
- Watch for two minutes without touching anything: a dog with clear floor round it does not stand with its back to you for long.

### Let the review loop's script find all waiting work, and wait for it ([#103](https://github.com/eatduckart/ninchendogs/pull/103), `eb6ea9b`)

No phone step.

### B5 · Drag from a floor toy ([#113](https://github.com/eatduckart/ninchendogs/pull/113), `7a45ee3`)

Proposed owner checks only. Record the actual build, OS, browser and date for each run. Both model SHA-256 values below are from this branch in roster order. Recheck them against the tested build if it changes.

1. `fa5817e7d785446a4f72e908539c125597c906b221ac9c01849823f3a4890160`
2. `b5bdd61990681ab0d59e2dd26c95cbdfb445a9de1d0aaf9f3a093dac00f59559`

| Run (device, screen, mode) | Date | OS and browser | Build id & channel | Model hashes in roster order (builder) | Result | Notes |
|---|---|---|---|---|---|---|
| Fold6 cover, Chrome tab | — | — | 0.1.0 · 0441c4d, PR 113 preview | 1, 2 above | Not yet | After G24, drag from a loose toy, across a dog and into open floor. Check the flight and the clear landing. |
| Fold6 cover, installed | — | — | 0.1.0 · 0441c4d, PR 113 preview | 1, 2 above | Not yet | Switch apps while dragging, then return. Check the toy stays down and the room view returns. |
| Fold6 unfolded, Chrome tab | — | — | 0.1.0 · 0441c4d, PR 113 preview | 1, 2 above | Not yet | Choose Toy with the keyboard. Repeat with a drag near the side of the room. |
| Fold6 unfolded, installed | — | — | 0.1.0 · 0441c4d, PR 113 preview | 1, 2 above | Not yet | Unfold during the drag. Check that the view returns with no throw. |
| iPhone portrait, Safari tab | — | — | 0.1.0 · 0441c4d, PR 113 preview | 1, 2 above | Not yet | Tap the toy, then drag it past the same place. Check the difference with reduced motion on. |
| iPhone portrait, Home Screen | — | — | 0.1.0 · 0441c4d, PR 113 preview | 1, 2 above | Not yet | Try both toys and timings. Check a touch near a foot and the basket edge. Check hints and the install card wait. |

### Study a larger woven mat for both standing poses ([#110](https://github.com/eatduckart/ninchendogs/pull/110), `09c7309`)

For each run on Fold6 cover, Fold6 unfolded and iPhone in browser and installed modes, record date, OS, browser version, build id, channel and notes. The builder supplies both model hashes.

- [ ] On the review page once cleared, compare the woven edge around each standing pose. Record whether the size gives enough space.
- [ ] In the usual home, confirm the regular rug and seasonal settings remain. This study supplies no new placement.

### Ease the camera into a steady view for a toss ([#91](https://github.com/eatduckart/ninchendogs/pull/91), `f07c42b`)

For each of the six runs (Fold6 cover and unfolded, and iPhone, each in the browser and installed), record date, OS, browser version, build id, channel and notes. The builder supplies both model hashes for that build.

- [ ] Choose a toy as the view comes nearer. The camera should ease out, keep both dogs in frame and settle for the toss.
- [ ] Repeat with reduced motion and check that the view stays still.

### Let fetch learn through play and time a toss by its arc ([#66](https://github.com/eatduckart/ninchendogs/pull/66), `2df8729`)

For each Fold6 cover and unfolded run and iPhone portrait run, tab and installed, record date, OS, browser, version label, channel and notes. The builder adds both model hashes for the recorded build. Only try new options after the earlier G24 review.

- [ ] With usual play and timing, toss from Care. Both dogs stay in view through landing and the game responds to each request.
- [ ] Try the accepted timing in a separate visit. Toss near and far and check the path, pickup and camera on a phone.
- [ ] With the accepted practice option, play and give care, then come back for another visit. Check that play feels natural and remains free of levels, counts or comparisons. Both endings are possible, with no requirement to see a particular one in a short visit.

### Keep counted care through a quick return ([#94](https://github.com/eatduckart/ninchendogs/pull/94), `1b2cd12`)

Use a disposable preview guest for each run. Record Fold6 cover, Fold6 unfolded or iPhone, tab or installed, date, OS, browser version, Settings build id, channel and notes. The builder adds both model hashes in roster order.

- [ ] Count one stroke, reload promptly and compare the count in a saved copy. Repeat for a completed meal and drink, then reopen again. Each count remains.
- [ ] Try the sandbox in that preview, reset only the sandbox and reopen. The guest counts remain. Leave real progress alone.
- [ ] In a longer petting visit, compare responsiveness, temperature and battery use with the usual guest session. Reopen and compare counted care.
- [ ] Where device storage takes time to open, count two strokes during that wait. After it settles, reopen promptly and check that both were added to the earlier count.
- [ ] In a disposable preview profile only, if a new guest is already open in another tab, count a stroke in the first tab during Try again. Check that the first tab offers its separate copy and the new guest's counts stay unchanged after reload.

### B2 part 1 · A closer view in the room ([#83](https://github.com/eatduckart/ninchendogs/pull/83), `d73249c`)

Proposed owner checks only. Record the actual build, OS, browser and date for each run. Both model SHA-256 values below are from this branch in roster order. Recheck them against the tested build if it changes.

1. `fa5817e7d785446a4f72e908539c125597c906b221ac9c01849823f3a4890160`
2. `b5bdd61990681ab0d59e2dd26c95cbdfb445a9de1d0aaf9f3a093dac00f59559`

| Run (device, screen, mode) | Date | OS and browser | Build id & channel | Model hashes in roster order (builder) | Result | Notes |
|---|---|---|---|---|---|---|
| Fold6 cover, Chrome tab | — | — | 3f4bd22 · preview | 1, 2 above | Not yet | After G20 pose and motion approval, check the eyes and muzzle on both sides of a turn. |
| Fold6 cover, installed | — | — | 3f4bd22 · preview | 1, 2 above | Not yet | Check the space between the safe areas, face and caption. |
| Fold6 unfolded, Chrome tab | — | — | 3f4bd22 · preview | 1, 2 above | Not yet | Check the angle from the sofa and the rug. |
| Fold6 unfolded, installed | — | — | 3f4bd22 · preview | 1, 2 above | Not yet | Fold and open again while close, then return to the room. |
| iPhone portrait, Safari tab | — | — | 3f4bd22 · preview | 1, 2 above | Not yet | Check breathing, blinking and the coat outline at the closer distance. |
| iPhone portrait, Home Screen | — | — | 3f4bd22 · preview | 1, 2 above | Not yet | Check the reduced-motion cut and the first toss after Back. |

### One tap for the Dec 24 set ([#105](https://github.com/eatduckart/ninchendogs/pull/105), `06162b1`)

- [ ] With dev mode on, open Dev, then Gates, and tap "Try the Dec 24 set". The game reloads once, and the Gates tab then says the device is set to the Dec 24 set.
- [ ] Tap "Back to today". The game reloads once, and the Gates tab then says the device is set to today's game.

### G26 evening and night by lamplight ([#108](https://github.com/eatduckart/ninchendogs/pull/108), `5371f4c`)

For each Fold6 cover, Fold6 unfolded and iPhone run, record tab or installed mode, date, OS and browser version, Settings build id and channel, and notes in the owner's words. Use a disposable guest for the preview. Builder model hashes in roster order are `fa5817e7d785446a4f72e908539c125597c906b221ac9c01849823f3a4890160` and `b5bdd61990681ab0d59e2dd26c95cbdfb445a9de1d0aaf9f3a093dac00f59559`.

- After the still and motion reviews, check 19:00 and 23:00 with the lamp choice and pocket park. In both follow and reduced-motion views check both sets of eyes, coat markings and a separate shadow under each dog. Watch for warm falloff at the arch and a soft pool on the floor.
- Toggle Keep daytime on and off. Check that the room settles gently in both directions, the controls stay readable and the shadows follow on the rug and sofa. Compare frame pacing, heat and battery with ordinary local time at midday and at night. After the combined motion check, watch the bird approach and perch against the garden in lamplight. Return to the ordinary settings.

### Preview channels tidy themselves ([#104](https://github.com/eatduckart/ninchendogs/pull/104), `8bba6fe`)

None.

### Gradual room light with the pocket park (G26 motion) ([#99](https://github.com/eatduckart/ninchendogs/pull/99), `7e944ff`)

- After G26 motion approval, select Follow local time and Pocket park in the Gates tab, open a fresh guest visit during the local day or evening and check the room and both dogs' familiar care response. Toggle Keep daytime in Settings, return to the clock choice, and observe that both show normal breathing and blinking.
- Record the build label, channel, model hashes and device/mode notes on each of the six required runs. The side lamps and garden visitor are separate choices.

### Name the care a player starts on each step ([#101](https://github.com/eatduckart/ninchendogs/pull/101), `45dd67b`)

No device action for an optional field. The wallet checks follow with A10.

### Check each piece against the available floor ([#98](https://github.com/eatduckart/ninchendogs/pull/98), `1660500`)

- [ ] Use disposable preview guests. For each Fold6 cover, Fold6 unfolded and iPhone run, tab and installed, record date, OS, browser, channel, Settings version and notes. The builder adds the two model hashes in roster order.
- [ ] Compare the original room with arranging off and on, with no arrangement supplied. Check both at home, including breathing and blinking with reduced motion. Try a call, both bowls, a toss and returning after a reload. Nothing moves on its own because the switch changed.
- [ ] Once the separate editor is ready, check the unavailable original destinations and the plain explanation when no cell fits. Both the old and new spots must be clear. Each purchased copy stays available.

### Define the second save shape for the home ([#97](https://github.com/eatduckart/ninchendogs/pull/97), `9e82878`)

No new device action for types. Progress and export checks belong to the save implementation.

### A little serving pour ([#73](https://github.com/eatduckart/ninchendogs/pull/73), `0953e54`)

- After the G25 shape and motion choices, serve each of the four foods while both dogs are comfortably clear of the bowl and observe the short container motion, soft shadow and portion placement where space permits.
- Serve with a dog near the bowl and under reduced motion. The meal appears at once. If one approaches part-way through a pour, the served bowl appears immediately and every portion and container clears the dog's space.
- Check both dogs' normal care response and the same room controls. Record build label, channel, model hashes and device/mode notes for all six runs in the existing format.

### Measure the invitation when it is in place ([#95](https://github.com/eatduckart/ninchendogs/pull/95), `3317bc2`)

No new device step. The change covers the local invitation check only.

### Let the view share the floor plan for a visit ([#96](https://github.com/eatduckart/ninchendogs/pull/96), `e6eba37`)

Keep the existing phone runs. G15 covers the new floor plans in the feature trials.

### Define the movable pieces on a floor plan ([#93](https://github.com/eatduckart/ninchendogs/pull/93), `d774d15`)

No new device step. The player controls have their own G14 and G15 rows.

### Define shared ids for the five room pieces ([#92](https://github.com/eatduckart/ninchendogs/pull/92), `30ccff5`)

No additional device step for ids. G14 and G15 have separate phone checks.

### Account for bed positions on a floor plan ([#90](https://github.com/eatduckart/ninchendogs/pull/90), `93a3101`)

No additional device row for the type change. Arranging has its own G15 pass.

### Small wall lamps ([#87](https://github.com/eatduckart/ninchendogs/pull/87), `31f0161`)

- Compare the three room-light options at 19:00 and 23:00 on the owner's phones.
  Check the whole-floor camera for both fixtures and the near camera for both dogs,
  their faces, coats and floor shadows. Check the light remains soft and warm.
- Toggle Keep daytime on and off with the lamp choice. The wall light eases off/on
  with the room's original clock profile. Confirm no care, greeting or movement change.
- Record build label, channel, both locked model hashes, device/mode notes and any
  performance observation in the existing checklist format.

### B4 contract · A stroke in the close view ([#88](https://github.com/eatduckart/ninchendogs/pull/88), `78a692b`)

Proposed owner checks only. Record the actual build, OS, browser and date for each run. Both model SHA-256 values below are from this branch in roster order. Recheck them against the tested build if it changes.

1. `fa5817e7d785446a4f72e908539c125597c906b221ac9c01849823f3a4890160`
2. `b5bdd61990681ab0d59e2dd26c95cbdfb445a9de1d0aaf9f3a093dac00f59559`

| Run (device, screen, mode) | Date | OS and browser | Build id & channel | Model hashes in roster order (builder) | Result | Notes |
|---|---|---|---|---|---|---|
| Fold6 cover, Chrome tab | — | — | Version 0.1.0 · 85282ee · preview | 1, 2 above | Not yet | Check that ordinary touch and Care still work. |
| Fold6 cover, installed | — | — | Version 0.1.0 · 85282ee · preview | 1, 2 above | Not yet | Check a stroke after reopening. |
| Fold6 unfolded, Chrome tab | — | — | Version 0.1.0 · 85282ee · preview | 1, 2 above | Not yet | Check that unfolding keeps the usual room view. |
| Fold6 unfolded, installed | — | — | Version 0.1.0 · 85282ee · preview | 1, 2 above | Not yet | Check the Toy button and an ordinary stroke. |
| iPhone portrait, Safari tab | — | — | Version 0.1.0 · 85282ee · preview | 1, 2 above | Not yet | Check tap and hold in the ordinary room. |
| iPhone portrait, Home Screen | — | — | Version 0.1.0 · 85282ee · preview | 1, 2 above | Not yet | Check breathing and blinking on reopen. |

### Describe roles in shared test reports ([#86](https://github.com/eatduckart/ninchendogs/pull/86), `aa2787a`)

No new phone step for test wording.

### C4b contract: Reserve the side lamp lighting choice ([#85](https://github.com/eatduckart/ninchendogs/pull/85), `0b78bec`)

- Once C4b reaches its own gate, the existing daytime and local-clock choices are compared to the new side-lamp choice. Check Keep daytime under either local clock choice. No owner acceptance is sought on this contract alone.

### Read room dimensions and bed reach from the layout ([#84](https://github.com/eatduckart/ninchendogs/pull/84), `6f85325`)

No new device step for this contract. The two room sizes have their own G15 review before the phone pass.

### Keep a counted play through a quick reload ([#82](https://github.com/eatduckart/ninchendogs/pull/82), `6c8befd`)

For each Fold6 cover, unfolded or iPhone run, tab and installed, record the date, OS, browser version, build id and channel, and notes. The builder adds the two model hashes.

- [ ] In a disposable preview guest, let a game of fetch finish. Save a copy and immediately reload. Save another copy. Check both copies privately for the same or higher play tally. Repeat after letting the write finish. Leave real profiles untouched.

### A quiet garden visitor ([#77](https://github.com/eatduckart/ninchendogs/pull/77), `a7cc0bf`)

- With the G26 look and visitor choice enabled, play ordinarily for several minutes
  with the room clear. A visit is optional; if one occurs, check its sideways arrival,
  grounded perch and sideways departure. Confirm no sound, caption or dog response.
- Check the first minute, toss, reduced motion, roster change and covered or out-of-shot
  window stay quiet. Confirm both dogs retain their usual faces, poses and shadows.
- Record build label, channel, both locked model hashes, device/mode notes and any
  frame-rate observation in the existing checklist format.

### Give each opening toy its own clear place by the basket ([#79](https://github.com/eatduckart/ninchendogs/pull/79), `ce35394`)

No separate phone action for the development roster.

### Carry a water level for the Care control ([#78](https://github.com/eatduckart/ninchendogs/pull/78), `14e92aa`)

No new device action for the contract. The focus description goes with the feature after G23 review.

### B2 prerequisite · Lids ease open on a still clock ([#72](https://github.com/eatduckart/ninchendogs/pull/72), `0fd88ca`)

Proposed owner checks only. Record the actual build, OS, browser and date for each run. Both model SHA-256 values below are main's locked models in roster order. Recheck them against the tested build if it changes.

1. `fa5817e7d785446a4f72e908539c125597c906b221ac9c01849823f3a4890160`
2. `b5bdd61990681ab0d59e2dd26c95cbdfb445a9de1d0aaf9f3a093dac00f59559`

| Run (device, screen, mode) | Date | OS and browser | Build id & channel | Model hashes in roster order (builder) | Result | Notes |
|---|---|---|---|---|---|---|
| Fold6 cover, Chrome tab | — | — | 0.1.0 · 50f1c5a · preview | 1, 2 above | Not yet | Observe a standing blink in ordinary play. |
| Fold6 cover, installed | — | — | 0.1.0 · 50f1c5a · preview | 1, 2 above | Not yet | Check breathing on return from the home screen. |
| Fold6 unfolded, Chrome tab | — | — | 0.1.0 · 50f1c5a · preview | 1, 2 above | Not yet | Check both dogs while the camera settles. |
| Fold6 unfolded, installed | — | — | 0.1.0 · 50f1c5a · preview | 1, 2 above | Not yet | Fold and unfold, then check blinking. |
| iPhone portrait, Safari tab | — | — | 0.1.0 · 50f1c5a · preview | 1, 2 above | Not yet | Check breathing and blinking with reduced motion. |
| iPhone portrait, Home Screen | — | — | 0.1.0 · 50f1c5a · preview | 1, 2 above | Not yet | Check both faces after returning to the app. |

### Three gardens behind the window ([#74](https://github.com/eatduckart/ninchendogs/pull/74), `85f0068`)

- Each of the six runs uses the accepted G26 garden at 13:00 and 23:00. Check the window view as the room follows the dogs, in the whole-floor view, with larger controls open, and in reduced motion. Check both dogs' faces, coats and own floor shadows, the view through the arch and the existing controls.
- Turn Keep daytime on and off with the local-clock choice. Confirm the garden and room return to the ordinary daytime view, with no care or greeting change.
- Record build label, channel, both locked model hashes, the device/mode notes and any frame-rate observation in the existing checklist format.

### Define an optional drinking pace in each pack ([#75](https://github.com/eatduckart/ninchendogs/pull/75), `0319e55`)

No separate device action for this contract. The bowl and glance need the G23 review before the phone run.

### Ease the camera toward the whole floor on a landscape toss ([#71](https://github.com/eatduckart/ninchendogs/pull/71), `f5a919f`)

No change to the six must-pass portrait and unfolded runs. On a landscape window, try a toss while the view is sliding sideways, then from the opposite side. The camera should widen in one easy move and settle for the toss.

### Measure the space each pack needs on the floor ([#67](https://github.com/eatduckart/ninchendogs/pull/67), `cc7d5b6`)

No separate device action for this contract. The feature will need G22 review before a phone run.

### The four food shapes ([#70](https://github.com/eatduckart/ninchendogs/pull/70), `258cf73`)

- With the accepted G25 look on each of the six device and mode runs, use Care > Food for each of the four choices. Check the food shape, gentle approach and the bowl in the usual near and whole-floor views, then watch the portion finish as the meal is enjoyed.
- Check both dogs, signs of life, the usual Care controls, and the same serving response in reduced motion. Note any visual or frame-rate change.
- Record build label, channel, both model hashes and device/mode notes in the existing checklist format.

### The room through the day ([#68](https://github.com/eatduckart/ninchendogs/pull/68), `6d62dcd`)

- On each device/mode run with the accepted G26 choice, check the room at 08:00, 13:00, 19:00 and 23:00 in the near and whole-floor views. Check both dogs, clear faces, coat, floor shadows and Care/Settings controls, including reduced motion.
- Turn Keep daytime on and off in Settings. Observe the calm light change, then return to the room after a reload. The time does not affect greeting or care.
- Record build label, channel, both model hashes and the six device/mode results in the existing checklist format. The fixed-hour query is for dev-mode review only.

### C1 Wardrobe direction studies ([#64](https://github.com/eatduckart/ninchendogs/pull/64), `4d98c3c`)

No new phone run for this page-only item. After G27 selection, check the fitted wearable from near, far and the close view, the ear positions and movement, seasonal choice, manual choice and natural coat. Record the build id, channel, both model hashes and the six device/mode results before device acceptance.

### Shared daylight preference and view seam ([#65](https://github.com/eatduckart/ninchendogs/pull/65), `3549de5`)

No new phone step for the contract. The C4a feature supplies the lighting rows.

### Runtime asset lock ([#62](https://github.com/eatduckart/ninchendogs/pull/62), `7e49f3e`)

No additional interaction for F5. For each of the six runs record device and screen, mode, date, OS, browser version, build label, channel and observations. The builder matches the model hashes in roster order. For preview `18e7fbb` they are `fa5817e7d785446a4f72e908539c125597c906b221ac9c01849823f3a4890160` and `b5bdd61990681ab0d59e2dd26c95cbdfb445a9de1d0aaf9f3a093dac00f59559`. Use the existing opening and offline checks to confirm the complete room and both dogs load together.

### Oak across the room and a steady window sill ([#61](https://github.com/eatduckart/ninchendogs/pull/61), `6407cb7`)

In each of the six runs, record the device, mode, date, OS and browser version, Settings build and channel, and notes. Builder to match both model hashes in roster order. Preview `133d05c` has `fa5817e7d785446a4f72e908539c125597c906b221ac9c01849823f3a4890160` and `b5bdd61990681ab0d59e2dd26c95cbdfb445a9de1d0aaf9f3a093dac00f59559`.

- [ ] Look past the rug to the beds and right wall. Follow the boards forwards. The grain and staggered ends continue in both directions.
- [ ] With motion on, choose Care then Toy. Watch the window sill and both upright joins as the room widens. Close the picker and Care and watch as the view comes nearer. The wood stays steady. Repeat at the cover and unfolded widths where available.

### B1 · Scene controls, G21 ([#63](https://github.com/eatduckart/ninchendogs/pull/63), `4dafb0a`)

Proposed owner checks only. Record the actual build, OS, browser and date for each run. Both model SHA-256 values below are from this branch in roster order. Recheck them against the tested build if it changes.

1. `fa5817e7d785446a4f72e908539c125597c906b221ac9c01849823f3a4890160`
2. `b5bdd61990681ab0d59e2dd26c95cbdfb445a9de1d0aaf9f3a093dac00f59559`

| Run (device, screen, mode) | Date | OS and browser | Build id & channel | Model hashes in roster order (builder) | Result | Notes |
|---|---|---|---|---|---|---|
| Fold6 cover, Chrome tab | — | — | 0.1.0 · 782b889 · preview | 1, 2 above | Not yet | Check the hand, hint and drawer at large text. |
| Fold6 cover, installed | — | — | 0.1.0 · 782b889 · preview | 1, 2 above | Not yet | Check the bottom inset and tapping the hand. |
| Fold6 unfolded, Chrome tab | — | — | 0.1.0 · 782b889 · preview | 1, 2 above | Not yet | Compare the wordmark over the window and check Settings. |
| Fold6 unfolded, installed | — | — | 0.1.0 · 782b889 · preview | 1, 2 above | Not yet | Open Care, unfold and return from a picker. |
| iPhone portrait, Safari tab | — | — | 0.1.0 · 782b889 · preview | 1, 2 above | Not yet | Check the top safe area, the hint and accessible names. |
| iPhone portrait, Home Screen | — | — | 0.1.0 · 782b889 · preview | 1, 2 above | Not yet | Check focus return, lower safe area and reduced transparency. |

### Release switches and shared options ([#60](https://github.com/eatduckart/ninchendogs/pull/60), `180c0f1`)

No new acceptance row. During the next six runs, record the screen, mode, date, OS, browser, Settings version and channel with the result and notes. The builder adds both model hashes for that build. Check ordinary play with dev mode off. For an approved comparison only, use the key and option on its review page, reload, then use every default and turn dev mode off again.

### Guest play on live and preview ([#59](https://github.com/eatduckart/ninchendogs/pull/59), `4c05e66`)

For each of the six runs, record the screen and mode, date, OS and browser versions, Settings version and channel, result and notes. The builder adds both model hashes for that build in roster order. For preview `09db1f5` the matched SHA-256 values are `fa5817e7d785446a4f72e908539c125597c906b221ac9c01849823f3a4890160` and `b5bdd61990681ab0d59e2dd26c95cbdfb445a9de1d0aaf9f3a093dac00f59559`. Use a fresh guest preview profile for file checks. Keep hosted Google sign-in and online removal on hold.

Its replacement rows are applied above: the guest check under "Signs of life, blink and gaze" (two rows) and the enlarged-text check under "Accessibility" (one row).

### A shared reason for guest play ([#58](https://github.com/eatduckart/ninchendogs/pull/58), `1facdb8`)

No steps change with this type. F2 supplies the replacement rows.

### One verified bundle for each site ([#57](https://github.com/eatduckart/ninchendogs/pull/57), `aa65744`)

Keep the existing update row. For each run, record the screen and mode, date, OS and browser versions, Settings build and channel, result and notes. The builder adds both model hashes. In a fresh preview profile, note whether Refresh was the first interaction, whether music was on and whether another tab was open. If another update is available, try it after Care. Record whether the selected tab alone refreshed and progress stayed whole.

## Results

All six must-pass configurations below remain **not yet run** until the owner reports real-device
results. Record build id, channel and both model hashes for every run (newest runs added at the
top if repeated for a release candidate).

| Run (device, screen, mode) | Date | OS and browser | Build id & channel | Model hashes in roster order (builder) | Result | Notes |
|---|---|---|---|---|---|---|
| Fold6 cover · Chrome tab | | | | | Not yet run | |
| Fold6 cover · Installed app | | | | | Not yet run | |
| Fold6 unfolded · Chrome tab | | | | | Not yet run | |
| Fold6 unfolded · Installed app | | | | | Not yet run | |
| iPhone · Safari tab | | | | | Not yet run | |
| iPhone · Home Screen app | | | | | Not yet run | |
