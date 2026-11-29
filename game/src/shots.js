// The screenshot scenes behind ?shot=collapse|build|bridge|flight. Each one plays
// the real rules forward from a fresh world for a fixed number of steps, so the
// frame is what a short game really looks like and the same seed always gives
// the same frame. Nothing here is staged by hand in the renderer.

import { STEP } from './config.js';
import { buildBridge, buildLaunch, buildSandbox, buildTower, launchCart } from './levels.js';
import { SCREEN_PLAY } from './render.js';

function runSeconds(world, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i++) world.step(STEP);
}

/**
 * Step until `done(world)` is true or `maxSeconds` elapse, whichever comes
 * first. Same fixed steps and seed every run, so the frozen frame is
 * deterministic. Used where a fixed duration lands in the wrong place because
 * the bodies lose speed on the way (a ball spinning up to a roll, a cart
 * climbing a ramp): freeze on the position that reads, not on the clock.
 */
function runUntil(world, maxSeconds, done) {
  const steps = Math.round(maxSeconds / STEP);
  for (let i = 0; i < steps; i++) {
    world.step(STEP);
    if (done(world)) break;
  }
}

/** Tower mid-collapse: a bomb at the base, balls flying in, blocks everywhere. */
function stageCollapse(world, random) {
  buildTower(world, random);
  const ball = world.spawnBall(320, 420, 'rubber');
  ball.vx = 520;
  ball.vy = -120;
  const ball2 = world.spawnBall(420, 300, 'metal');
  ball2.vx = 380;
  ball2.vy = 40;
  world.explode(700, 610);
  runSeconds(world, 1.5);
  world.setMessage('Tower Topple — the tower is coming down!');
}

/** A player-built structure in motion: a nailed plank bridge, a ramp, a rolling wheel. */
function stageBuild(world, random) {
  buildSandbox(world, random);
  // A little house: two upright planks with a roof plank nailed across them.
  world.spawnPlank(520, 664, 520, 520);
  world.spawnPlank(660, 664, 660, 520);
  world.spawnPlank(500, 512, 680, 512);
  // A ramp with a wheel rolling down it, and two balls in the air.
  world.spawnPlank(140, 620, 430, 470);
  const wheel = world.spawnWheel(180, 560);
  if (wheel) { wheel.vx = 60; wheel.vy = -40; }
  const ball = world.spawnBall(900, 300, 'rubber');
  ball.vx = -160;
  const ball2 = world.spawnBall(700, 180, 'metal');
  ball2.vx = 120;
  ball2.vy = 60;
  runSeconds(world, 0.9);
  world.setMessage('Free Sandbox — built, nailed and rolling.');
}

/** The bridge challenge mid-crossing: planks nailed end to end, ball over the river. */
function stageBridge(world, random) {
  buildBridge(world, random);
  // Planks flush with the cliff tops (centre y 524, top at 516): the ball rolls
  // straight on. Each end stops exactly at a cliff corner, where the nail
  // catches it, and the two planks nail to each other mid-gap.
  world.spawnPlank(420, 524, 640, 524);
  world.spawnPlank(640, 524, 860, 524);
  const ball = world.state.bodies.find((b) => b.kind === 'circle' && b.material === 'rubber');
  if (ball) {
    ball.vx = 400;
    ball.vy = -80;
  }
  // 1.05 s was too early: the ball loses a third of its speed spinning up to
  // a roll (vx 400 -> ~260 in 0.15 s, then ~240 px/s), so at 1.05 s it was
  // only at x ~463, just onto the bridge. Freeze when it reaches mid-bridge
  // (bridge 420-860, centre 640): ~1.8 s, still rolling toward the GOAL flag.
  runUntil(world, 3, () => ball && ball.x >= 640);
  world.setMessage('Bridge the Gap — the ball is crossing!');
}

/** The cart mid-flight over the pit, ramp behind it. */
function stageFlight(world, random) {
  buildLaunch(world, random);
  // The ramp the player built: a gentle slope resting on the mesa's edge.
  world.spawnPlank(280, 536, 470, 503);
  world.spawnPlank(470, 503, 620, 470);
  launchCart(world);
  // 0.75 s was too early: the cart was still climbing the ramp (chassis
  // x ~361, on the first plank). The launch itself works — the cart crosses
  // the pit and scores — but the plank lip at the ramp foot knocks its speed
  // down (chassis vx 221 -> ~60 at t ~0.25 s, front wheel kicked up), so it
  // needs ~1.15 s to clear the ramp end (x 620). Freeze once the chassis is
  // past the ramp and over the pit: first step with x >= 650, ~1.17 s, both
  // wheels airborne, GOAL flag ahead.
  runUntil(world, 2, () => {
    const cart = world.state.cart;
    return cart && cart.chassis.x >= 650;
  });
  world.setMessage('Ramp Run — the cart is flying!');
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * Any other name stages the collapse scene.
 */
export function stageShot(name, world, random) {
  if (name === 'build') stageBuild(world, random);
  else if (name === 'bridge') stageBridge(world, random);
  else if (name === 'flight') stageFlight(world, random);
  else stageCollapse(world, random);
  return { screen: SCREEN_PLAY };
}
