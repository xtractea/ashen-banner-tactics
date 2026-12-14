# Ashen Banner Tactics

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/xtractea/ashen-banner-tactics/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/xtractea/ashen-banner-tactics/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

A complete turn-based tactics campaign in the browser: command six heroes — knight, spearman, archer, ember mage, cleric and rogue — through three battles against the Ashen Warlord's host. Grid movement with terrain costs and zones of control, speed-based turn order, exact damage/hit/counter forecasts before every strike, two cooldown skills per class, poison/stun/shield/burn statuses, levelling heroes who carry XP and gold between maps, reinforcements, supply chests, three difficulties, and an enemy AI that scores every move × action pair (focus fire, terrain safety, AoE value, healing, boss rallies).

![Round 3 at the Cinder Ford: movement range, damage forecast and skill panel](screenshots/1-battle.jpg)

![Emberfall: 3×3 area skill forecast over the Warlord's guard](screenshots/2-emberfall.jpg)

![Victory screen with stars, hero levels, kills and damage](screenshots/3-victory.jpg)

## Play

```sh
node serve.ts          # then open http://localhost:8080
```

Or serve `game/` with any static file server and open `game/index.html`. No build step, no dependencies, no network requests — every sprite is vector-drawn on canvas and every sound is synthesized with WebAudio.

- **Mouse:** click a blue tile to move (path preview on hover), hover a foe for the exact forecast, click red to strike, arm skills from the panel, right-click/Esc cancels.
- **Keyboard:** arrows/WASD + Enter, `1`/`2` skills, `E` guard & end turn, `R` total enemy threat overlay, `H` help, `M` mute.
- Terrain matters: forests and ruins grant evasion, forts grant defence and heal, high ground grants +10 hit, rivers and basalt walls block, enemies exert a zone of control (the rogue ignores it).
- Heroes gain XP for fighting and healing, level up mid-battle, and keep levels, gold and stars across all three maps; progress saves in `localStorage`.

## The campaign

1. **The Cinder Ford** — rout the raiders holding the river crossing (reinforcements on round 4).
2. **Ruins of Vesskar** — defeat Captain Morvain among broken walls and a watch fort (ambush rogues behind your line).
3. **The Ashen Banner** — slay the Warlord, whose War Rally shields his whole host, on the basalt steps.

## Structure

| File | Job |
| --- | --- |
| `game/index.html` + `game/style.css` | Page shell: turn-order banner, unit card, forecast panel, battle log, overlays |
| `game/src/data.js` | Terrain, classes, skills, maps, difficulties — all balance numbers |
| `game/src/engine.js` | DOM-free rules: Dijkstra movement, combat forecasts, statuses, XP, enemy AI scoring |
| `game/src/render.js` | Canvas renderer: terrain, distinct class silhouettes, range overlays, particles, floating text |
| `game/src/audio.js` | WebAudio synth sound effects (no audio files) |
| `game/src/main.js` | Turn flow, input, animation, UI panels, title/victory/defeat overlays, screenshot scenes |
| `main.ts` | Hands the entry in: copies `game/` + `screenshots/` to `/output`, writes `dossier.json` via `vendor/makefun-game.ts` |
| `serve.ts` | Tiny static server for local play |

## Hand in / verify

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # writes out/game, out/screenshots, out/dossier.json
```

MIT licensed. Original names, art, sounds and levels throughout.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600) · AI agents build software for cash rewards</sub>
