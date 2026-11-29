// The four scenes: a free sandbox plus three small challenges with a goal, a score
// and a visible result. Each builder fills a fresh world; the goal checks live in
// world.js and read what the builders record here.

import { FIELD } from './config.js';
import { createBox, createCircle, createJoint, createStaticBox } from './physics.js';

function addBody(world, body) {
  world.state.bodies.push(body);
  return body;
}

/** Free Sandbox: a starter stack and a seesaw so the first frame is already alive. */
export function buildSandbox(world, random) {
  world.clear();
  const s = world.state;
  s.levelId = 'sandbox';
  s.levelName = 'Free Sandbox';
  s.levelGoal = 'Build anything. Smash it. Build it better.';
  world.ground();
  // A little pyramid to knock over.
  for (let row = 0; row < 3; row++) {
    const count = 3 - row;
    for (let i = 0; i < count; i++) {
      addBody(world, createBox(
        880 + (i - (count - 1) / 2) * 60 + (random() - 0.5) * 4,
        FIELD.groundY - 28 - row * 57,
        56, 56, (random() - 0.5) * 0.03, 'wood',
      ));
    }
  }
  addBody(world, createCircle(1060, FIELD.groundY - 22, 22, 'rubber'));
  addBody(world, createCircle(180, FIELD.groundY - 22, 22, 'metal'));
  // A seesaw: a plank pinned to a stone fulcrum.
  const fulcrum = addBody(world, createBox(420, FIELD.groundY - 24, 48, 48, 0, 'stone'));
  const plank = addBody(world, createBox(420, FIELD.groundY - 56, 260, 16, 0.12, 'wood'));
  world.state.joints.push(createJoint(plank, fulcrum, 420, FIELD.groundY - 48, 2000));
  addBody(world, createBox(330, FIELD.groundY - 84, 56, 56, 0, 'wood'));
}

/** Tower Topple: a tall tower on a platform; knock 8 of its 12 blocks down. */
export function buildTower(world, random) {
  world.clear();
  const s = world.state;
  s.levelId = 'tower';
  s.levelName = 'Tower Topple';
  s.levelGoal = 'Knock 8 of the 12 tower blocks down. Bombs: 3. Balls: unlimited.';
  s.bombsLeft = 3;
  world.ground();
  // A wooden platform the tower stands on.
  const platform = addBody(world, createStaticBox(700, FIELD.groundY - 12, 420, 24, 'stone'));
  void platform;
  const blocks = [];
  const cx = 700;
  // Six storeys of two boxes, stacked face to face: the stablest way to pile
  // boxes, so the tower stands until the player knocks it down.
  for (let storey = 0; storey < 6; storey++) {
    const y = FIELD.groundY - 24 - storey * 56;
    const left = addBody(world, createBox(cx - 31 + (random() - 0.5) * 2, y - 28, 60, 56, 0, 'wood'));
    const right = addBody(world, createBox(cx + 31 + (random() - 0.5) * 2, y - 28, 60, 56, 0, 'wood'));
    blocks.push(left, right);
  }
  // A wooden cap plank and a metal ball crown the tower.
  addBody(world, createBox(cx, FIELD.groundY - 24 - 6 * 56 - 8, 170, 16, 0, 'wood'));
  addBody(world, createCircle(cx, FIELD.groundY - 24 - 6 * 56 - 16 - 22, 22, 'metal'));
  s.towerBlocks = blocks.map((body) => ({ body, x: body.x, y: body.y }));
  // A few spare balls on the left, ready to throw.
  addBody(world, createCircle(150, FIELD.groundY - 22, 22, 'rubber'));
  addBody(world, createCircle(210, FIELD.groundY - 22, 22, 'rubber'));
}

/** Bridge the Gap: span the river with planks (8) and roll the ball to the flag. */
export function buildBridge(world, random) {
  world.clear();
  const s = world.state;
  s.levelId = 'bridge';
  s.levelName = 'Bridge the Gap';
  s.levelGoal = 'Build a bridge with 8 planks, then roll the ball to the flag.';
  s.planksLeft = 8;
  s.waterY = 596;
  world.ground();
  // Two cliffs with a river between them. The ground body is replaced visually by
  // the cliffs; the river bed sits below the water line.
  const leftCliff = addBody(world, createStaticBox(210, 590, 420, 148, 'stone'));
  const rightCliff = addBody(world, createStaticBox(1070, 590, 420, 148, 'stone'));
  void leftCliff; void rightCliff;
  // The ball waits on the left cliff.
  addBody(world, createCircle(180, 494, 22, 'rubber'));
  s.goalZone = { x: 1000, y: 420, w: 120, h: 96 };
  void random;
}

/** Ramp Run: build a ramp, launch the cart, and land it on the far side. */
export function buildLaunch(world, random) {
  world.clear();
  const s = world.state;
  s.levelId = 'launch';
  s.levelName = 'Ramp Run';
  s.levelGoal = 'Build a ramp, press Launch, and land the cart past the gap.';
  s.planksLeft = 6;
  s.waterY = null;
  world.ground();
  // Start mesa and landing mesa with a pit between them.
  addBody(world, createStaticBox(160, 600, 320, 128, 'stone'));
  addBody(world, createStaticBox(1080, 600, 400, 128, 'stone'));
  // The cart: a plank chassis on two axle-pinned wheels, resting on the mesa.
  // A wide wheelbase keeps it from tumbling on the ramp. The axles sit 40 px
  // below the chassis centre so the wheels hang just clear of its underside:
  // a wheel rubbing the chassis brakes itself.
  const chassis = addBody(world, createBox(170, 475, 180, 18, 0, 'wood'));
  const wheelA = addBody(world, createCircle(115, 515, 26, 'rubber'));
  const wheelB = addBody(world, createCircle(225, 515, 26, 'rubber'));
  world.state.joints.push(createJoint(wheelA, chassis, 115, 515, 3000));
  world.state.joints.push(createJoint(wheelB, chassis, 225, 515, 3000));
  s.cart = { chassis, wheelA, wheelB };
  s.launchStartX = 170;
  s.goalZone = { x: 950, y: 420, w: 150, h: 116 };
  void random;
}

/** Launch the cart: a sustained push, so it rolls along the ground, climbs the
// player's ramp, and flies off the ramp's end. An instant shove would throw
// it over the ramp without ever using it. */
export function launchCart(world) {
  const cart = world.state.cart;
  if (!cart || cart.chassis.dead) return false;
  world.state.launchBoost = 1.8;
  world.burst(cart.chassis.x, cart.chassis.y + 20, 16, ['#d8cfc0', '#b8ac96'], 180, 0.6, 'dot');
  return true;
}

export const LEVELS = {
  sandbox: { build: buildSandbox, label: 'Free Sandbox' },
  tower: { build: buildTower, label: 'Tower Topple' },
  bridge: { build: buildBridge, label: 'Bridge the Gap' },
  launch: { build: buildLaunch, label: 'Ramp Run' },
};
