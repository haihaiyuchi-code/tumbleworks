// The game's state: bodies, joints, particles, score, the grab spring, explosions and
// the per-level goal checks. No drawing and no DOM in here; the renderer paints this,
// the input layer drives it, and levels.js fills it.

import { FIELD, MAX_BODIES, SPAWN, STEP } from './config.js';
import { createBox, createCircle, createJoint, createStaticBox, stepPhysics, toWorld } from './physics.js';

export const EVENT_LEVEL_DONE = 1;
export const EVENT_SPLASH = 2;

function makeParticle(x, y, vx, vy, life, size, color, shape) {
  return { x, y, vx, vy, life, maxLife: life, size, color, shape: shape ?? 'dot', rot: 0, vr: 0 };
}

export function createWorld(random) {
  const bodies = [];
  const joints = [];
  const particles = [];
  const texts = [];
  const warm = new Map();
  const state = {
    bodies, joints, particles, texts,
    score: 0,
    levelId: 'sandbox',
    levelName: 'Free Sandbox',
    levelGoal: '',
    levelDone: false,
    levelDoneAt: 0,
    time: 0,
    paused: false,
    gravityOn: true,
    shake: 0,
    flash: 0,
    bombsLeft: Infinity,
    planksLeft: Infinity,
    ballsLeft: Infinity,
    goalZone: null,
    waterY: null,
    cart: null,
    towerBlocks: [],
    launchStartX: 0,
    launchBoost: 0,
    bestDistance: 0,
    message: '',
    messageAt: 0,
  };
  let grab = null; // { body, lx, ly, tx, ty }
  let events = [];

  function addBody(body) {
    if (bodies.filter((b) => !b.isStatic && !b.dead).length >= MAX_BODIES) return null;
    bodies.push(body);
    return body;
  }

  function ground() {
    addBody(createStaticBox(FIELD.width / 2, FIELD.groundY + 28, FIELD.width + 400, 56, 'stone'));
    addBody(createStaticBox(-14, FIELD.height / 2, 28, FIELD.height * 2, 'stone'));
    addBody(createStaticBox(FIELD.width + 14, FIELD.height / 2, 28, FIELD.height * 2, 'stone'));
  }

  function clear() {
    bodies.length = 0;
    joints.length = 0;
    particles.length = 0;
    texts.length = 0;
    warm.clear();
    grab = null;
    state.score = 0;
    state.levelDone = false;
    state.levelDoneAt = 0;
    state.time = 0;
    state.shake = 0;
    state.flash = 0;
    state.bombsLeft = Infinity;
    state.planksLeft = Infinity;
    state.ballsLeft = Infinity;
    state.goalZone = null;
    state.waterY = null;
    state.cart = null;
    state.towerBlocks = [];
    state.bestDistance = 0;
    state.message = '';
  }

  function burst(x, y, count, colors, speed, life, shape) {
    for (let i = 0; i < count; i++) {
      const a = random() * Math.PI * 2;
      const v = speed * (0.3 + random() * 0.7);
      particles.push(makeParticle(
        x, y,
        Math.cos(a) * v, Math.sin(a) * v - speed * 0.25,
        life * (0.5 + random() * 0.5),
        2 + random() * 5,
        colors[Math.floor(random() * colors.length)],
        shape,
      ));
    }
    if (particles.length > 400) particles.splice(0, particles.length - 400);
  }

  function floatText(x, y, text, color) {
    texts.push({ x, y, text, color: color ?? '#f2c94c', life: 1.4 });
  }

  function addScore(points, x, y, label) {
    state.score += points;
    if (x !== undefined) floatText(x, y, `+${points}${label ? ' ' + label : ''}`);
  }

  function spawnBall(x, y, material) {
    const body = addBody(createCircle(x, y, SPAWN.ballRadius, material ?? 'rubber'));
    return body;
  }

  function spawnBox(x, y, material) {
    return addBody(createBox(x, y, SPAWN.boxSize, SPAWN.boxSize, 0, material ?? 'wood'));
  }

  function spawnStone(x, y) {
    return addBody(createBox(x, y, SPAWN.stoneSize, SPAWN.stoneSize, 0, 'stone'));
  }

  function spawnWheel(x, y) {
    const wheel = addBody(createCircle(x, y, SPAWN.wheelRadius, 'rubber'));
    if (!wheel) return null;
    // A wheel dropped onto a plank or box gets an axle pin so it can roll as a vehicle.
    for (const other of bodies) {
      if (other === wheel || other.isStatic || other.dead) continue;
      const dx = other.x - x;
      const dy = other.y - y;
      const reach = Math.hypot(other.w, other.h) / 2 + SPAWN.wheelRadius;
      if (dx * dx + dy * dy < reach * reach) {
        joints.push(createJoint(wheel, other, x, y, 900, true));
        break;
      }
    }
    return wheel;
  }

  /** A plank drawn from (x1, y1) to (x2, y2); its ends nail onto whatever they touch. */
  function spawnPlank(x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    let length = Math.hypot(dx, dy);
    if (length < SPAWN.plankMinLength) return null;
    if (length > SPAWN.plankMaxLength) {
      const k = SPAWN.plankMaxLength / length;
      x2 = x1 + dx * k;
      y2 = y1 + dy * k;
      length = SPAWN.plankMaxLength;
    }
    const plank = addBody(createBox(
      (x1 + x2) / 2, (y1 + y2) / 2,
      length, SPAWN.plankThickness,
      Math.atan2(dy, dx), 'wood',
    ));
    if (!plank) return null;
    // Nail each end to the first body it overlaps, so structures hold together.
    // A nail is two pins — at the end and 28 px along the plank — so a nailed
    // plank cannot spin around its nail like a diving board; a ramp stays a ramp.
    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2;
    for (const [ex, ey] of [[x1, y1], [x2, y2]]) {
      const dx = cx - ex;
      const dy = cy - ey;
      const len = Math.hypot(dx, dy) || 1;
      const ix = ex + (dx / len) * 28;
      const iy = ey + (dy / len) * 28;
      for (const other of bodies) {
        if (other === plank || other.dead) continue;
        if (other.kind === 'circle') {
          const d = Math.hypot(other.x - ex, other.y - ey);
          if (d < other.r + 10) {
            joints.push(createJoint(plank, other, ex, ey, 4000));
            joints.push(createJoint(plank, other, ix, iy, 4000));
            break;
          }
        } else {
          const dxl = ex - other.x;
          const dyl = ey - other.y;
          const c = Math.cos(-other.angle);
          const s = Math.sin(-other.angle);
          const lx = dxl * c - dyl * s;
          const ly = dxl * s + dyl * c;
          if (Math.abs(lx) <= other.w / 2 + 8 && Math.abs(ly) <= other.h / 2 + 8) {
            joints.push(createJoint(plank, other, ex, ey, 4000));
            joints.push(createJoint(plank, other, ix, iy, 4000));
            break;
          }
        }
      }
    }
    return plank;
  }

  function removeBody(body) {
    if (body.isStatic) return false;
    body.dead = true;
    for (const joint of joints) {
      if (joint.a === body || joint.b === body) joint.broken = true;
    }
    burst(body.x, body.y, 14, ['#c9c2b4', '#8a5a28', '#e8e0d0'], 160, 0.6, 'chip');
    return true;
  }

  function explode(x, y) {
    state.shake = Math.max(state.shake, 16);
    state.flash = 0.5;
    burst(x, y, 42, ['#ff9d3c', '#ff5a2a', '#ffd23c', '#5a5a5a'], 520, 0.9, 'dot');
    burst(x, y, 16, ['#8a5a28', '#6b4a2f', '#3a3f46'], 300, 1.1, 'chip');
    for (const body of bodies) {
      if (body.isStatic || body.dead) continue;
      const dx = body.x - x;
      const dy = body.y - y;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist > SPAWN.bombRadius + 60) continue;
      const falloff = Math.max(0, 1 - dist / (SPAWN.bombRadius + 60));
      const push = SPAWN.bombImpulse * falloff;
      body.vx += (dx / dist) * push;
      body.vy += (dy / dist) * push - push * 0.35;
      body.av += (random() - 0.5) * 14 * falloff;
      body.damage = Math.min(1, body.damage + falloff * 0.55);
    }
    for (const joint of joints) {
      if (joint.broken) continue;
      const pa = toWorld(joint.a, joint.la.x, joint.la.y);
      if (Math.hypot(pa.x - x, pa.y - y) < SPAWN.bombRadius) {
        joint.broken = true;
        events.push({ type: 'break', x: pa.x, y: pa.y, mag: 800 });
      }
    }
    events.push({ type: 'boom', x, y, mag: 1 });
  }

  function startGrab(body, px, py) {
    const local = { x: 0, y: 0 };
    const dx = px - body.x;
    const dy = py - body.y;
    const c = Math.cos(-body.angle);
    const s = Math.sin(-body.angle);
    local.x = dx * c - dy * s;
    local.y = dx * s + dy * c;
    body.held = true;
    grab = { body, lx: local.x, ly: local.y, tx: px, ty: py };
  }

  function moveGrab(px, py) {
    if (grab) { grab.tx = px; grab.ty = py; }
  }

  function endGrab() {
    if (grab) grab.body.held = false;
    grab = null;
  }

  function bodyAt(px, py) {
    // Topmost first: later bodies were drawn last.
    for (let i = bodies.length - 1; i >= 0; i--) {
      const body = bodies[i];
      if (body.dead) continue;
      if (body.kind === 'circle') {
        if (Math.hypot(body.x - px, body.y - py) <= body.r) return body;
      } else {
        const dx = px - body.x;
        const dy = py - body.y;
        const c = Math.cos(-body.angle);
        const s = Math.sin(-body.angle);
        const lx = dx * c - dy * s;
        const ly = dx * s + dy * c;
        if (Math.abs(lx) <= body.w / 2 && Math.abs(ly) <= body.h / 2) return body;
      }
    }
    return null;
  }

  function applyGrab(h) {
    if (!grab || grab.body.dead) return;
    const body = grab.body;
    if (body.isStatic) { grab = null; return; }
    const p = toWorld(body, grab.lx, grab.ly);
    const dx = grab.tx - p.x;
    const dy = grab.ty - p.y;
    const stiffness = 26;
    const damping = 4;
    const rvx = body.vx + -body.av * (p.y - body.y);
    const rvy = body.vy + body.av * (p.x - body.x);
    let fx = dx * stiffness - rvx * damping;
    let fy = dy * stiffness - rvy * damping;
    const maxF = 9000;
    const mag = Math.hypot(fx, fy);
    if (mag > maxF) { fx *= maxF / mag; fy *= maxF / mag; }
    body.vx += fx * body.invMass * h;
    body.vy += fy * body.invMass * h;
    body.av += ((p.x - body.x) * fy - (p.y - body.y) * fx) * body.invInertia * h;
  }

  function checkLevelGoals() {
    if (state.levelDone) return 0;
    if (state.levelId === 'tower') {
      let down = 0;
      for (const entry of state.towerBlocks) {
        const b = entry.body;
        if (b.dead) { down++; continue; }
        if (Math.hypot(b.x - entry.x, b.y - entry.y) > 110 || b.y > FIELD.groundY - 40) down++;
      }
      if (down >= 8) {
        state.levelDone = true;
        state.levelDoneAt = state.time;
        addScore(500, 640, 300, 'Tower down!');
        return EVENT_LEVEL_DONE;
      }
    } else if (state.levelId === 'bridge') {
      const zone = state.goalZone;
      if (zone) {
        for (const body of bodies) {
          if (body.dead || body.kind !== 'circle' || body.material !== 'rubber') continue;
          if (body.x > zone.x && body.x < zone.x + zone.w && body.y > zone.y && body.y < zone.y + zone.h) {
            state.levelDone = true;
            state.levelDoneAt = state.time;
            addScore(800, body.x, body.y - 40, 'Crossed!');
            return EVENT_LEVEL_DONE;
          }
        }
      }
    } else if (state.levelId === 'launch') {
      const cart = state.cart;
      if (cart && !cart.chassis.dead) {
        const dist = Math.max(0, cart.chassis.x - state.launchStartX);
        state.bestDistance = Math.max(state.bestDistance, dist);
        const zone = state.goalZone;
        if (zone && cart.chassis.x > zone.x && cart.chassis.y < zone.y + zone.h + 60 && cart.chassis.y > zone.y - 200) {
          state.levelDone = true;
          state.levelDoneAt = state.time;
          addScore(700 + Math.round(state.bestDistance), cart.chassis.x, cart.chassis.y - 60, 'Landed!');
          return EVENT_LEVEL_DONE;
        }
      }
    }
    return 0;
  }

  function step(dt) {
    state.time += dt;
    events = [];
    if (!state.paused) {
      // A launch in progress pushes the cart forward; the ramp does the rest.
      if (state.launchBoost > 0 && state.cart && !state.cart.chassis.dead) {
        state.cart.chassis.vx = Math.min(state.cart.chassis.vx + 3000 * dt, 1000);
        state.launchBoost -= dt;
      }
      applyGrab(dt);
      stepPhysics(bodies, joints, dt, state.gravityOn, events, warm);
      // Impacts chip bodies and kick up dust; breaks score points.
      for (const event of events) {
        if (event.type === 'impact' && event.mag > 700) {
          burst(event.x, event.y, 3, ['#d8cfc0', '#b8ac96'], 90, 0.5, 'dot');
        } else if (event.type === 'break') {
          burst(event.x, event.y, 12, ['#b07a3f', '#8a5a28', '#d29a5b'], 200, 0.7, 'chip');
          addScore(25, event.x, event.y, 'snap!');
        }
      }
      // A ball that falls in the river splashes and is fished back out.
      if (state.waterY !== null) {
        for (const body of bodies) {
          if (body.dead || body.isStatic) continue;
          if (body.y > state.waterY + 10 && body.y < FIELD.height + 40) {
            if (body.kind === 'circle' && body.material === 'rubber' && state.levelId === 'bridge') {
              events.push({ type: 'splash', x: body.x, y: state.waterY, mag: 1 });
              burst(body.x, state.waterY, 18, ['#7fb8e8', '#2f6fb2', '#ffffff'], 220, 0.7, 'dot');
              body.x = 180; body.y = 380; body.vx = 0; body.vy = 0; body.av = 0;
            }
          }
        }
      }
      const goal = checkLevelGoals();
      if (goal) events.push({ type: 'levelDone' });
    }
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.vy += 900 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.99;
      p.rot += p.vr * dt;
    }
    for (let i = texts.length - 1; i >= 0; i--) {
      const t = texts[i];
      t.life -= dt;
      t.y -= 34 * dt;
      if (t.life <= 0) texts.splice(i, 1);
    }
    for (let i = bodies.length - 1; i >= 0; i--) {
      if (bodies[i].dead) bodies.splice(i, 1);
    }
    for (let i = joints.length - 1; i >= 0; i--) {
      if (joints[i].broken) joints.splice(i, 1);
    }
    state.shake = Math.max(0, state.shake - dt * 34);
    state.flash = Math.max(0, state.flash - dt * 1.8);
    return events;
  }

  function setMessage(text) {
    state.message = text;
    state.messageAt = state.time;
  }

  return {
    state, ground, clear,
    spawnBall, spawnBox, spawnStone, spawnWheel, spawnPlank,
    removeBody, explode, bodyAt,
    startGrab, moveGrab, endGrab,
    burst, floatText, addScore, setMessage,
    step,
  };
}
