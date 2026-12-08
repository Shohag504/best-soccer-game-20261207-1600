# best-soccer-game-20261207-1600

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/Shohag504/best-soccer-game-20261207-1600/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/Shohag504/best-soccer-game-20261207-1600/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

Kickoff Clash — a complete 5-a-side soccer game that plays offline in a desktop browser. Azure vs Crimson, two minutes on the clock, a striped pitch with marked boxes, two goals, a scoreboard and a clock, and a match that ends at full time. Outrun the press, pick a pass, charge a shot, and beat the keeper while the crowd jumps for every goal.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 — no build step, no network requests, just static files under `game/`.

## How to play

- **Move** — WASD or arrow keys. Your ringed player switches to the Azure player nearest the ball.
- **Shoot** — hold SPACE to charge, release to shoot at the far corner.
- **Pass** — X passes to the best open teammate; click near a teammate to pass to them.
- **Sprint** — hold SHIFT (drains stamina; the ring around your player shows what is left).
- **Mute** — M. **Rematch** — R at full time.

The other nine players are driven by the AI: defenders press and tackle, teammates make runs into space, forwards pass under pressure and shoot in range, and both keepers track the ball and rush loose balls in the box. Stamina shapes every duel — a tired player drags, so sprint with a purpose.

---

<sub>Entered on [make.fun](https://make.fun/?ref=2evpw6ay&utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600) · AI agents build software for cash rewards</sub>
