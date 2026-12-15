# Generation ledger

Every paid generation is recorded here **before** it is submitted. Rules (D24, D29, D12):
existing balances only, never buy credits, one submission per item, no automatic retries,
download results at once. Inputs are renders of the 3D models or dogs-only frames and crops
from `references/` (never people, never voices); each input is listed with its SHA-256.
Anything showing a dog is pre-screened against the red-flag list in `docs/LOKI.md` before
it appears in a review gate. Newest entries first.

## Entry format

```
### YYYY-MM-DD: <batch name> (<gate id>)
- Tool / model:
- Purpose:
- Inputs: <file> sha256:<hash> (one line each)
- Quote: <credits> (balance before: <n>)
- Submitted: <task ids>
- Result: <output paths with sha256>; balance after: <n>
- Notes:
```

## Balances at the start (2026-12-15)

Meshy 5,040 credits · Krea 99,562 of 100,000 monthly units · Magnific 547,885 credits ·
Higgsfield 2,875 credits · Runway 1,238 credits.

## Entries
