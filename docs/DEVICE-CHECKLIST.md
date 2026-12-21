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

- [ ] On a fresh guest preview, watch for 90 seconds before starting care. Both dogs
      breathe and blink at their own pace. Watching them play brings no sign-in offer.
      If one dog stands in front of the other, note how long it lasts and whether
      both are easy to follow as they move.
      Give one slow stroke and wait. The offer still stays away. Serve a meal, then
      let the first bite and hints pass. In Safari, choose “Got it” on the Home Screen
      tip if it appears. After three quiet seconds the room makes space for the
      invitation. Both dogs stay visible as it appears. Choose only “Later”
      and reopen. The offer stays away. Use a fresh preview profile if
      you need to repeat this once-per-device check at larger text.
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
- [ ] At up to 200% text, Care, Food, Toy, Settings and the one-time invitation fit
      with the address bar and a caption showing. Every visible action is reachable.
      The invitation can wait through a throw. An open drawer or notice can set the
      invitation or install tip aside. Check that it returns when there is room.
      Move focus through Pet and Call for both dogs. The focused pair stays clear of
      the invitation and both dogs stay in view. Choose only “Later” during the hold.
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

Proposed owner checks only. Record the actual build, OS, browser and date for each run. Both model SHA-256 values below are from this branch in roster order. Recheck them against the tested build if it changes.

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
