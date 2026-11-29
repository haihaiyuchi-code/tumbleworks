# TumbleWorks

A 2D physics sandbox game: build structures out of balls, boxes, planks and wheels, smash them with bombs, and take on three challenges — topple a tower, bridge a river, and launch a cart across a gap. Everything runs on a hand-written rigid-body physics engine in plain JavaScript, with no libraries and no network requests.

[![make.fun](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
[![make.fun rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/haihaiyuchi-code/tumbleworks/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
[![make.fun reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/haihaiyuchi-code/tumbleworks/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)

## How to play

Open `game/index.html` in a browser (or run `node serve.ts` and visit http://localhost:8080). Click anywhere to start.

Pick a tool from the left toolbar, then click or drag in the world:

| Tool | What it does |
| --- | --- |
| Grab | Pick up a part and throw it around (spring grab) |
| Ball | Drop a bouncy rubber ball |
| Box | Drop a wooden crate |
| Plank | Drag to draw a wooden plank; its ends bolt onto whatever they touch |
| Wheel | Drop a wheel — it auto-axles itself onto any plank or box it lands on |
| Stone | Drop a heavy stone block |
| Bomb | Detonate: a shockwave, broken joints, debris and screen shake |
| Erase | Remove a part (or cut a joint) |

Keyboard: `1–8` select tools, `P` pause, `G` toggle gravity, `L` launch the cart, `Space` confirm.

## Challenges

- **Free Sandbox** — an open yard with a pyramid, a seesaw and a stone. Build anything, smash it, build it better.
- **Tower Topple** — knock down a six-storey tower. Topple 8 of 12 blocks to win (+500). You have 3 bombs.
- **Bridge the Gap** — span the river with 8 planks and roll the ball to the flag (+800). Planks bolt on where they land; a ball in the river splashes and resets.
- **Ramp Run** — build a ramp, press Launch, and fly the cart across the pit (+700 plus distance bonus).

Breaking a pinned joint scores +25. Your best score is saved locally.

## The physics

The engine (`game/src/physics.js`) is written from scratch: circles and boxes, SAT collision, sequential-impulse solving with friction, warm-started contacts, breakable pin joints, stacking and sleeping. Planks are pinned with two bolts so they don't spin loose; wheels get a hard axle pin to the chassis they land on. No physics library is used.

## Sound

All sound effects (impacts, breaks, explosions, splashes, success arpeggios) are synthesized with the Web Audio API — no audio files are loaded.

## Structure

```
game/
  index.html        entry point
  src/
    config.js       world size, colours, tuning
    random.js       seeded RNG (mulberry32)
    physics.js      rigid-body engine: bodies, contacts, joints
    world.js        game state, tools, scoring, particles
    levels.js       the four levels
    tools.js        toolbar definitions
    render.js       canvas drawing: materials, cracks, effects
    input.js        mouse / touch / keyboard input
    audio.js        WebAudio sound synthesis
    shots.js        deterministic demo scenes for screenshots (?shot=)
    main.js         wiring: HUD, levels, game loop
serve.ts            static dev server
main.ts             copies game/ + screenshots/ to the output dir, writes dossier.json
```

## License

MIT — see `LICENSE`.
