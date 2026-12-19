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
      models are ready. If loading is interrupted, the calm retry view keeps both dogs together
      off screen. Reconnect and choose Try again. Both dogs appear together.
      A first visit fully offline needs a connection to get the app itself.
- [ ] Both dogs look right: no stiff starting pose, nothing stretched or twisted, eyes and
      coats present; Loki stands at about three quarters of Remy's height.

## Signs of life, blink and gaze

- [ ] Left alone for a minute, both dogs keep breathing and blinking, not in step with each
      other.
- [ ] Blinks look soft and natural at room distance and closer (no harsh line, no lid pushing
      forward in side views, no stuck half-blink, and eyes never stay open unnaturally long).
- [ ] Gaze stays lively and level: dogs keep their faces up toward the room when sitting,
      begging or watching, follow a tossed toy through its roll and flight, look ahead while
      walking, and never sit turned away with half-closed eyes.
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
- [ ] Folding or unfolding mid-touch leaves no stuck touch and loses nothing.
- [ ] Folding or unfolding while the camera is widening for a toy choice or while a toy is in
      flight settles calmly on the whole floor of the new screen shape, keeping both dogs on
      screen and leaving nothing stuck.

## Touch

- [ ] Stroking a dog to pet it feels responsive; slow strokes feel best.
- [ ] Slide-on stroke: starting a touch on the floor just beside a dog and sliding onto the
      dog begins petting smoothly (one stroke, no accidental tap, clean end on lift).
- [ ] Tapping a dog opens nothing over the scene: the dog notices and brightens, a dog
      curled on the sofa too (a napping dog begins a gentle wake). Tapping the floor or a bowl
      invites the dogs over.
- [ ] Settings, Wardrobe: each dog's outfit choice changes what that dog wears at once, and
      "Follow the seasons" goes back to the seasonal default.
- [ ] A long press never selects text or opens a menu; a double tap never zooms.
- [ ] Every button is easy to hit with a thumb.
- [ ] A stroke that starts near the screen edge does not go back a page.

## Care

- [ ] Care opens Food, Water, Toy and Call, and each does what it says. Food and Toy show
      their choices in one row at default text size, with Back first. At enlarged text size
      choices can wrap so every label and button fits. **Both dogs stay fully visible above the drawer and
      caption** with Care open and with Food or Toy open (including on the narrow Fold6 cover
      screen).
- [ ] The camera (tuned Follow with `widen` toss view, decided at G2 on 2026-12-17 and
      2026-12-19) keeps both dogs in view wherever they go, with no part of a dog past the
      screen's edge and their feet clear of the Care button. Settled, the dogs sit low, just
      above the Care button, with little bare floor below them. Choosing a toy eases the view
      out smoothly to the whole floor, waits calmly until the camera is still before tossing,
      holds the whole floor during flight (check on 120 Hz screens too), and glides back in
      after play. With reduced motion on it holds one still framing of the whole floor and
      never moves by itself.
- [ ] Captions read in the third person and gently; nothing is written as a dog.
- [ ] Wants read warmly ("ready for a snack"); nothing is red, draining, or a "last fed"
      time.
- [ ] Each dog's reactions feel like them.

## Sound

- [ ] Sound starts on the first tap, not before; nothing barks on launch.
- [ ] The three sound switches (**Sound effects**, **Dog sounds**, and **Music**) each turn on
      and off independently, alongside the volume slider; levels stay quiet and gentle.
- [ ] iPhone: note what plays with the ringer switch on silent.
- [ ] Lock, switch apps and return: no doubled music, no missing sound.
- [ ] Each time-of-day track loops at least three times with no harsh seam and no voices.

## Saves and offline

- [ ] Care for the dogs, close the app completely right afterward, and reopen: everything is
      still there (nothing lost from an in-memory write).
- [ ] After one online visit, turn on airplane mode, close the app completely, and restart it
      offline: the installed app opens, both dogs load together (never one dog alone), care
      works, and progress is kept across another offline restart.
- [ ] In a disposable guest profile, use “Save a copy” in Settings to download a file (or
      share it on iPhone) both online and offline. Make another care choice, then “Load a
      copy” with the earlier file. The newer choice stays.
- [ ] Progress made on a preview link never appears on the live site.

## Sign-in and sync (blocked — owner hold)

**Blocked until the owner clears the hosted sign-in hold** (checking CI service-account roles)
and the account-isolation fixes are merged. Guest play, offline care and accessibility above
can run during the hold.

Once the owner clears the hold:
- Test Google return and cross-device sync using a **separate test Google account** (never a
  family member's real progress). Installed-app redirect requires the first-party host
  (`ninchendogs.com`), not a preview channel.
- **Removal checks stay on disposable local emulator accounts only** — never run account or
  online-copy removal checks against a real Google account.

- [ ] *(Blocked — hold)* In a browser tab, Google sign-in completes with the test account and
      returns cleanly to the game.
- [ ] *(Blocked — hold)* In the installed app on the first-party host, Google sign-in
      completes with the test account. Note exactly what happens, step by step, especially on
      the iPhone.
- [ ] *(Blocked — hold)* After signing in with the test account, the same progress shows on a
      desktop browser signed in to that same test account.
- [ ] *(Blocked — hold)* Signing out and back in loses nothing, no "which save?" question
      appears, and another test account in the same browser never receives the first account's
      progress.

## Updates

- [ ] After a new release, an "update ready" prompt appears, nothing reloads in the middle
      of play, and refreshing keeps the latest care changes.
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

- [ ] VoiceOver (iPhone) or TalkBack (Fold6): every button has a name, captions and Settings
      account updates are read out, and no dog is announced as disabled, unavailable or missing.
- [ ] Enlarged text (larger system text size / up to 200%): Care, Food, Toy, Settings and the
      one-time sign-in offer still fit cleanly; opening Care or Food never covers the sign-in
      offer's "Sign in" or "Later" buttons, and every visible button is reachable.

## Loki on the real screen

- [ ] Walk the red-flag checklist (`docs/LOKI.md` section 8) on the phone itself: face, pose,
      motion, sound and words. Anything that feels wrong stops the release, even when every
      check passed.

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
