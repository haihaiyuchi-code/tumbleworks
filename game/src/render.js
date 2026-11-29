// Drawing only: the world's state in, pixels out. The 1280x720 playfield is scaled
// to fit the canvas and centred. Materials get their own look — wood grain, metal
// rivets, stone speckle, rubber tread — and hard hits leave cracks and dust.

import { FIELD, FONT, MATERIALS, PALETTE } from './config.js';
import { toWorld } from './physics.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';

function seededRand(seed) {
  let a = seed | 0;
  return function rand() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const fonts = new Map();
  let cloudOffset = 0;

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(2, Math.round(rect.width * ratio));
    const height = Math.max(2, Math.round(rect.height * ratio));
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, baseline) {
    if (!fonts.has(size)) fonts.set(size, `bold ${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align ?? 'left';
    context.textBaseline = baseline ?? 'alphabetic';
    context.fillText(value, x, y);
  }

  function drawBackground(state, time) {
    const sky = context.createLinearGradient(0, 0, 0, FIELD.height);
    sky.addColorStop(0, PALETTE.skyTop);
    sky.addColorStop(0.55, PALETTE.skyMid);
    sky.addColorStop(1, PALETTE.skyBottom);
    context.fillStyle = sky;
    context.fillRect(0, 0, FIELD.width, FIELD.height);

    // Sun with a soft halo.
    const sunX = 1090;
    const sunY = 92;
    const halo = context.createRadialGradient(sunX, sunY, 8, sunX, sunY, 90);
    halo.addColorStop(0, 'rgba(255, 236, 170, 0.9)');
    halo.addColorStop(0.35, 'rgba(255, 220, 120, 0.35)');
    halo.addColorStop(1, 'rgba(255, 220, 120, 0)');
    context.fillStyle = halo;
    context.fillRect(sunX - 90, sunY - 90, 180, 180);
    context.fillStyle = '#ffe9a8';
    context.beginPath();
    context.arc(sunX, sunY, 30, 0, Math.PI * 2);
    context.fill();

    // Drifting clouds.
    context.fillStyle = 'rgba(255, 255, 255, 0.85)';
    for (let i = 0; i < 5; i++) {
      const cx = ((i * 317 + cloudOffset * (6 + i * 2)) % 1500) - 110;
      const cy = 70 + i * 42;
      context.beginPath();
      context.ellipse(cx, cy, 52, 16, 0, 0, Math.PI * 2);
      context.ellipse(cx + 34, cy + 6, 38, 13, 0, 0, Math.PI * 2);
      context.ellipse(cx - 36, cy + 7, 32, 11, 0, 0, Math.PI * 2);
      context.fill();
    }

    // Rolling hills behind the playfield.
    context.fillStyle = PALETTE.hillFar;
    context.beginPath();
    context.moveTo(0, FIELD.groundY);
    context.quadraticCurveTo(320, FIELD.groundY - 150, 640, FIELD.groundY - 60);
    context.quadraticCurveTo(960, FIELD.groundY - 130, FIELD.width, FIELD.groundY - 40);
    context.lineTo(FIELD.width, FIELD.groundY);
    context.closePath();
    context.fill();
    context.fillStyle = PALETTE.hillNear;
    context.beginPath();
    context.moveTo(0, FIELD.groundY);
    context.quadraticCurveTo(420, FIELD.groundY - 70, 860, FIELD.groundY - 26);
    context.quadraticCurveTo(1100, FIELD.groundY - 60, FIELD.width, FIELD.groundY - 18);
    context.lineTo(FIELD.width, FIELD.groundY);
    context.closePath();
    context.fill();
  }

  function drawGround(state, time) {
    // The ground slab.
    context.fillStyle = PALETTE.ground;
    context.fillRect(0, FIELD.groundY, FIELD.width, FIELD.height - FIELD.groundY);
    context.fillStyle = 'rgba(0, 0, 0, 0.18)';
    for (let x = 24; x < FIELD.width; x += 74) {
      context.fillRect(x, FIELD.groundY + 22, 26, 5);
      context.fillRect(x + 34, FIELD.groundY + 38, 18, 4);
    }
    // Grass strip on top.
    context.fillStyle = PALETTE.groundTop;
    context.fillRect(0, FIELD.groundY, FIELD.width, 10);
    context.fillStyle = '#4a8f40';
    for (let x = 8; x < FIELD.width; x += 26) {
      context.beginPath();
      context.moveTo(x, FIELD.groundY + 10);
      context.lineTo(x + 5, FIELD.groundY - 4 - (x % 3));
      context.lineTo(x + 10, FIELD.groundY + 10);
      context.closePath();
      context.fill();
    }
    // The river, where the level has one.
    if (state.waterY !== null) {
      const wave = Math.sin(time * 2.2) * 3;
      context.fillStyle = PALETTE.water;
      context.fillRect(420, state.waterY + wave, 440, FIELD.height - state.waterY);
      context.fillStyle = 'rgba(255, 255, 255, 0.35)';
      for (let x = 436; x < 840; x += 64) {
        const y = state.waterY + 8 + Math.sin(time * 2 + x * 0.05) * 3;
        context.fillRect(x, y, 34, 3);
      }
    }
  }

  function drawGoalZone(state, time) {
    const zone = state.goalZone;
    if (!zone) return;
    const pulse = 0.25 + Math.sin(time * 3) * 0.08;
    context.fillStyle = `rgba(242, 201, 76, ${pulse})`;
    context.fillRect(zone.x, zone.y, zone.w, zone.h);
    context.strokeStyle = '#f2c94c';
    context.lineWidth = 3;
    context.setLineDash([10, 8]);
    context.strokeRect(zone.x, zone.y, zone.w, zone.h);
    context.setLineDash([]);
    // Checkered flag on a pole at the zone's left edge.
    const fx = zone.x + 8;
    const fy = zone.y;
    context.strokeStyle = '#3a2f1d';
    context.lineWidth = 5;
    context.beginPath();
    context.moveTo(fx, fy);
    context.lineTo(fx, fy - 74);
    context.stroke();
    const wave = Math.sin(time * 5) * 4;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 4; c++) {
        context.fillStyle = (r + c) % 2 === 0 ? '#22252b' : '#f5f2ea';
        context.fillRect(fx + c * 13, fy - 74 + r * 13 + (c === 3 ? wave : 0), 13, 13);
      }
    }
    text(state.levelDone ? 'DONE!' : 'GOAL', zone.x + zone.w / 2, zone.y + zone.h / 2 + 8, 26, '#fff7d6', 'center', 'middle');
  }

  function drawWoodGrain(body) {
    const rand = seededRand(body.seed);
    const props = MATERIALS.wood;
    context.strokeStyle = 'rgba(90, 55, 20, 0.5)';
    context.lineWidth = 1.5;
    const half = body.h / 2 - 3;
    for (let i = 0; i < 3; i++) {
      const y = -half + (i + 0.5) * (body.h - 6) / 3 + (rand() - 0.5) * 3;
      context.beginPath();
      context.moveTo(-body.w / 2 + 6, y);
      context.bezierCurveTo(
        -body.w / 6, y + (rand() - 0.5) * 5,
        body.w / 6, y + (rand() - 0.5) * 5,
        body.w / 2 - 6, y,
      );
      context.stroke();
    }
    // Nail heads near the ends.
    context.fillStyle = props.dark;
    for (const nx of [-body.w / 2 + 10, body.w / 2 - 10]) {
      context.beginPath();
      context.arc(nx, 0, 2.5, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawMetal(body) {
    const grad = context.createLinearGradient(-body.w / 2, -body.h / 2, body.w / 2, body.h / 2);
    grad.addColorStop(0, MATERIALS.metal.light);
    grad.addColorStop(0.5, MATERIALS.metal.base);
    grad.addColorStop(1, MATERIALS.metal.dark);
    context.fillStyle = grad;
    if (body.kind === 'circle') {
      context.beginPath();
      context.arc(0, 0, body.r, 0, Math.PI * 2);
      context.fill();
    } else {
      context.fillRect(-body.w / 2, -body.h / 2, body.w, body.h);
    }
    context.fillStyle = 'rgba(255, 255, 255, 0.35)';
    context.fillRect(-body.w / 2 + 4, -body.h / 2 + 3, body.w - 8, 4);
    // Rivets at the corners.
    context.fillStyle = MATERIALS.metal.dark;
    for (const [rx, ry] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      context.beginPath();
      context.arc(rx * (body.w / 2 - 7), ry * (body.h / 2 - 7), 2.5, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawStone(body) {
    const rand = seededRand(body.seed + 31);
    context.fillStyle = MATERIALS.stone.base;
    context.fillRect(-body.w / 2, -body.h / 2, body.w, body.h);
    context.fillStyle = 'rgba(0, 0, 0, 0.22)';
    for (let i = 0; i < Math.floor((body.w * body.h) / 260); i++) {
      const sx = (rand() - 0.5) * (body.w - 10);
      const sy = (rand() - 0.5) * (body.h - 10);
      context.fillRect(sx, sy, 3 + rand() * 4, 2 + rand() * 3);
    }
    context.fillStyle = 'rgba(255, 255, 255, 0.16)';
    context.fillRect(-body.w / 2 + 3, -body.h / 2 + 3, body.w - 6, 4);
  }

  function drawRubberBall(body) {
    const rand = seededRand(body.seed + 7);
    context.fillStyle = MATERIALS.rubber.base;
    context.beginPath();
    context.arc(0, 0, body.r, 0, Math.PI * 2);
    context.fill();
    // Tread: small dashes around the rim.
    context.strokeStyle = MATERIALS.rubber.light;
    context.lineWidth = 3;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + rand() * 0.1;
      context.beginPath();
      context.moveTo(Math.cos(a) * (body.r - 3), Math.sin(a) * (body.r - 3));
      context.lineTo(Math.cos(a) * (body.r - 8), Math.sin(a) * (body.r - 8));
      context.stroke();
    }
    context.fillStyle = 'rgba(255, 255, 255, 0.25)';
    context.beginPath();
    context.arc(-body.r * 0.3, -body.r * 0.35, body.r * 0.28, 0, Math.PI * 2);
    context.fill();
  }

  function drawWheel(body) {
    // Tire.
    context.fillStyle = MATERIALS.rubber.base;
    context.beginPath();
    context.arc(0, 0, body.r, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = MATERIALS.rubber.light;
    context.lineWidth = 3;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      context.beginPath();
      context.moveTo(Math.cos(a) * (body.r - 2), Math.sin(a) * (body.r - 2));
      context.lineTo(Math.cos(a) * (body.r - 7), Math.sin(a) * (body.r - 7));
      context.stroke();
    }
    // Metal hub and spokes, rotating with the body.
    context.fillStyle = MATERIALS.metal.base;
    context.beginPath();
    context.arc(0, 0, body.r * 0.45, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = MATERIALS.metal.dark;
    context.lineWidth = 3;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      context.beginPath();
      context.moveTo(0, 0);
      context.lineTo(Math.cos(a) * body.r * 0.42, Math.sin(a) * body.r * 0.42);
      context.stroke();
    }
    context.fillStyle = MATERIALS.metal.dark;
    context.beginPath();
    context.arc(0, 0, 4, 0, Math.PI * 2);
    context.fill();
  }

  function drawCracks(body) {
    if (body.damage < 0.35) return;
    const rand = seededRand(body.seed + 101);
    const lines = body.damage > 0.7 ? 3 : 2;
    context.strokeStyle = 'rgba(30, 18, 8, 0.75)';
    context.lineWidth = 2;
    for (let i = 0; i < lines; i++) {
      const sx = (rand() - 0.5) * body.w * 0.7;
      const sy = (rand() - 0.5) * body.h * 0.7;
      context.beginPath();
      context.moveTo(sx, sy);
      let x = sx;
      let y = sy;
      for (let j = 0; j < 3; j++) {
        x += (rand() - 0.5) * 22;
        y += (rand() - 0.5) * 22;
        context.lineTo(x, y);
      }
      context.stroke();
    }
  }

  function drawBody(body) {
    if (body.dead) return;
    context.save();
    context.translate(body.x, body.y);
    context.rotate(body.angle);
    const props = MATERIALS[body.material] ?? MATERIALS.wood;
    if (body.kind === 'circle') {
      if (body.material === 'rubber' && body.r > 24) drawWheel(body);
      else if (body.material === 'metal') drawMetal(body);
      else drawRubberBall(body);
      if (body.material === 'rubber' && body.r <= 24) {
        // Small balls get a spin marker so rolling reads.
        context.fillStyle = '#f2c94c';
        context.beginPath();
        context.arc(body.r * 0.45, 0, 4, 0, Math.PI * 2);
        context.fill();
      }
    } else if (body.isStatic) {
      context.fillStyle = props.base;
      context.fillRect(-body.w / 2, -body.h / 2, body.w, body.h);
      context.fillStyle = 'rgba(0, 0, 0, 0.25)';
      context.fillRect(-body.w / 2, body.h / 2 - 6, body.w, 6);
      context.fillStyle = 'rgba(255, 255, 255, 0.12)';
      context.fillRect(-body.w / 2, -body.h / 2, body.w, 5);
    } else if (body.material === 'wood') {
      context.fillStyle = props.base;
      context.fillRect(-body.w / 2, -body.h / 2, body.w, body.h);
      drawWoodGrain(body);
    } else if (body.material === 'metal') {
      drawMetal(body);
    } else if (body.material === 'stone') {
      drawStone(body);
    } else {
      context.fillStyle = props.base;
      context.fillRect(-body.w / 2, -body.h / 2, body.w, body.h);
    }
    // Edge outline for weight and readability.
    context.strokeStyle = 'rgba(20, 16, 10, 0.55)';
    context.lineWidth = 2;
    if (body.kind === 'circle') {
      context.beginPath();
      context.arc(0, 0, body.r - 1, 0, Math.PI * 2);
      context.stroke();
    } else {
      context.strokeRect(-body.w / 2 + 1, -body.h / 2 + 1, body.w - 2, body.h - 2);
    }
    drawCracks(body);
    context.restore();
  }

  function drawJoints(state) {
    for (const joint of state.joints) {
      if (joint.broken) continue;
      const pa = toWorld(joint.a, joint.la.x, joint.la.y);
      context.fillStyle = '#2b2f36';
      context.beginPath();
      context.arc(pa.x, pa.y, 5, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#c3d0dc';
      context.beginPath();
      context.arc(pa.x - 1, pa.y - 1, 2, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawParticles(state) {
    for (const p of state.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      context.globalAlpha = alpha;
      context.fillStyle = p.color;
      if (p.shape === 'chip') {
        context.save();
        context.translate(p.x, p.y);
        context.rotate(p.rot);
        context.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.7);
        context.restore();
      } else {
        context.beginPath();
        context.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        context.fill();
      }
    }
    context.globalAlpha = 1;
  }

  function drawTexts(state) {
    for (const t of state.texts) {
      const alpha = Math.max(0, Math.min(1, t.life));
      context.globalAlpha = alpha;
      text(t.text, t.x, t.y, 26, t.color, 'center', 'middle');
    }
    context.globalAlpha = 1;
  }

  function drawGhost(ghost) {
    if (!ghost) return;
    context.save();
    context.globalAlpha = 0.55;
    context.strokeStyle = '#ffffff';
    context.fillStyle = 'rgba(255, 255, 255, 0.25)';
    context.lineWidth = 2;
    if (ghost.kind === 'circle') {
      context.beginPath();
      context.arc(ghost.x, ghost.y, ghost.r, 0, Math.PI * 2);
      context.fill();
      context.stroke();
    } else if (ghost.kind === 'plank') {
      context.translate((ghost.x1 + ghost.x2) / 2, (ghost.y1 + ghost.y2) / 2);
      context.rotate(Math.atan2(ghost.y2 - ghost.y1, ghost.x2 - ghost.x1));
      const len = Math.hypot(ghost.x2 - ghost.x1, ghost.y2 - ghost.y1);
      context.fillRect(-len / 2, -8, len, 16);
      context.strokeRect(-len / 2, -8, len, 16);
    } else {
      context.fillRect(ghost.x - ghost.w / 2, ghost.y - ghost.h / 2, ghost.w, ghost.h);
      context.strokeRect(ghost.x - ghost.w / 2, ghost.y - ghost.h / 2, ghost.w, ghost.h);
    }
    context.restore();
  }

  function drawPanel(title, lines, prompt) {
    const width = 620;
    const lineH = 34;
    const height = 150 + lines.length * lineH;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(16, 22, 35, 0.88)';
    context.fillRect(x, y, width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, width, height);
    text(title, FIELD.width / 2, y + 62, 46, PALETTE.text, 'center', 'middle');
    for (let i = 0; i < lines.length; i++) {
      text(lines[i], FIELD.width / 2, y + 118 + i * lineH, 20, PALETTE.muted, 'center', 'middle');
    }
    text(prompt, FIELD.width / 2, y + height - 34, 22, PALETTE.accent, 'center', 'middle');
  }

  /** Paint one frame. `ghost` is the placement preview, `screen` the current screen. */
  function draw(state, screen, ghost) {
    cloudOffset += 0.016;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    const shakeX = state.shake > 0 ? (Math.random() - 0.5) * state.shake : 0;
    const shakeY = state.shake > 0 ? (Math.random() - 0.5) * state.shake : 0;
    context.setTransform(view.scale, 0, 0, view.scale, view.x + shakeX * view.scale, view.y + shakeY * view.scale);
    drawBackground(state, state.time);
    drawGround(state, state.time);
    drawGoalZone(state, state.time);
    for (const body of state.bodies) drawBody(body);
    drawJoints(state);
    drawParticles(state);
    drawTexts(state);
    drawGhost(ghost);
    if (state.flash > 0) {
      context.fillStyle = `rgba(255, 240, 200, ${state.flash * 0.5})`;
      context.fillRect(0, 0, FIELD.width, FIELD.height);
    }
    if (screen === SCREEN_TITLE) {
      drawPanel('TumbleWorks', [
        'A physics sandbox: build it, break it, build it better.',
        'Drag planks, stack boxes, roll wheels — then knock it all down.',
        'Three challenges wait in the tabs above. Bombs included.',
      ], 'Click anywhere to play');
    } else if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The world is holding its breath.'], 'Press P or click Resume to carry on');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, view };
}
