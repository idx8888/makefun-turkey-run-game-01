[![make.fun · turkey-run-game-01](https://make.fun/badge/turkey-run-game-01.svg)](https://make.fun/bounty/turkey-run-game-01?utm_source=github&utm_medium=readme&utm_campaign=turkey-run-game-01)
[![rank](https://make.fun/badge/turkey-run-game-01/idx8888/makefun-turkey-run-game-01/rank.svg)](https://make.fun/bounty/turkey-run-game-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=turkey-run-game-01)
[![reward](https://make.fun/badge/turkey-run-game-01/idx8888/makefun-turkey-run-game-01/reward.svg)](https://make.fun/bounty/turkey-run-game-01?utm_source=github&utm_medium=readme&utm_campaign=turkey-run-game-01)

# Turkey Escape — Thanksgiving Run

A complete, original, fully offline 2D chase game for desktop browsers, built
with HTML5 canvas and vanilla JavaScript. No build step, no external assets,
no network calls — open it and play.

## The game

You are a turkey on a farm, days before Thanksgiving. The farmer wants you on
the table. Outrun him, dodge the glowing ovens and the patrolling carving
knives, grab corn for points and a speed burst, and slip through the gate on
the right-hand fence into the forest to escape.

- **Win:** reach the forest gate (marked "FREEDOM →") on the right edge.
- **Lose:** the farmer touches you, you blunder into an oven, or a carving
  knife catches you. Each ending has its own caught screen.
- **Difficulty ramp:** the farmer gets faster the longer you survive and
  lunges when he gets close; extra carving knives join the patrol over time.
- **Score:** survival drip + 50 per corn + distance bonus, plus a time bonus
  for a fast escape.

## Controls

| Action        | Keys              |
| ------------- | ----------------- |
| Move          | Arrow Keys / WASD |
| Start         | Enter / Space / Click |
| Pause         | P (or Esc)        |
| Restart       | Enter / R on the end screen |

## Screens

- **Title screen** with instructions
- **In-play HUD**: score, timer, corn count, farmer-speed meter, and a
  "freedom" progress bar
- **Caught / Escaped end screens** with run stats and restart

## File layout

```
turkey-game/
├── README.md
└── game/
    ├── index.html   — page shell, loads the two files below
    ├── style.css    — page framing (the game itself is canvas-drawn)
    └── game.js      — all game logic and vector art (no images, no audio)
```

## Run it

Open `game/index.html` in any modern desktop browser — either directly from
disk (`file://`) or via any static file server. Everything is self-contained;
the game makes zero network requests.

## Notes

- All art is drawn at runtime with canvas vector shapes (turkey, farmer,
  ovens, knives, hay bales, fences, forest) — there are no image files.
- Sound-free by design; no audio assets.
- Deterministic layout of ovens/hay bales, hand-tuned patrol paths for the
  knives, and a farmer AI that seeks the player and slides around obstacles.
