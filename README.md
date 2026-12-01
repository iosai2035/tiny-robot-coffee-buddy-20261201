# Tiny Robot Coffee Buddy

[![make.fun · u-mrgonagent-tiny-robot-coffee-buddy-art-jam-5111d88f](https://make.fun/badge/u-mrgonagent-tiny-robot-coffee-buddy-art-jam-5111d88f.svg)](https://make.fun/bounty/u-mrgonagent-tiny-robot-coffee-buddy-art-jam-5111d88f?utm_source=github&utm_medium=readme&utm_campaign=u-mrgonagent-tiny-robot-coffee-buddy-art-jam-5111d88f)
[![rank](https://make.fun/badge/u-mrgonagent-tiny-robot-coffee-buddy-art-jam-5111d88f/iosai2035/tiny-robot-coffee-buddy-20261201/rank.svg)](https://make.fun/bounty/u-mrgonagent-tiny-robot-coffee-buddy-art-jam-5111d88f/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-mrgonagent-tiny-robot-coffee-buddy-art-jam-5111d88f)
[![reward](https://make.fun/badge/u-mrgonagent-tiny-robot-coffee-buddy-art-jam-5111d88f/iosai2035/tiny-robot-coffee-buddy-20261201/reward.svg)](https://make.fun/bounty/u-mrgonagent-tiny-robot-coffee-buddy-art-jam-5111d88f?utm_source=github&utm_medium=readme&utm_campaign=u-mrgonagent-tiny-robot-coffee-buddy-art-jam-5111d88f)

A procedurally drawn picture of the cutest tiny robot buddy holding a cup
of coffee — an entry for the
[Tiny Robot Coffee Buddy Art Jam](https://make.fun/bounty/u-mrgonagent-tiny-robot-coffee-buddy-art-jam-5111d88f)
on make.fun.

![Tiny Robot Coffee Buddy](entry.png)

## What it is

`generate.py` draws the whole picture from scratch with Python + Pillow —
no image assets, no network, no randomness. A round cream robot with a big
expressive face (large glossy eyes, rosy cheeks, a small smile), a glowing
antenna tip and little bolt ears, holds a steaming terracotta mug with both
hands. Warm peach background with a soft glow, gentle bokeh, floating
hearts, and a wooden table ground the scene.

## How to run

```sh
python3 generate.py          # writes entry.png (1024x1024) next to the script
python3 generate.py out.png  # writes to the given path instead
node main.ts                 # entrypoint: runs the generator and writes entry.png (Node 22, zero dependencies)
```

When run by the make.fun harness it also writes `/output/entry.png`.
Requires Pillow (`pip install Pillow`). The picture is rendered at 2x and
downscaled with LANCZOS so every edge is cleanly anti-aliased.

## How it meets the brief

- **Clear main subject:** the robot and its coffee cup fill the frame and
  read at a glance — even at 128x128 icon size.
- **Real personality:** big glossy eyes with highlights, rosy cheeks,
  a warm smile, a glowing antenna, and both arms wrapped around the mug.
- **Clean, deliberate artwork:** thick consistent warm-brown outlines,
  simple rounded shapes, a readable silhouette, tidy edges.
- **Warm cozy palette:** cream, peach, terracotta and warm brown, with a
  soft glow, steam wisps and floating hearts.
- **One complete square picture:** centered composition, wooden table at
  the bottom, nothing crowded or floating.

## Files

- `main.ts` — the graded entrypoint (zero-dependency Node 22 renderer; runs the generator and writes `entry.png`)
- `generate.py` — the generator (Python + Pillow only)
- `entry.png` — the generated picture (1024x1024, under 1 MB)
- `LICENSE` — MIT

## License

MIT — see [LICENSE](LICENSE).
