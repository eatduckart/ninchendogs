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

Copy the block below into the results table at the end for every device and mode. Take the
build from the version label in Settings and the model hashes from dev mode's Build tab.

- Date; device and OS version; browser and version; mode (tab or installed); screen (cover,
  unfolded, iPhone)
- Build (version label) and channel (preview link or live)
- What you saw, in your own words, including anything that felt off

Test on a **preview link** whenever possible: previews keep their own save, so the real one
is never touched. For anything that resets or edits progress, use dev mode (its tools work on
a separate sandbox save) or a fresh browser profile. Never reset real progress.

## Install and launch

- [ ] The link opens and the game looks right before installing.
- [ ] iPhone: Share, then Add to Home Screen, works, and the in-game help explains it.
- [ ] Fold6: installing from Chrome works.
- [ ] The installed app opens full screen without browser bars, with the right icon.
- [ ] Opening it again from the icon carries on where you left off.

## Loading and both dogs

- [ ] The first load shows a calm "getting things ready" view with progress, then both dogs
      together.
- [ ] With airplane mode on for a very first load: a calm retry view appears (never one dog
      alone), and Retry works once back online.
- [ ] Both dogs look right: no stiff starting pose, nothing stretched or twisted, eyes and
      coats present; Loki stands at about three quarters of Remy's height.

## Signs of life

- [ ] Left alone for a minute, both dogs keep breathing and blinking, not in step with each
      other.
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

## Touch

- [ ] Stroking a dog to pet it feels responsive; slow strokes feel best.
- [ ] Tapping a dog opens nothing over the scene: the dog notices and brightens, a dog
      curled on the sofa too. Tapping the floor or a bowl invites the dogs over.
- [ ] Settings, Wardrobe: each dog's outfit choice changes what that dog wears at once, and
      "Follow the seasons" goes back to the seasonal default.
- [ ] A long press never selects text or opens a menu; a double tap never zooms.
- [ ] Every button is easy to hit with a thumb.
- [ ] A stroke that starts near the screen edge does not go back a page.

## Care

- [ ] Care opens Food, Water, Toy and Call, and each does what it says. Food and Toy show
      their choices in the same one row, with Back; a dog that comes over hopefully stays in
      view above the drawer.
- [ ] The camera (Follow, decided at G2) keeps both dogs in view wherever they go, with no
      part of a dog past the screen's edge and their feet clear of the Care button. Settled,
      the dogs sit low, just above the Care button, with little bare floor below them. It
      glides without a jump, a little briskly only while a dog trots off toward a corner, and
      a slide may show a strip of side wall. With reduced motion on it holds one still framing
      of the whole floor and never moves by itself.
- [ ] Captions read in the third person and gently; nothing is written as a dog.
- [ ] Wants read warmly ("ready for a snack"); nothing is red, draining, or a "last fed"
      time.
- [ ] Each dog's reactions feel like them.

## Sound

- [ ] Sound starts on the first tap, not before; nothing barks on launch.
- [ ] Sound and Music switch on and off independently; levels stay quiet and gentle.
- [ ] iPhone: note what plays with the ringer switch on silent.
- [ ] Lock, switch apps and return: no doubled music, no missing sound.
- [ ] Each time-of-day track loops at least three times with no harsh seam and no voices.

## Saves and offline

- [ ] Care for the dogs, close the app completely, reopen: everything is still there.
- [ ] After one online visit, with airplane mode on: the installed app opens, both dogs load,
      care works and is kept.
- [ ] Settings, then "save a copy", downloads a file.
- [ ] Progress made on a preview link never appears on the live site.

## Sign-in and sync (from Dec 21)

- [ ] In a browser tab, Google sign-in completes and returns to the game.
- [ ] In the installed app, Google sign-in completes. Note exactly what happens, step by step,
      especially on the iPhone.
- [ ] After signing in, the same progress shows on a desktop browser signed in to the same
      account.
- [ ] Signing out and back in loses nothing, and no "which save?" question appears.

## Updates

- [ ] After a new release, an "update ready" prompt appears, and nothing reloads in the middle
      of play.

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

- [ ] VoiceOver (iPhone) or TalkBack (Fold6): every button has a name, captions are read out,
      and no dog is ever announced as missing or unavailable.
- [ ] A larger system text size still fits.

## Loki on the real screen

- [ ] Walk the red-flag checklist (`docs/LOKI.md` section 8) on the phone itself: face, pose,
      motion, sound and words. Anything that feels wrong stops the release, even when every
      check passed.

## Results

Newest first.

| Date | Device and mode | OS and browser | Build | Result | Notes |
|---|---|---|---|---|---|
| | | | | | |
