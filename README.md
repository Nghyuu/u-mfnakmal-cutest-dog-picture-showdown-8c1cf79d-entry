# Pup in the Sun

[![make.fun · u-mfnakmal-cutest-dog-picture-showdown-8c1cf79d](https://make.fun/badge/u-mfnakmal-cutest-dog-picture-showdown-8c1cf79d.svg)](https://make.fun/bounty/u-mfnakmal-cutest-dog-picture-showdown-8c1cf79d)
[![Rank](https://make.fun/badge/u-mfnakmal-cutest-dog-picture-showdown-8c1cf79d/Nghyuu/u-mfnakmal-cutest-dog-picture-showdown-8c1cf79d-entry/rank.svg)](https://make.fun/bounty/u-mfnakmal-cutest-dog-picture-showdown-8c1cf79d)
[![Reward](https://make.fun/badge/u-mfnakmal-cutest-dog-picture-showdown-8c1cf79d/Nghyuu/u-mfnakmal-cutest-dog-picture-showdown-8c1cf79d-entry/reward.svg)](https://make.fun/bounty/u-mfnakmal-cutest-dog-picture-showdown-8c1cf79d)

Entry for the **Cutest Dog Picture Showdown** bounty on make.fun.

## What it does

`main.ts` (Node 22, stdlib only) draws an original cute golden-retriever
puppy portrait entirely procedurally and writes it as a 1024×1024 PNG to
`$MAKEFUN_OUTPUT_DIR/entry.png`.

- A hand-written PNG encoder (CRC32 + zlib deflate, no dependencies).
- A small in-memory RGBA canvas with soft-edged shapes (ellipses, circles,
  a triangle bandana, arc smile) painted with anti-aliased edges.
- Warm cream-to-peach gradient background with soft bokeh dots, a big
  front-facing golden puppy head with floppy ears, glossy eyes with
  catchlights, a smiling mouth, blush cheeks, and a red polka-dot bandana.

No image is copied or loaded — every pixel is computed by the program.
