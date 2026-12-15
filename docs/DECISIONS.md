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
| D25 | Dec 25 scope = **Care core** (home scene, both dogs, pet, feed and water, status chips, Loki's wardrobe, hints, settings, dev mode, guest save with Google sync, installable and offline) |
| D26 | The earlier project's Codex cross-review and non-Fable model rules do not apply; CI plus an independent review agent per PR |
| D27 | Protect `main`: PRs only, green CI required (after the bootstrap commit) |
| D28 | Gates are small and grouped: one fresh artifact per topic, up to three related cards |
| D29 | Both dog models (no photos) may be uploaded to Meshy for rigging; every upload logged |
| D30 | Firestore in `us-central1` (permanent) |
| D31 | Dec 25 sound: the approved Home Again daypart tracks at quiet levels, soft touch and bowl effects, the existing synthetic dog cues used sparingly; nothing recorded from either dog |

## Review gates (all open)

Each gate round is a fresh artifact: up to three cards, options side by side with the
recommended one pre-selected, trade-offs, what happens next, and Approve and Feedback.
Recommendations are in brackets.

### Before Dec 25

| Gate | Cards | Status | Switches |
|---|---|---|---|
| G1 Who they are | A one-page sheet per dog: traits to behaviours, favourite foods and toys, real tricks and habits, moods that were especially them, anything to correct or leave out [the brief plus the documented habits; Remy the picky eater, Loki the food lover, steady and determined]; a quiet "who's home today" choice (both, Remy, Loki) [in Settings, default both, no explanation shown] | Open | |
| G2 Home | Framing and camera [a fixed portrait diorama, dogs filling the top 60%]; backdrop [a 3D room rebuilt on the cover-art composition: arched window, rug, beds, bowls, painted view]; who the player is on screen [an unseen hand] | Open | `home.camera` |
| G3 HUD and navigation | Status [picture "want" chips per dog, full meters one tap away]; navigation [labelled bottom tabs, home as the hub; unbuilt tabs hidden]; care controls [3 to 4 large labelled buttons] | Open | `hud.status`, `hud.care` |
| G4 Care loop | Petting, feeding and watering interactions; how wants show in each dog's character; what good care gives [a visible "attentive" boost]; the pantry before the shop exists [stocked] | Open | `care.boost` |
| G5 Meshy re-rig | Per dog: side-by-side clips, current rig against the Meshy rig, close portrait framing; which library clips to keep; switch now, keep current or retry. His signature motions (paws-up greeting, sphinx rest, slow stroll) compared first | Round 2 in progress | |
| G6 Brand and first run | Wordmark and app icon with both dogs (needs a 2D Loki mark: Krea candidates and variants); first-run flow [one tap, straight into the home]; sign-in prompt [after the first care session, with Later]; copy voice | Open | |

### January

| Gate | Topic | Status |
|---|---|---|
| G7 | Washing | Open |
| G8 | Expressions (face controls, emotes, eyelids at close range) | Open |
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
- Supersedes: none.
