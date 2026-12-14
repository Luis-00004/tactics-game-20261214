# ECHO ORDERS

[![make.fun](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Luis-00004/tactics-game-20261214/rank.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Luis-00004/tactics-game-20261214/reward.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)

**Every attack repeats next turn.** ECHO ORDERS is a turn-based tactics game
built on one rule: when a unit strikes a tile, a ghost-strike — an *echo* — is
armed on that exact tile, and at the start of the attacker's next turn it hits
whoever is standing there, friend or foe. So you never just plan this turn:
you bait enemies onto your cyan echo tiles, vacate the magenta tiles the enemy
has marked, shove brutes into armed echoes, pre-mark empty tiles a foe is
about to step onto, and chain kills two turns deep. The forecast panel always
shows damage now, echo damage next turn, and the counter — the tactics are in
the timing.

## How to play

- **Win** a mission by erasing every foe (mission 3: kill **THE REPEATER**).
  **Lose** if your squad falls or the round limit runs out.
- Each hero moves, then attacks (or uses an ability). Attacking any tile in
  range — even an empty one — arms an echo there for next turn.
- Echoes strike at the start of their owner's next turn, before anyone moves.
  Friendly fire is real: don't end your turn on your own marked tile.
- Terrain: **cover** −2 damage taken, **high ground** +1 range / +2 damage,
  **shrine** heals 4 at turn start, **void** is blocked.
- The boss telegraphs a 3×3 blast a turn ahead — vacate the red zone, and
  remember its echo repeats the center.

## The squad

| Hero | Role | Ability (cooldown) |
|---|---|---|
| ♞ LANCER | melee, 9 dmg | **Pierce** — 12 dmg, splashes the foe behind |
| ➶ ARCHER | range 3, 7 dmg | **Volley** — 5 dmg to a 3×3 area |
| ♜ WARDEN | tank, 34 HP | **Shove** — push a foe 2 tiles (onto an echo!) |
| ◷ CHRONIST | range 2, 5 dmg | **Mend/Delay** — heal an ally 9, or delay an enemy echo |

Enemies: husks, spitters, brutes, wraiths — and THE REPEATER, who says
everything twice. Their echoes are magenta and obey the same rule.

## Missions

1. **First Echo** — learn the rule against four foes.
2. **Crossfire Choir** — six foes, void chokepoints, echoes everywhere.
3. **The Repeater** — a boss whose telegraphed blast echoes.

Score rewards kills, surviving HP, and finishing early. Missions unlock in
order; the mission buttons replay any unlocked mission.

## Controls

- **Mouse:** click to select / move / attack; hover for the forecast.
- **Arrows / WASD:** move the cursor · **Tab:** next hero
- **Enter / Space:** end turn (Enter on a foe attacks it)
- **Q:** ability mode · **U:** undo move · **Esc:** cancel
- **H:** help overlay · **M:** mute · **R:** restart mission

## Run it

The game is static files with no network requests, no external assets, and no
libraries — original code, art (canvas-drawn), and WebAudio bleeps only.

```sh
node serve.ts          # then open http://localhost:8080
# or just open game/index.html in desktop Chrome
```

Deterministic: `?seed=N` seeds the RNG (default 1); `?shot=start|play|echo|boss`
loads the screenshot states in `shots.json`. Pure logic lives in
`game/src/logic.js` (echo scheduling/strikes, AI, win/lose), rendering and
input in `game/src/main.js`.

Hand-in: `node main.ts` copies `game/` and `screenshots/` to `/output` (or
`$MAKEFUN_OUTPUT_DIR`) and writes `dossier.json` via the vendored
`vendor/makefun-game.ts`.

## License

MIT — see [LICENSE](LICENSE). Built by Luis ([@Luis-00004](https://github.com/Luis-00004))
for the make.fun turn-based tactics bounty.
