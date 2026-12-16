# spot-the-difference

[![make.fun · best-spot-the-difference-game-20261215-0400](https://make.fun/badge/best-spot-the-difference-game-20261215-0400.svg)](https://make.fun/bounty/best-spot-the-difference-game-20261215-0400?utm_source=github&utm_medium=readme&utm_campaign=best-spot-the-difference-game-20261215-0400)
[![rank](https://make.fun/badge/best-spot-the-difference-game-20261215-0400/0xplayboi-ian/spot-the-difference/rank.svg)](https://make.fun/bounty/best-spot-the-difference-game-20261215-0400/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-spot-the-difference-game-20261215-0400)
[![reward](https://make.fun/badge/best-spot-the-difference-game-20261215-0400/0xplayboi-ian/spot-the-difference/reward.svg)](https://make.fun/bounty/best-spot-the-difference-game-20261215-0400?utm_source=github&utm_medium=readme&utm_campaign=best-spot-the-difference-game-20261215-0400)

A spot the difference game. Two pictures sit side by side. The right one has a few changes: a colour that shifted, a shape that grew, one that moved, one that vanished, and one that appeared. Find them all before the timer runs out or you run out of lives.

Three levels, each with its own picture, more changes and less time:

| Level | Name | Changes | Time |
|---|---|---|---|
| 1 | Sunny Harbour | 5 | 90 s |
| 2 | Night Market | 6 | 85 s |
| 3 | Clockwork Garden | 7 | 80 s |

## How to play

- Click or tap the spot that differs, in either picture.
- A wrong click costs a life and 25 points. You start with 3 lives.
- Finding a change scores 100 points plus the seconds left. Clearing a level adds five points per second left.
- Keyboard: arrow keys move the pointer (hold Shift for bigger steps), Enter or Space picks, R restarts.

## Run it

Everything is plain static files: no network request, no build step, no image files. The pictures are drawn in code from a seed.

```sh
node serve.ts
```

Then open http://localhost:8080 in a desktop browser. You can also open `game/index.html` directly.

Query parameters, for screenshots and checks:

- `seed=<int>` gives the same three levels every time.
- `shot=start`, `shot=play&found=<n>` or `shot=end` jump to a fixed screen.

## Layout

- `game/` is the playable game: `index.html` and `spot.js`.
- `screenshots/` holds three real renders of the game (title, play, time-out).
- `main.ts` is the entry program from the make.fun kit. It copies `game/` and `screenshots/` to the output and writes the dossier.
- `vendor/makefun-game.ts` is copied unchanged from the kit.

## Licence

MIT. See [LICENSE](LICENSE).
