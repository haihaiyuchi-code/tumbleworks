# BUILD_REPORT — TumbleWorks

**Game:** TumbleWorks (original 2D physics sandbox)
**Repository name:** `tumbleworks`
**Competition:** Make the best physics sandbox game — `best-physics-sandbox-game-20261129-0300`
**Built:** 2026-11-29 (session started after the 11:00 CST opening; deadline 2026-11-30 11:00 CST)

## File list

| File | Size |
| --- | --- |
| `README.md` | 3,564 B |
| `LICENSE` (MIT, from kit starter) | 1,095 B |
| `main.ts` | 9,097 B |
| `serve.ts` | 2,615 B |
| `shots.json` | 700 B |
| `BUILD_REPORT.md` | 8,608 B |
| `.makefun/owner.json` | 57 B |
| `vendor/makefun-game.ts` (byte-identical to kit) | 56,282 B |
| `game/index.html` | 5,388 B |
| `game/src/audio.js` | 3,385 B |
| `game/src/config.js` | 1,927 B |
| `game/src/input.js` | 4,239 B |
| `game/src/levels.js` | 6,051 B |
| `game/src/main.js` | 11,274 B |
| `game/src/physics.js` | 18,028 B |
| `game/src/random.js` | 420 B |
| `game/src/render.js` | 17,752 B |
| `game/src/shots.js` | 4,871 B |
| `game/src/tools.js` | 1,127 B |
| `game/src/world.js` | 14,255 B |
| `screenshots/1-collapse.jpg` | 67,915 B |
| `screenshots/2-build.jpg` | 64,672 B |
| `screenshots/3-bridge.jpg` | 58,615 B |
| `screenshots/4-flight.jpg` | 60,228 B |

Total: 24 entries, 422,165 bytes (per final kit check snapshot, BUILD_REPORT.md included).

## Screenshots

All four are 1280×720 JPEG, each under 70 KB (limit 256 KiB), rendered by the game itself via Playwright (`?shot=` + fixed seed 7, deterministic scenes in `game/src/shots.js`). First by name (`1-collapse.jpg`) is the cover.

1. **1-collapse.jpg (cover)** — Tower Topple mid-collapse: crates flying, crack lines, `+500 Tower down!` banner, score 500, toolbar visible.
2. **2-build.jpg** — Free Sandbox: bolted wooden cabin, wheel on a ramp, pyramid, seesaw, two airborne balls with dust particles.
3. **3-bridge.jpg** — Bridge the Gap: ball at mid-bridge (x ~643 of the 420–860 span), over the river, rolling toward the GOAL flag; "Planks 8" counter visible.
4. **4-flight.jpg** — Ramp Run: cart airborne over the pit (chassis x ~663, past the ramp end at 620), both wheels off the ground, GOAL flag ahead. Score 0 — it has not landed yet; the cart is mid-flight, tilted ~58° (see the tumble note below).

## Zero network requests — how checked

- `grep` over `game/` for `http://` / `https://` references: none. The only references are files inside `game/` and one `data:` favicon URI.
- Playwright interactive playtest (`/tmp/pw/play.mjs`): a `request` listener recorded every request; **0 external requests, 0 failed requests, 0 console errors, 0 page errors** across the full session (start, place balls/planks, bomb, tower, bridge, pause, gravity toggle, launch, grab-drag). A second screenshot run also logged zero external requests (the only 404 ever seen was the favicon, fixed with a `data:` URI).

## Interactive playtest results (Playwright, real browser)

- Start: score 0, no errors.
- Bomb in sandbox: physics fires (shockwave, debris); score stays 0 — expected, there are no joints in the pyramid to break and bomb impacts don't score.
- Tower Topple: bomb topples the tower → **score 500**, goal text becomes "Challenge complete! Score 500."
- Bridge level: ammo shows **"Planks 8"**.
- `P` pause → button becomes **Resume**; `G` gravity → button becomes **Gravity: Off**.
- Launch level (no ramp, gravity on): score **25** (one joint broke in the failed attempt) — the cart correctly fails to cross without a ramp.
- Headless physics smoke tests (Node): tower stands still for 3 s (0 blocks moved), bomb topples 12/12; bridge ball reaches (1095, 494), +800; ramp launch lands at (1180, 527), +1486; no NaN anywhere; nothing falls out of the world in 5 s of sandbox play.

## Screenshot fixes (review round, 2026-11-29)

Review of the first screenshots found 3-bridge.jpg and 4-flight.jpg wanting; only the
freeze timing in `game/src/shots.js` changed (new `runUntil` helper: step until a
body reaches a target position, capped by a max time, so the frame stays
deterministic). No gameplay, level, or launch logic changed; the ramps and the
launch are the same as before.

**4-flight.jpg — the cart had not flown yet.** At the old 0.75 s freeze the cart
was still climbing the ramp (chassis x ~361, on the first plank), so the frame
showed it parked at the ramp foot with score 0. Headless traces (Node, seed 7)
showed `launchCart` itself works: the boost ramps the chassis to vx ~990, the
cart clears the pit and lands on the far mesa scoring +1484 at t ~1.65 s. What
made 0.75 s too early is the ramp foot: the plank's left end sits 8 px proud of
the mesa top (its centreline is at mesa-top level, its top face 8 px above it),
and the impact log shows each wheel smacking that lip — chassis vx 221 -> ~60
at t ~0.25 s, front wheel kicked upward — so the cart needs ~1.15 s to reach the
ramp end (x 620). A trial "flush" ramp (centreline 8 px lower, top face level
with the mesa) was tried and discarded: the plank's buried end gets pushed up
out of the mesa by the overlap, it still presents a lip, and that run crashed
the cart into the pit (score 50). The shot now freezes at the first step with
chassis x >= 650 (~1.17 s): chassis (663, 425), tilt ~58°, both wheels
airborne, ramp behind, GOAL flag ahead. The tilt is the known mid-air tumble
(see below), not a staging artefact.

**3-bridge.jpg — the ball had barely reached the bridge.** The ball found by
`stageBridge` is the right one (the level's only rubber circle, at 180, 494).
At the old 1.05 s freeze it was at x ~463, 43 px onto the bridge. The cause is
the spin-up: vx 400 decays to ~260 within 0.15 s as sliding friction spins the
ball up to a roll (about two-thirds of the launch speed), after which it rolls
at ~240 px/s, so mid-bridge (x 640) is only reached at ~1.8 s. The shot now
freezes at the first step with ball x >= 640 (~1.82 s): ball (643, 494),
vx 225, mid-bridge over the river, rolling toward the GOAL flag.

Both frames were re-shot with the same Playwright script (seed 7, 1280×720,
JPEG quality 82) and inspected by eye: the ball sits mid-span over the river;
the cart is clearly airborne over the pit with the ramp behind it and the GOAL
flag ahead. 1-collapse.jpg and 2-build.jpg are untouched.

## Bug found and fixed during playtesting

**Gravity/pause leaked across level switches.** Toggling gravity off and then switching levels left the new level in zero gravity (the cart floated across the gap and scored 1506 without a ramp). Fixed in `game/src/main.js` `loadLevel()`: a fresh level now always starts unpaused with gravity on (the title screen is untouched). Re-ran the full playtest after the fix — all checks pass, launch without a ramp now correctly scores 25.

## main.ts reproducibility

```sh
MAKEFUN_OUTPUT_DIR=/tmp/out1 node main.ts
MAKEFUN_OUTPUT_DIR=/tmp/out2 node main.ts
diff -r /tmp/out1 /tmp/out2   # -> identical, no differences
```

Both runs succeeded; `dossier.json` generated (schema `makefun/dossier/v1`, cover 0, 4 images, 12 source files / 88,717 bytes). Re-run after the screenshot fixes (2026-11-29): still byte-identical.

## Kit check

```sh
cd <kit> && node cli/makefun.mjs check --kit <kit> \
  --repo /home/hatch/workspace/goals/make-fun/physics-sandbox-entry --worktree
```

Result: **4 passed, 1 failed, 15 skipped, 5 checked at submission.**

- pass: `competition_open`, `snapshot` (24 files, 422,165 bytes), `license_osi` (MIT), `entrypoint` (main.ts selects node22).
- FAIL: `transcripts_present` — expected; transcripts are bundled by the parent agent at submission time.
- skipped: `prerequisites`, `strategy_note`, `committed_secret`, and all transcript-dependent checks (no session parsed yet).
- at submission (not checkable locally): `repo_public`, `repo_owner` (`.makefun/owner.json` is present with wallet `USDco7zkyjmLqnpK6UtNoHXN6dUsFw6UwXdqUMCTaGV`), `repo_created_after_open`, `commit_in_repo`, `duplicate_snapshot`.
- `vendor/makefun-game.ts` sha256 matches the kit byte for byte: `dc67187521b24025ff952f8c231485a6eb92d6d71d29edd2a08154ffb4376129`.

## Known shortcomings

- The cart tumbles a lot in the air after leaving the ramp (about 40° exit angle, ~4 rad/s spin, often lands upside down). It still completes the level and looks comical, but it reads as chaotic.
- `2-build.jpg` has a fairly empty sky in the middle of the sandbox scene.
- At 1280 px wide the level-goal text in the top bar is still ellipsized (level names are fully visible).
- The Ramp Run level ships with a fixed two-piece ramp; players building their own ramp get no hint about the best slope angle.
