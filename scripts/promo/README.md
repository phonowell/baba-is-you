# Promotional video workflow

This is the reusable capture/assembly pipeline, not a current product-statistics
report. `paths.ts` owns output dimensions and paths; `scenario.json` owns clips.
Sources live here; generated frames/clips/media go to ignored `tmp/promo/` and
the final MP4 goes to the repository root. Preserve an existing untracked MP4.
Requires a local build, the project's isolated headless browser and ffmpeg.

## Pipeline

Run TypeScript entries with `rtk pnpm exec tsx scripts/promo/<entry>.ts`:

1. `menu-map` writes campaign-index → sorted-menu-position data. A scenario's
   `menuPos` is the grid position, not the campaign index; refresh after data changes.
2. `sprite-png <names>` creates the sprites referenced by cards.
3. `capture scripts/promo/scenario.json` records gameplay via screencast and
   writes frame timestamps/markers; `card-shots <card> <ms>` records card pages.
4. `shots` produces transparent caption PNGs; `music` synthesizes the soundtrack.
5. `assemble [--skip-segs]` normalizes segment timing, concatenates, overlays
   captions and audio, and writes the final video.

`analyze <golden names…>` helps choose gameplay moments; `snap <cards…>` checks
card appearance. Card text and the timeline are authored assets: verify any
counts/claims against current source before publishing a new video.

## Capture constraints

- Keep real key spacing at least 170 ms to avoid the game's 100 ms cooldown;
  polling turn progress alone does not ensure the next key will be accepted.
- Order screencast frames by `metadata.timestamp`, not batched receive time.
  Final navigation can interrupt screencast, so cards use screenshot polling.
- Screencast ignores device scale: gameplay uses the target physical viewport.
  Card/caption screenshots keep their CSS layout and use the configured scale.
- Normalize durations per target segment; clamping every interval to 0.033 s
  can stretch clips. Captions use transparent PNG overlays (loop still images)
  rather than relying on optional ffmpeg text/font filters.
- Generate sprites before card shots; assembly expects music and caption assets
  in the generated directory. Clean only generated scratch when needed.
