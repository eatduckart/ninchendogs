# Design

The rules every screen, sheet, chip and line of text follows. They come from the earlier
project's design system (the daycare site's "Little Retreat" system), kept, adapted or
lifted as listed in section 2. Visual directions that need a picture are **not** settled
here: they are review gates (G2 home, G3 HUD and navigation, G6 brand and first run). While
a gate waits, the recommended option is built behind a switch in `src/config/gates.ts` and
nothing is locked (D7).

`docs/LOKI.md` outranks this document wherever they touch. Background and measurements are
in `docs/RESEARCH.md`, section 6 (design system) and section 7 (UI references).

## 1. Token source and receipt

- **Source.** The old repository's compiled token file, `src/styles/tokens.css`, generated
  from its pinned design-system snapshot (`remy-design-system-snapshot-2026-09-09`,
  PROMOTION-004, lifecycle "candidate") plus the app-owned Little Retreat amendment
  (`little-retreat-1`, approved 2026-11-21). The old repository is read-only from here.
- **Copy.** `src/design/tokens.css`, byte-identical. Expected: 5,433 bytes, SHA-256
  `d9f2b0797b2ba0a241072412fccd0e1990fb0f881c2f2fb58a9663ed183415b9`, from the old
  repository's commit `ad3c7133` (2026-11-22, the last change to that file).
- **Receipt.** `src/design/RECEIPT.json` records the source path, source commit and
  SHA-256. Check it with `sha256sum src/design/tokens.css`.
- **Never hand-edit the copy.** Game-only values (over-scene surfaces, spacing, radii,
  motion, z-index) live in ninchendogs-owned CSS in `src/design/` (`app.css`). A re-sync is a
  new copy, a new receipt and a reviewed diff, never an edit.
- **Theme.** The shell ships the light theme (`<html data-theme="light">`, theme colour
  #FBF5EA). The dark values stay in the token file so dark mode can come later; every
  over-scene colour pair would need measuring again per theme first.

## 2. Rules: kept, adapted, lifted

**Kept as house rules** (plan guardrail 6):

- No bones, paws, hydrants or pet clip-art; no substitute or generic dogs; no realistic or
  pencil-sketch rendering.
- No emoji (as icons, bullets or decoration); no all-caps systems; mixed, sentence-case copy.
- No coral, purple gradients, decorative gradients, texture, glows or backdrop blur.
  Use a flat scrim for overlays. G21 compares a narrow edge gradient for legibility only.
- State is never carried by colour alone: a word, an icon and an outline or shape together.
- 44 px minimum touch targets; one visible focus ring; visible, logical keyboard focus.
- Flat tonal surfaces; hierarchy from type, grouping and visible borders; the paper lift is
  the one depth effect.
- Never borrow third-party compositions, characters, branded colours, artwork or wording.
  References are research only (`docs/RESEARCH.md`, sections 7 and 8).

**Adapted for a game:**

| Source rule | Here |
|---|---|
| Motion is experimental and never decorates | UI chrome stays calm on the four motion tokens (section 6); the dogs and game feedback get a named "game feel" layer; reduced motion turns UI animation off but the dogs keep breathing and blinking |
| One flat page surface | Plus a small, named over-scene layer for controls that float on the 3D view (since G3: Settings, the Care button and drawer, the focus-only Pet and Call buttons), each pair contrast-measured against the scene |
| Warning and danger anatomy for problems | Reserved for real problems (a save that could not be written, offline, the microphone blocked). Never used for a dog's wants, never beside a dog's portrait |
| Remy's mark is the only identity | Two dogs need matching marks and avatars (G6). A white dog on cream paper has almost no separation, so Loki's avatar and mark need a deliberately cooler or muted ground |
| Boutique-hospitality voice | Kept warm and plain, third person, present tense, as invitations; the final copy voice is part of G6 |

**Lifted because the brief requires them:** inventory, commerce, and more than one dog.

**Controls on the room (G21).** Give the scene as much space as possible. Keep the
wordmark as live text without a fill. Show Settings and Care as icons on transparent
targets, and use the same policy for Back and Wardrobe in the close-up. This applies
only to controls drawn directly on the room. Keep words and plates in the drawer,
pickers, sheets, cards, keyboard controls and caption. The existing plates and labels
remain the default until the owner accepts a treatment.

## 3. Colour

Use the semantic tokens, never raw hex, in components. Light values:

| Token | Light | Use |
|---|---|---|
| `--background` | #FBF5EA | Page canvas |
| `--foreground` | #222233 | Body text (ink) |
| `--card`, `--popover` | #FFFDF8 | Cards, sheets, bars |
| `--primary` | #8B5A2B | Primary action fill, active tab ("coat") |
| `--primary-foreground` | #FFF8ED | Label on primary |
| `--secondary` | #BBCCCC | Secondary action ("mineral") |
| `--muted` | #EFE3D2 | Quiet regions, hover |
| `--muted-foreground` | #5D586C | Secondary text |
| `--accent` | #FFDDAA | Selected fill ("biscuit") |
| `--border`, `--input` | #716B80 | Visible borders, fields |
| `--ring` | #8B5A2B | Focus |
| `--destructive` | #9B2C2C | Real failures only |
| `--warning-subtle`, `--warning-border` | #FFF0C2, #855600 | Warning field and rail (warning text stays ink) |
| `--status-pending`, `--status-confirmed` | #F6D9B0, #DCE6E4 | Apricot and mineral stamps |
| `--rule` | #D8C8B0 | Decorative hairlines only |

Contrast targets: 4.5:1 for text, 3:1 for non-text cues and focus. **Never** ink on coat
(2.67:1) or dark ink on coat-lift (2.50:1). Warning amber and coat brown differ by only
1.08:1, so shape and label must carry the difference. Over the live 3D scene a single coat
ring reaches at most 2.99:1: draw a two-tone focus ring (3 px ink plus 3 px paper) on the
overlay, because WebGL paints over box shadows.

Near any dog: no red, empty or flashing meters, no greyed-out or desaturated portraits (use
an outline for "not selected"), no warning triangles. See `docs/LOKI.md` section 8.1.

G21 compares plain ink, a thin paper outline (recommended) and an outline with soft
shading at the screen edges. The shaded `outline-scrim` keeps the symbols unfilled,
with a wider paper stroke (`--card`) beneath each ink line (`--foreground`).

The `outline` option fills the Settings gear and Care hand with paper beneath the ink
lines. The button around each symbol stays transparent until Care opens on a paper
plate. The wordmark uses a second copy of the live letters at zero offset under the
ink, inside the same eight zero-blur paper offsets.

In this option keep the ink dark and the paper light in both themes. Use `--foreground`
and `--card` respectively in light mode and reverse the pair in dark mode. The two-tone
focus ring and the thin border on hover use the same pair. Forced colours use the
system palette. Check both theme pairs, then check the lightest and darkest areas
behind the controls in the game. Repeat for each new time of day.

## 4. Type

- **Display:** Fraunces Variable (soft, wonky cut: SOFT 60 WONK 1 for titles, SOFT 80
  WONK 1 for the home greeting), for titles, dog names and results.
- **Text:** Geist Variable for everything functional, including HUD numbers (tabular
  figures).
- Both are self-hosted from `@fontsource-variable/fraunces` and `@fontsource-variable/geist`
  (SIL Open Font License 1.1; keep the licence text with any copied font files) and
  precached by the service worker. Skip the Fraunces italic (150 KB) unless italics are used.

| Role | Size / weight / line-height / tracking | Family |
|---|---|---|
| Home header | 46 / 600 / 1.15 / -1px (36px at 280px wide and below) | Fraunces |
| Page title | 28 / 600 / 1.25 / -0.4px | Fraunces |
| Section title | 24 / 650 / 1.25 / -0.2px | Fraunces |
| Body | 16 / 450 / 1.5 / 0 | Geist |
| Compact label | 13 / 650 / 1.25 / 0.1px | Geist |
| Status helper | 14 / 500 / 1.4 / 0 | Geist |
| Button | 16 / 600 / 1.25 | Geist |
| Tab label | 12 / 650 | Geist |

Mixed case only. No all-caps, no letter-spaced capitals, no handwriting face.

## 5. Spacing, layout, radii, elevation

- **Spacing:** a 4 px unit on the scale 4, 8, 12, 16, 24, 32. 4 between lines in a card, 8
  icon to text, 12 between blocks, 16 card and sheet padding and the phone gutter, 24
  between sections, 32 desktop gutter. These are app values, not source tokens; define them
  once in `src/design/app.css`.
- **Targets:** at least 44 px on every interactive element (2.75rem).
- **Scene icons.** Settings occupies 44 × 44 CSS px. The Care target is 72 × 56 CSS px,
  centred under the caption. Keep these sizes as text grows. At 390 × 844 with ordinary
  text, a quiet caption and no extra safe area, reserve 52 px above and 108 px below.
  Keep optional shading inside the clear space at the top and bottom of the view,
  away from the dogs. It takes no taps and becomes flat with reduced transparency.
- **Portrait first.** Phone content capped at 36rem and centred. On desktop and the
  unfolded Fold the stage is a centred portrait column. Lay out with the safe-area insets
  (`env(safe-area-inset-*)`) on every edge; bottom bars add the bottom inset.
- **Radii:** controls 6 px (buttons, fields, chips, switches); cards and panels 8 px (also
  sheet top corners); stamps 3 px; the sheet grab handle is 2.25rem by 0.25rem.
- **Elevation:** flat tonal surfaces. The paper lift (`0 1px 0 var(--lift-edge), 0 12px 20px
  -16px var(--shade)`) is the only shadow. Scrims are flat colour with no blur.
- **Focus:** `--focus-ring` (`0 0 0 2px var(--card), 0 0 0 5px var(--ring)` over a
  transparent outline); the two-tone ring over the 3D scene (section 3).
- **Layering:** one small named z-index scale in `src/design/app.css` (canvas, HUD, sheets,
  dialogs, overlays); no ad hoc numbers.

## 6. Motion

- **Chrome tokens** (from the approved but unshipped source plan): quick 120 ms, move
  240 ms, enter 280 ms, exit 200 ms. Sheets rise in 280 ms with `cubic-bezier(.2,.8,.2,1)`
  and fall in 200 ms ease-in; scrims fade 280 ms in and 200 ms out; a result line fades in
  160 ms. No chrome animation loops.
- **Game feel** (dogs, care feedback, rewards) is a separate named layer, designed in the
  care and expression gates (G4, G8). It may be lively; it never startles, never flashes
  and never pulses a warning.
- **Reduced motion** (system setting or the in-game setting): UI movement stops and every
  state has a still end state, but the dogs keep breathing and blinking, and no dog is ever
  frozen mid-pose (`docs/LOKI.md` must 12).
- Every state stays understandable with animation off.

## 7. Icons

- **Lucide** (ISC) through `lucide-preact`: inline SVG, `currentColor`, 2 px stroke, round
  caps.
- Place icons beside visible labels except on the room (G21). Hide the SVGs from
  assistive technology. Keep useful state text.
- Sizes: 24 px in tabs, 16 px inside buttons, 14 px in stamps, 20 px in result lines.
- **Never:** `bone`, `paw-print`, `dog` and other pet clip-art; and never near a dog:
  skull, heart-crack, thermometer, bandage, warning triangles, or hearts that drain.
- Neutral verbs that fit: utensils (food), droplets (water), hand-heart (pet), mic (voice),
  shower-head or bath (washing, January), disc-3 (disc), trophy, medal or ribbon (contests),
  shopping-bag or store (shop), coins (dollars, the owner's name at G14), gift, map or route (walks),
  settings.
- On the room use `SceneGlyphButton` with a 26 px Settings gear and a 34 px helping
  hand for Care. Give each button an accessible name and matching title from
  `src/strings/en.ts`. In the first-run Care hint, show the same hand beside the words.

## 8. Artwork: the background anchor

- **The anchor** is the earlier game's ink-and-wash cover art (old repo
  `game/public/img/retreat-cover.png`, 1376x768, SHA-256 `60b8b039...`): a storybook
  interior of cream plaster and honey oak, a large arched window onto a sunlit pocket park,
  a dusty muted blue rug. Generated with Magnific text-to-image (Nano Banana 2 Flash) on
  2026-09-25; the full prompt is stored in the old repo's `game/docs/generation-receipts.json`
  (`requests.concept`).
- **Style seed:** cream plaster, honey oak, dusty muted blue, arched window, gentle banded
  cel shadows, restrained fine outlines, chunky curved geometry, soft warm daylight; never
  isometric, never photoreal, no text in the image.
- **Never crop it for portrait.** Portrait backgrounds (menus, loading, shop, contests) are
  regenerated in the same style (Krea is the main tool; plan generation role 4), each with
  a ledger entry first (`docs/GENERATION-LEDGER.md`) and a receipt.
- **The home** (G2, decided 2026-12-17): a 3D room rebuilt on the cover's composition (arched
  window, rug, beds, bowls, a painted view), seen through the Follow camera: it eases between
  a near view (the window's arch at the top) and the whole floor, sits the dogs low, just
  above the Care button, keeps both dogs in view and holds still while they stay inside the
  frame. With reduced motion on it holds one still view of the whole floor. The player is an
  unseen hand.
- Small states may use the approved brush-ink spot style (a few navy strokes, one apricot
  wash, one subject on a fixed light paper disc), never recoloured, never a substitute dog.
- **Marks** are receipt-bound: any resize, crop or re-encode is a new file with a new
  receipt. Decided at G6 and G6b (2026-12-15): Remy's approved flat cut-paper bust, and for
  Loki the original candidate krea-3 used as drawn (`public/dogs/<id>/mark.webp`, each with
  `src/dogs/<id>/mark.receipt.json`). They show on a cool mineral plate, decorative, beside
  the dog's written name. The old daycare launcher icons show one
  dog and belong to the old site: do not reuse them.
- Artwork is never recoloured, inverted, clipped or filtered for a theme.

## 9. HUD and navigation (G3, updated 2026-12-19)

The owner's own picks (`docs/DECISIONS.md`); switches `hud.status` and `hud.care` in
`src/config/gates.ts` are decided. On 2026-12-17 the owner removed the dog's card ("it breaks
immersion"). A tap on a dog opens nothing over the room; since 2027-01-02 the camera comes
closer to that dog. The owner confirmed Wardrobe in Settings on 2026-12-19.

The G21 comparison uses `hud.sceneControls`. The provisional `plates` keeps today's
labels and fills. The three alternatives are `plain`, `outline` and `outline-scrim`
(section 3). While Care is open, give the hand a flat paper plate with an ink edge.
Keep the Food, Water, Toy and Call labels and each picker's Back label. Limit hover
styles to devices with hover. The place for Wardrobe is a separate choice in G20.

| Question | Decided |
|---|---|
| How wants show | **Nothing on screen.** No chips, name pills or Pet buttons on the home: the dogs show what they would like through how they behave, with an occasional soft caption. Tapping a dog opens nothing over it; the dog notices the player in the world (since 2026-12-17), and the camera comes closer (since 2027-01-02) |
| Where outfits live | **Wardrobe in Settings.** Each dog at home with outfits has its mark, name and the choices "Follow the seasons", "No outfit" and its own outfits. |
| Care controls | **One Care button** opens Food, Water, Toy and Call, then Shop, with Room before it once the player owns a piece. Food and Toy replace these buttons with Back and the choices. Choosing one closes the drawer. |
| Navigation | **Labelled bottom tabs, only once other places exist.** None exist yet, so there is no tab bar |

On the home screen: the wordmark and Settings at the top, an occasional first-run hint, the
caption line and the Care button. Nothing else.

Rules:

- **Wants, not needs.** Named warmly ("ready for a snack"), never red, never draining,
  never a countdown, never "last fed" or days-since stamps. Nothing on the home names a want
  or a mood: the dogs show both in how they move.
- **Nothing opens over the scene** when a dog is tapped (2026-12-17): no card, menu or
  bubble. The tap reaches the dog, who notices, and the camera comes closer to that dog (see
  the close view). A tap on the floor or a prop invites the dogs over, as it always did.
- **The close view** (G20, `home.closeUp`, decided on 2027-01-02 for January 3). A tap on
  a dog comes closer, and so does its focus-only Pet button; a stroke in the room pets there.
  The wordmark, Settings and Care make way for Back.
  Back, Escape, the phone's own way back or a tap beside the dog returns to the room. On a
  device's first close visits one line says so.
- **The Care drawer** uses one row at ordinary text size, with up to six choices from 320 px
  wide, and wraps for larger text.
  Back comes first. Back or Escape brings the drawer's buttons back. Keep both dogs clear of
  the drawer and any caption.
- **The shop** (G14, decided on 2026-12-31 for January 3). With `economy.wallet` and
  `economy.shop` both on, Shop comes last in the Care drawer and opens a sheet. The balance
  shows only in the sheet. It is called dollars, in words and with no sign ("You have 10
  dollars", "1 dollar"), and one line says they come from caring for the dogs.
  Nothing prompts, marks or counts down to a purchase. Buy asks once, and an accepted piece closes the sheet. One caption says it is in storage once the device
  holds it, and only in the visit it was bought in. While this visit is not reaching the
  device, or a retry is already in line, the caption comes at once. The storage notice speaks
  for that. With `home.arrange` on as well, the piece comes to hand in the arranging tray as
  the sheet closes, and the caption is kept for a piece that cannot come out. Selectors: `care-shop`, `shop-<item id>` and `shop-confirm`.
- **Everyday care** (G4, 2026-12-19) keeps individual ways of asking, a warm response to
  touch and a brighter look after care. The picker keeps kibble, salmon, chicken and
  biscuit together. Each dog keeps its own meal routine. A pour into a full bowl adds
  “Fresh water is in the bowl.” even with sound off. An awake dog free to look can glance
  at the bowl for up to 1.5 seconds. Let naps and drinks continue.
- **Arranging the room** (G15, `home.arrange`, decided on 2026-12-31 for January 3). The way in is
  Room in the Care drawer, before Shop, shown once the player owns a piece. Screen readers
  hear "Arrange the room". A piece just bought opens it too. A tray takes Care's place and
  keeps one height, so the room keeps still under a finger. Tap a piece, then a square. Previous, Next and Place here do the same without a pointer. Turn, Put
  away and Back are words with their icons, and Done is the word alone. On the floor, paper squares with an ink
  line show the cells a piece can cover, a heavy frame marks one place and corner marks
  surround the piece in hand: shape tells them apart. Only places that fit are offered,
  and a tap up to 38 cm away counts. A piece that stands in the room has no marked place
  until the player steps to one, so a second tap or press leaves it be. Two of the same
  piece in the room are numbered. The view shows the whole floor. The dogs carry on and still answer touch.
- **Keyboard, switch and screen-reader players** have focus-only "Pet <name>" (one slow
  stroke, seen from near; Escape goes back to the same button) and "Call <name>" buttons for each dog, visually hidden until one has focus, then
  shown near the top at full 44 px size. The room leaves space for these buttons.
  On a narrow screen with enlarged text, the focused pair stays visible and the next
  pair appears in its place as focus moves. Nothing on screen reads a mood or want. Each Pet
  button carries "<name> seems <mood>." and the want line (or "is all set for now") as a
  description only screen readers read, so a player who cannot see the scene is not left out.
- **Over-scene controls** (Care, Settings, the focus-only buttons) use the two-tone focus
  ring (paper plus ink), since they sit straight on the 3D view.
- **Captions** are short third-person lines from `src/strings`, also sent to a polite live
  region. Nothing written as a dog; no speech or thought bubbles; no line gives a dog a
  pronoun, so a new dog needs no new copy.
- **Shared selectors** (all `data-testid` unless noted): `#app` carries `data-phase` (the
  HudModel phase); the Care button `care-open`; inside the open drawer `care-food`,
  `care-water`, `care-toy`, `care-call`, and in their place the choices `food-<id>` and
  `toy-<id>` with `care-back`; `care-arrange` while the room can be arranged, and then the
  tray `arrange-tray` with `arrange-line`, `arrange-done`, `arrange-bring-<item>`,
  `arrange-pick-<piece>-<copy>`, `arrange-previous`, `arrange-place`, `arrange-next`,
  `arrange-back`, `arrange-turn` and `arrange-put-away`;
  the focus-only buttons `dog-pet-<id>` and `dog-call-<id>`, and the Pet button's
  screen-reader description `dog-about-<id>`; `close-up-back` in a close view; settings `open-settings`, its
  Wardrobe section `settings-wardrobe`; version label `version-label`.
  Guest play or Sign-in and sync in Settings uses `account-section` (with `data-status`), with
  `account-guest` for guest play. Other account states use
  `account-sign-in`, `account-preparing`, `account-waiting`, `account-cancel`,
  `account-try-again`, `account-who`, `account-sync` (with `data-sync`), `account-sign-out`,
  `account-delete-cloud`, `account-delete-account`, the question `account-confirm-panel` (with
  `data-confirm`) with `account-confirm` and `account-keep`, a waiting deletion
  `account-delete-step` (with `data-step`) with `account-reauth`, `account-finish-delete` and
  `account-keep-account`, the line `account-notice`, and `account-in-app`, `account-copy-link`,
  `account-copy-result`, `account-local`. On the home: the one-time card `sign-in-card` (with
  `data-status`) with `sign-in-card-sign-in`, `sign-in-card-later`, `sign-in-card-notice`,
  `sign-in-card-waiting`, `sign-in-card-cancel`, `sign-in-card-try-again`,
  `sign-in-card-in-app`, `sign-in-card-copy-link`; and the deletion card `account-step-card`
  with `account-card-reauth`, `account-card-finish-delete` and `account-card-keep-account`.
- **Guest play** (D33). On live and preview, Settings explains how to take a copy to
  another device. Save a copy and Load a copy work offline. There is no sign-in button
  or one-time invitation, including in messaging apps. A device already signed in can
  open its separate progress and sign out. Explain that syncing and online removal are
  on hold and how to bring a saved file into guest play.
- **Where sign-in is available** (D10, D11, G6). Google only, optional, and never in the way. The card
  shows once per device after two completed care moments the player started in one visit
  and three quiet seconds. A stroke, the first bite of a serving, the first sip prompted
  by a pour and a completed game after a throw each count once. A dog playing or drinking
  on its own still earns progress. The invitation waits through a throw. Reserve space
  above it for the dogs and keep the caption below it. Let Sign in and Later share a
  row where they fit. After Later, sign-in stays in Settings. Player-facing copy says "online
  copy". Leave dog marks and cloud pictures out. Use labelled outline buttons for
  removal and explain that progress on this device stays. The app's one live region
  reads out the outcome.
- **Loading and retry:** a calm "getting things ready" view over dimmed artwork with a
  progress line; on failure a gentle retry. Never one dog alone, never a dog's name next to a
  failure word.
- **Leaving:** every screen can be left in one tap, with autosave and no confirmation that
  mentions a dog.

## 10. Copy

- Every player-facing string lives in `src/strings/en.ts` (D16); nothing is generated at
  runtime near a dog.
- Sentence case; literal verbs on buttons; invitations, present tense, a neutral guide;
  third person for both dogs.
- A voice miss belongs to the guide: "I didn't catch that".
- A dismiss button says what it keeps ("Not now").
- Problems: say what happened in the first five words, then the recovery; never pair a
  dog's name with a failure word ("Couldn't save your progress", not a dog's name).
- Never show raw ids, enum values or error codes.
- Run the copy watchlist in `docs/LOKI.md` section 8.6 on every new string.

## 11. Accessibility

- 44 px targets, visible focus, logical focus order.
- Scene controls keep a two-tone focus ring, a transparent 1 px border at rest and a
  visible system border in forced colours. Mark open Care with a double edge in forced
  colours. Keep `aria-expanded` in step with the drawer and `aria-controls` pointing to
  it while open. Return focus to Care after a choice or Escape, and to Settings after
  closing its sheet. Check names, focus, target centres and the wordmark at 200% text.
- Dialogs and sheets trap and restore focus, close with Escape and a visible close button,
  and add no history entry.
- Persistent labels (placeholders never replace labels); errors tied to their fields.
- Text scaling and 200% zoom reflow without loss.
- Reduced motion, reduced transparency and forced colours each have a working path (system
  colours for active markers, a transparent outline fallback for focus).
- Live-region announcements for captions, care results and state changes; screen readers
  never announce a dog as disabled, unavailable or missing.
- Busy or blocked buttons stay focusable with `aria-disabled`.
- Declared contrast pairs are not rendered accessibility: screen reader and phone checks
  are device results (`docs/DEVICE-CHECKLIST.md`).

## 12. Known pitfalls

- lightningcss (Vite's CSS minifier) drops `translate` from any rule that also sets
  `transform`; keep them in separate rules and check the built CSS.
- `color-mix`, `:has`, `svh`/`dvh` and scroll-driven animation are unverified on physical
  iOS Safari and Android; give each a fallback.
- Fraunces with all four axes is 121 KB; keep it precached and do not block first paint on
  it.
