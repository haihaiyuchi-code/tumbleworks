// A small hand-written 2D rigid-body engine: circles and rectangles, gravity, SAT
// collision, sequential-impulse solving with friction, and breakable pin joints.
// No libraries, no browser in here: it works on plain body objects, so the world can
// step it headlessly for the screenshot scenes too.

import { GRAVITY, MATERIALS, SOLVER_PASSES, SUBSTEPS } from './config.js';

let nextId = 1;

function materialProps(material) {
  return MATERIALS[material] ?? MATERIALS.wood;
}

/** Create a dynamic circle body. */
export function createCircle(x, y, radius, material) {
  const props = materialProps(material);
  const area = Math.PI * radius * radius;
  const mass = area * props.density;
  return {
    id: nextId++, kind: 'circle', x, y, vx: 0, vy: 0, angle: 0, av: 0,
    r: radius, w: radius * 2, h: radius * 2,
    mass, invMass: 1 / mass,
    inertia: 0.5 * mass * radius * radius, invInertia: 1 / (0.5 * mass * radius * radius),
    restitution: props.restitution, friction: props.friction, material,
    isStatic: false, damage: 0, dead: false, seed: (nextId * 7919) % 1000,
  };
}

/** Create a dynamic rectangle body, centred at (x, y), rotated by `angle`. */
export function createBox(x, y, w, h, angle, material) {
  const props = materialProps(material);
  const mass = w * h * props.density;
  const inertia = (mass * (w * w + h * h)) / 12;
  return {
    id: nextId++, kind: 'box', x, y, vx: 0, vy: 0, angle, av: 0,
    r: 0, w, h,
    mass, invMass: 1 / mass,
    inertia, invInertia: 1 / inertia,
    restitution: props.restitution, friction: props.friction, material,
    isStatic: false, damage: 0, dead: false, seed: (nextId * 7919) % 1000,
  };
}

/** Create an immovable rectangle body (ground, walls, cliffs). */
export function createStaticBox(x, y, w, h, material) {
  const body = createBox(x, y, w, h, 0, material ?? 'stone');
  body.isStatic = true;
  body.invMass = 0;
  body.invInertia = 0;
  body.mass = Infinity;
  body.inertia = Infinity;
  return body;
}

/**
 * A pin joint: the two local anchor points are held together until it breaks.
 * A soft joint (a wheel axle) corrects slowly, like a suspension, so the wheel
 * can ride over a bump instead of being dragged through it.
 */
export function createJoint(a, b, ax, ay, breakImpulse, soft) {
  // Local anchors, relative to each body's centre, in the body's own frame.
  const la = toLocal(a, ax, ay);
  const lb = toLocal(b, ax, ay);
  return { a, b, la, lb, breakImpulse, broken: false, load: 0, soft: !!soft };
}

export function toLocal(body, wx, wy) {
  const dx = wx - body.x;
  const dy = wy - body.y;
  const c = Math.cos(-body.angle);
  const s = Math.sin(-body.angle);
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

export function toWorld(body, lx, ly) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  return { x: body.x + lx * c - ly * s, y: body.y + lx * s + ly * c };
}

function boxCorners(body) {
  const hw = body.w / 2;
  const hh = body.h / 2;
  return [
    toWorld(body, -hw, -hh),
    toWorld(body, hw, -hh),
    toWorld(body, hw, hh),
    toWorld(body, -hw, hh),
  ];
}

function boxAxes(body) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  return [{ x: c, y: s }, { x: -s, y: c }];
}

function projectBox(body, axis) {
  const corners = boxCorners(body);
  let min = Infinity;
  let max = -Infinity;
  for (const p of corners) {
    const d = p.x * axis.x + p.y * axis.y;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return { min, max };
}

function pointInBox(px, py, body) {
  const local = toLocal(body, px, py);
  return Math.abs(local.x) <= body.w / 2 + 0.5 && Math.abs(local.y) <= body.h / 2 + 0.5;
}

/** Depth of a point inside a box, measured as distance to the nearest face. */
function pointDepth(px, py, body) {
  const local = toLocal(body, px, py);
  return Math.min(body.w / 2 - Math.abs(local.x), body.h / 2 - Math.abs(local.y));
}

function cross2(rx, ry, fx, fy) {
  return rx * fy - ry * fx;
}

/**
 * One contact between two bodies. `contacts` is filled with
 * {a, b, px, py, nx, ny, pen, restitution, friction, key}. `key` names the
 * contact point for warm starting: the body pair plus the point's index.
 */
function collide(a, b, contacts) {
  const before = contacts.length;
  const pairKey = a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`;
  if (a.kind === 'circle' && b.kind === 'circle') collideCircles(a, b, contacts);
  else if (a.kind === 'circle') collideCircleBox(a, b, contacts);
  else if (b.kind === 'circle') {
    collideCircleBox(b, a, contacts);
    // Swap the pair order so `a` stays the first body in every contact.
    for (let i = before; i < contacts.length; i++) {
      const c = contacts[i];
      const t = c.a; c.a = c.b; c.b = t;
      c.nx = -c.nx; c.ny = -c.ny;
    }
  } else collideBoxes(a, b, contacts);
  for (let i = before; i < contacts.length; i++) contacts[i].key = `${pairKey}:${i - before}`;
}

function collideCircles(a, b, contacts) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const distSq = dx * dx + dy * dy;
  const sum = a.r + b.r;
  if (distSq >= sum * sum) return;
  const dist = Math.sqrt(distSq) || 0.0001;
  contacts.push({
    a, b,
    px: a.x + (dx / dist) * a.r, py: a.y + (dy / dist) * a.r,
    nx: dx / dist, ny: dy / dist, pen: sum - dist,
    restitution: Math.max(a.restitution, b.restitution),
    friction: Math.sqrt(a.friction * b.friction),
  });
}

function collideCircleBox(circle, box, contacts) {
  const local = toLocal(box, circle.x, circle.y);
  const hw = box.w / 2;
  const hh = box.h / 2;
  const cx = Math.max(-hw, Math.min(hw, local.x));
  const cy = Math.max(-hh, Math.min(hh, local.y));
  const closest = toWorld(box, cx, cy);
  // The contact normal points from the circle (a) to the box (b), as in the
  // other collision pairs: the solver pushes `a` along -n and `b` along +n.
  let dx = closest.x - circle.x;
  let dy = closest.y - circle.y;
  let distSq = dx * dx + dy * dy;
  if (distSq >= circle.r * circle.r) return;
  let nx;
  let ny;
  let pen;
  if (distSq > 0.000001) {
    const dist = Math.sqrt(distSq);
    nx = dx / dist; ny = dy / dist;
    pen = circle.r - dist;
  } else {
    // Centre inside the box: push out along the shallowest axis, normal still
    // from the circle toward the box.
    const exitX = hw - Math.abs(local.x);
    const exitY = hh - Math.abs(local.y);
    const axes = boxAxes(box);
    if (exitX < exitY) {
      const sign = local.x >= 0 ? 1 : -1;
      nx = -axes[0].x * sign; ny = -axes[0].y * sign;
      pen = circle.r + exitX;
    } else {
      const sign = local.y >= 0 ? 1 : -1;
      nx = -axes[1].x * sign; ny = -axes[1].y * sign;
      pen = circle.r + exitY;
    }
  }
  contacts.push({
    a: circle, b: box,
    px: closest.x, py: closest.y,
    nx, ny, pen,
    restitution: Math.max(circle.restitution, box.restitution),
    friction: Math.sqrt(circle.friction * box.friction),
  });
}

function collideBoxes(a, b, contacts) {
  const axes = [...boxAxes(a), ...boxAxes(b)];
  let minOverlap = Infinity;
  let minAxis = null;
  for (const axis of axes) {
    const pa = projectBox(a, axis);
    const pb = projectBox(b, axis);
    const overlap = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
    if (overlap <= 0) return;
    if (overlap < minOverlap) {
      minOverlap = overlap;
      minAxis = axis;
    }
  }
  // Normal points from A to B.
  let nx = minAxis.x;
  let ny = minAxis.y;
  if ((b.x - a.x) * nx + (b.y - a.y) * ny < 0) { nx = -nx; ny = -ny; }

  // Contact points: the vertices of each box inside the other. Take the two
  // extremes along the contact tangent, so the manifold spans the whole face:
  // two points on the same side would torque the stack apart.
  const points = [];
  for (const p of boxCorners(a)) {
    if (pointInBox(p.x, p.y, b)) points.push(p);
  }
  for (const p of boxCorners(b)) {
    if (pointInBox(p.x, p.y, a)) points.push(p);
  }
  let chosen;
  if (points.length === 0) {
    // Boxes overlap but no vertex is inside the other (edge crossing): use the
    // midpoint between the centres.
    chosen = [{ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }];
  } else {
    const tx = -ny;
    const ty = nx;
    let minP = points[0];
    let maxP = points[0];
    let minV = Infinity;
    let maxV = -Infinity;
    for (const p of points) {
      const v = p.x * tx + p.y * ty;
      if (v < minV) { minV = v; minP = p; }
      if (v > maxV) { maxV = v; maxP = p; }
    }
    chosen = [minP];
    if (maxP !== minP) chosen.push(maxP);
  }
  for (const p of chosen) {
    contacts.push({
      a, b,
      px: p.x, py: p.y,
      nx, ny, pen: Math.max(minOverlap, 0.5),
      restitution: Math.max(a.restitution, b.restitution),
      friction: Math.sqrt(a.friction * b.friction),
    });
  }
}

/** Apply a linear + angular impulse to a body at a world point. */
function applyImpulse(body, ix, iy, px, py) {
  if (body.isStatic) return;
  body.vx += ix * body.invMass;
  body.vy += iy * body.invMass;
  const rx = px - body.x;
  const ry = py - body.y;
  body.av += cross2(rx, ry, ix, iy) * body.invInertia;
}

function solveContact(c, h, events, useBias, warmEntry) {
  const { a, b } = c;
  const rAx = c.px - a.x;
  const rAy = c.py - a.y;
  const rBx = c.px - b.x;
  const rBy = c.py - b.y;

  // Relative velocity at the contact point.
  const rvx = (b.vx + -b.av * rBy) - (a.vx + -a.av * rAy);
  const rvy = (b.vy + b.av * rBx) - (a.vy + a.av * rAx);
  const vn = rvx * c.nx + rvy * c.ny;
  // A velocity bias that gently pushes penetrating contacts apart, applied only
  // on the first solver pass: this is what keeps a tall stack calm instead of
  // jittering it to pieces. The target normal velocity is -e*vn + bias (bias
  // positive, separating), so the impulse is (bias - vn*(1+e)) / kn.
  const bias = useBias ? 0.2 * Math.max(0, c.pen - 0.5) / h : 0;
  const rnA = cross2(rAx, rAy, c.nx, c.ny);
  const rnB = cross2(rBx, rBy, c.nx, c.ny);
  const kn = a.invMass + b.invMass + a.invInertia * rnA * rnA + b.invInertia * rnB * rnB;
  if (kn === 0) return;
  const restitution = vn < -120 ? c.restitution : 0;
  let jn = (bias - vn * (1 + restitution)) / kn;
  // Warm starting: keep the accumulated normal impulse, clamped at zero, and
  // apply only the change. The accumulation is what lets a chain of contacts
  // converge instead of leaving a residual at every level. A separating
  // contact still runs this so its accumulation decays back to zero.
  if (warmEntry) {
    const next = Math.max(0, warmEntry.jn + jn);
    jn = next - warmEntry.jn;
    warmEntry.jn = next;
  } else if (jn <= 0) {
    return;
  }
  if (jn === 0) {
    // No normal change: friction still needs its solve below, with a zero cap.
  }
  applyImpulse(a, -c.nx * jn, -c.ny * jn, c.px, c.py);
  applyImpulse(b, c.nx * jn, c.ny * jn, c.px, c.py);
  if (jn > 260 && events) events.push({ type: 'impact', x: c.px, y: c.py, mag: jn });

  // Friction, clamped by the accumulated normal impulse.
  const tx = -c.ny;
  const ty = c.nx;
  const rvx2 = (b.vx + -b.av * rBy) - (a.vx + -a.av * rAy);
  const rvy2 = (b.vy + b.av * rBx) - (a.vy + a.av * rAx);
  const vt = rvx2 * tx + rvy2 * ty;
  const rtA = cross2(rAx, rAy, tx, ty);
  const rtB = cross2(rBx, rBy, tx, ty);
  const kt = a.invMass + b.invMass + a.invInertia * rtA * rtA + b.invInertia * rtB * rtB;
  if (kt === 0) return;
  let jt = -vt / kt;
  if (warmEntry) {
    const maxFriction = c.friction * warmEntry.jn;
    const next = Math.max(-maxFriction, Math.min(maxFriction, warmEntry.jt + jt));
    jt = next - warmEntry.jt;
    warmEntry.jt = next;
  } else {
    const maxFriction = c.friction * jn;
    jt = Math.max(-maxFriction, Math.min(maxFriction, jt));
  }
  if (jt === 0) return;
  applyImpulse(a, -tx * jt, -ty * jt, c.px, c.py);
  applyImpulse(b, tx * jt, ty * jt, c.px, c.py);
}

function solveJoint(joint, h, events) {
  const { a, b } = joint;
  if (joint.broken || (a.isStatic && b.isStatic)) return;
  const pa = toWorld(a, joint.la.x, joint.la.y);
  const pb = toWorld(b, joint.lb.x, joint.lb.y);
  const cx = pb.x - pa.x;
  const cy = pb.y - pa.y;
  const rAx = pa.x - a.x;
  const rAy = pa.y - a.y;
  const rBx = pb.x - b.x;
  const rBy = pb.y - b.y;

  const rvx = (b.vx + -b.av * rBy) - (a.vx + -a.av * rAy);
  const rvy = (b.vy + b.av * rBx) - (a.vy + a.av * rAx);

  // Effective mass matrix K (2x2) for the point-to-point constraint.
  const invM = a.invMass + b.invMass;
  const k11 = invM + a.invInertia * rAy * rAy + b.invInertia * rBy * rBy;
  const k22 = invM + a.invInertia * rAx * rAx + b.invInertia * rBx * rBx;
  const k12 = -(a.invInertia * rAx * rAy + b.invInertia * rBx * rBy);
  const det = k11 * k22 - k12 * k12;
  if (Math.abs(det) < 1e-9) return;

  // Baumgarte bias pulls the anchors back together. A soft joint pulls gently,
  // so a wheel can deflect over a bump instead of being dragged through it.
  const beta = joint.soft ? 0.08 : 0.2;
  const bx = rvx + (beta / h) * cx;
  const by = rvy + (beta / h) * cy;
  const lx = (-k22 * bx + k12 * by) / det;
  const ly = (k12 * bx - k11 * by) / det;
  // The load is the raw impulse the joint had to carry this substep: a resting
  // joint carries only its bodies' weight (~tens), a hard hit carries thousands.
  joint.load += Math.hypot(lx, ly);

  applyImpulse(a, -lx, -ly, pa.x, pa.y);
  applyImpulse(b, lx, ly, pb.x, pb.y);
}

function correctPositions(contacts) {
  const percent = 0.2;
  const slop = 0.5;
  for (const c of contacts) {
    const totalInv = c.a.invMass + c.b.invMass;
    if (totalInv === 0) continue;
    const correction = (Math.max(c.pen - slop, 0) / totalInv) * percent;
    const ax = -c.nx * correction * c.a.invMass;
    const ay = -c.ny * correction * c.a.invMass;
    const bx = c.nx * correction * c.b.invMass;
    const by = c.ny * correction * c.b.invMass;
    if (!c.a.isStatic) { c.a.x += ax; c.a.y += ay; }
    if (!c.b.isStatic) { c.b.x += bx; c.b.y += by; }
  }
}

/**
 * Advance the bodies one fixed step. `bodies` are all bodies (static included),
 * `joints` the pin joints, `events` collects impact/break reports for sound and
 * particles. Gravity is applied here unless `gravityOn` is false.
 *
 * A body that ends the step nearly still while touching something (or hanging
 * from a joint) has its velocity zeroed: a sequential-impulse solver leaves a
 * small residual creep on every resting contact, and without this a tall stack
 * leans itself over. A body that is grabbed, falling, or moving is never frozen.
 */
export function stepPhysics(bodies, joints, dt, gravityOn, events, warm) {
  const warmMap = warm ?? new Map();
  const h = dt / SUBSTEPS;
  const touched = new Set();
  const seenKeys = new Set();
  for (let s = 0; s < SUBSTEPS; s++) {
    for (const body of bodies) {
      if (body.isStatic || body.dead) continue;
      if (gravityOn) body.vy += GRAVITY * h;
      // Mild air drag keeps wild spins from lasting forever.
      body.vx *= 0.9995;
      body.vy *= 0.9995;
      body.av *= 0.999;
    }
    // Broad phase: brute force is fine under ~140 bodies.
    const contacts = [];
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i];
      if (a.dead) continue;
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j];
        if (b.dead) continue;
        if (a.isStatic && b.isStatic) continue;
        // Cheap AABB reject.
        const ra = a.kind === 'circle' ? a.r : Math.hypot(a.w, a.h) / 2;
        const rb = b.kind === 'circle' ? b.r : Math.hypot(b.w, b.h) / 2;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const reach = ra + rb;
        if (dx * dx + dy * dy > reach * reach) continue;
        collide(a, b, contacts);
      }
    }
    // Warm start: re-apply the previous step's accumulated impulses before
    // solving, so a resting contact starts at its solution instead of from zero.
    for (const c of contacts) {
      const entry = warmMap.get(c.key);
      if (!entry || (entry.jn === 0 && entry.jt === 0)) continue;
      seenKeys.add(c.key);
      const tx = -c.ny;
      const ty = c.nx;
      const ix = -(c.nx * entry.jn + tx * entry.jt);
      const iy = -(c.ny * entry.jn + ty * entry.jt);
      applyImpulse(c.a, ix, iy, c.px, c.py);
      applyImpulse(c.b, -ix, -iy, c.px, c.py);
    }
    for (let pass = 0; pass < SOLVER_PASSES; pass++) {
      for (const c of contacts) {
        let entry = warmMap.get(c.key);
        if (!entry) {
          entry = { jn: 0, jt: 0 };
          warmMap.set(c.key, entry);
        }
        seenKeys.add(c.key);
        solveContact(c, h, pass === 0 ? events : null, pass === 0, entry);
      }
      for (const joint of joints) solveJoint(joint, h, events);
    }
    correctPositions(contacts);
    for (const c of contacts) {
      touched.add(c.a);
      touched.add(c.b);
    }
    for (const joint of joints) {
      if (!joint.broken) {
        touched.add(joint.a);
        touched.add(joint.b);
      }
    }
    for (const joint of joints) {
      if (!joint.broken && joint.load > joint.breakImpulse) {
        joint.broken = true;
        if (events) {
          const pa = toWorld(joint.a, joint.la.x, joint.la.y);
          events.push({ type: 'break', x: pa.x, y: pa.y, mag: joint.load });
        }
      }
      joint.load = 0;
    }
    for (const body of bodies) {
      if (body.isStatic || body.dead) continue;
      body.x += body.vx * h;
      body.y += body.vy * h;
      body.angle += body.av * h;
    }
  }
  // Drop warm entries for contacts that no longer exist.
  for (const key of warmMap.keys()) {
    if (!seenKeys.has(key)) warmMap.delete(key);
  }
  // Freeze the nearly-still supported bodies, so solver creep cannot lean a stack.
  for (const body of bodies) {
    if (body.isStatic || body.dead || body.held) continue;
    if (!touched.has(body)) continue;
    if (Math.abs(body.vx) < 1.5 && Math.abs(body.vy) < 1.5 && Math.abs(body.av) < 0.03) {
      body.vx = 0;
      body.vy = 0;
      body.av = 0;
    }
  }
}
