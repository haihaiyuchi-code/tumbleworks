// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps, and the renderer paints what is there. The game moves between
// three screens: title, play and paused. The DOM toolbar, level tabs and HUD live
// here; the canvas only draws the world.
//
// ?seed=N fixes the level jitter. ?shot=collapse|build|bridge|flight (with
// &seed=N) stages that scene instead of running the loop, paints it twice and
// sets window.__shotReady for a screenshot.

import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld } from './world.js';
import { LEVELS, launchCart } from './levels.js';
import { ACTION_CONFIRM, ACTION_GRAVITY, ACTION_LAUNCH, ACTION_PAUSE, createInput } from './input.js';
import { TOOLS, toolById } from './tools.js';
import { createRenderer, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';
import { isMuted, playBoom, playCrack, playPop, playSplash, playSuccess, playThud, setMuted, unlockAudio } from './audio.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);

const scoreEl = document.getElementById('score');
const bestEl = document.getElementById('best');
const levelNameEl = document.getElementById('level-name');
const levelGoalEl = document.getElementById('level-goal');
const toastEl = document.getElementById('toast');
const hintEl = document.getElementById('hint');
const ammoEl = document.getElementById('ammo');
const pauseBtn = document.getElementById('pause-btn');
const gravityBtn = document.getElementById('gravity-btn');
const soundBtn = document.getElementById('sound-btn');
const clearBtn = document.getElementById('clear-btn');
const launchBtn = document.getElementById('launch-btn');
const toolbarEl = document.getElementById('toolbar');
const tabsEl = document.getElementById('level-tabs');

let best = 0;
try {
  best = Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
} catch {
  best = 0;
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function showToast(text) {
  toastEl.textContent = text;
  toastEl.classList.add('show');
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => toastEl.classList.remove('show'), 2600);
}

function buildToolbar() {
  for (const tool of TOOLS) {
    const button = document.createElement('button');
    button.className = 'tool';
    button.dataset.tool = tool.id;
    button.innerHTML = `<span class="tool-key">${tool.key}</span><span class="tool-label">${tool.label}</span>`;
    button.title = tool.hint;
    button.addEventListener('click', () => input.selectTool(tool.id));
    toolbarEl.appendChild(button);
  }
}

function buildTabs() {
  for (const [id, level] of Object.entries(LEVELS)) {
    const button = document.createElement('button');
    button.className = 'tab';
    button.dataset.level = id;
    button.textContent = level.label;
    button.addEventListener('click', () => loadLevel(id));
    tabsEl.appendChild(button);
  }
}

function markActiveTool(id) {
  for (const button of toolbarEl.querySelectorAll('.tool')) {
    button.classList.toggle('active', button.dataset.tool === id);
  }
  hintEl.textContent = toolById(id).hint;
}

function markActiveTab(id) {
  for (const button of tabsEl.querySelectorAll('.tab')) {
    button.classList.toggle('active', button.dataset.level === id);
  }
}

function updateHud() {
  const s = world.state;
  scoreEl.textContent = String(s.score);
  bestEl.textContent = String(Math.max(best, s.score));
  levelNameEl.textContent = s.levelName;
  levelGoalEl.textContent = s.levelGoal;
  const ammo = [];
  if (s.bombsLeft !== Infinity) ammo.push(`Bombs ${s.bombsLeft}`);
  if (s.planksLeft !== Infinity) ammo.push(`Planks ${s.planksLeft}`);
  ammoEl.textContent = ammo.join('  ·  ');
  pauseBtn.textContent = s.paused ? 'Resume' : 'Pause';
  gravityBtn.textContent = s.gravityOn ? 'Gravity: On' : 'Gravity: Off';
  gravityBtn.classList.toggle('off', !s.gravityOn);
  soundBtn.textContent = isMuted() ? 'Sound: Off' : 'Sound: On';
  launchBtn.style.display = s.levelId === 'launch' ? '' : 'none';
  if (s.levelDone) {
    levelGoalEl.textContent = `Challenge complete! Score ${s.score}. Try another level or keep playing.`;
  }
}

function loadLevel(id) {
  const level = LEVELS[id];
  if (!level) return;
  // A fresh level always starts unpaused and with gravity on: the pause and
  // gravity switches belong to the level you were playing, not the next one.
  // The title screen stays the title screen; a paused game resumes.
  if (screen === SCREEN_PAUSED) screen = SCREEN_PLAY;
  world.state.paused = false;
  world.state.gravityOn = true;
  world.state.launchBoost = 0;
  level.build(world, createRandom(seed + id.length * 131));
  markActiveTab(id);
  updateHud();
  showToast(`${level.label} — ${world.state.levelGoal}`);
}

function runShot(name) {
  const scene = stageShot(name, world, createRandom(seed));
  markActiveTab(world.state.levelId);
  markActiveTool('grab');
  updateHud();
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, null);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

let input;
let screen = SCREEN_TITLE;

function runGame() {
  input = createInput(canvas, renderer.view, {
    onTool(id) {
      markActiveTool(id);
      unlockAudio();
    },
    onPress(toolId, p) {
      unlockAudio();
      if (screen === SCREEN_TITLE) {
        screen = SCREEN_PLAY;
        status.textContent = 'Playing.';
        return;
      }
      if (screen === SCREEN_PAUSED) return;
      const s = world.state;
      if (toolId === 'grab') {
        const body = world.bodyAt(p.x, p.y);
        if (body && !body.isStatic) world.startGrab(body, p.x, p.y);
      } else if (toolId === 'ball') {
        if (world.spawnBall(p.x, p.y)) playPop();
      } else if (toolId === 'box') {
        if (world.spawnBox(p.x, p.y)) playPop();
      } else if (toolId === 'stone') {
        if (world.spawnStone(p.x, p.y)) playPop();
      } else if (toolId === 'wheel') {
        if (world.spawnWheel(p.x, p.y)) playPop();
      } else if (toolId === 'bomb') {
        if (s.bombsLeft !== Infinity) {
          if (s.bombsLeft <= 0) { showToast('Out of bombs!'); return; }
          s.bombsLeft -= 1;
        }
        world.explode(p.x, p.y);
        updateHud();
      } else if (toolId === 'erase') {
        const body = world.bodyAt(p.x, p.y);
        if (body && world.removeBody(body)) playPop();
      }
    },
    onMove(toolId, p) {
      if (toolId === 'grab') world.moveGrab(p.x, p.y);
    },
    onRelease(toolId) {
      if (toolId === 'grab') world.endGrab();
    },
    onPlankDrag() {},
    onPlankRelease(start, end) {
      unlockAudio();
      if (screen !== SCREEN_PLAY) return;
      const s = world.state;
      if (s.planksLeft !== Infinity) {
        if (s.planksLeft <= 0) { showToast('Out of planks!'); return; }
        s.planksLeft -= 1;
      }
      const plank = world.spawnPlank(start.x, start.y, end.x, end.y);
      if (plank) {
        playPop();
        updateHud();
      } else {
        if (s.planksLeft !== Infinity) s.planksLeft += 1;
        showToast('Drag a longer plank.');
      }
    },
  });

  buildToolbar();
  buildTabs();
  loadLevel('sandbox');
  markActiveTool('grab');

  pauseBtn.addEventListener('click', () => {
    if (screen !== SCREEN_PLAY && screen !== SCREEN_PAUSED) return;
    togglePause();
  });
  gravityBtn.addEventListener('click', () => {
    world.state.gravityOn = !world.state.gravityOn;
    showToast(world.state.gravityOn ? 'Gravity on.' : 'Gravity off — everything floats!');
    updateHud();
  });
  soundBtn.addEventListener('click', () => {
    setMuted(!isMuted());
    updateHud();
  });
  clearBtn.addEventListener('click', () => {
    loadLevel(world.state.levelId);
    showToast('Level reset.');
  });
  launchBtn.addEventListener('click', () => {
    if (launchCart(world)) {
      playBoom();
      showToast('Launch!');
    }
  });

  let accumulator = 0;
  let last = performance.now();

  function togglePause() {
    if (screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      world.state.paused = true;
      status.textContent = 'Paused.';
    } else if (screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      world.state.paused = false;
      status.textContent = 'Playing.';
    }
    updateHud();
  }

  function handleEvents(events) {
    for (const event of events) {
      if (event.type === 'impact') playThud(Math.min(1, event.mag / 1400));
      else if (event.type === 'break') playCrack();
      else if (event.type === 'boom') playBoom();
      else if (event.type === 'splash') playSplash();
      else if (event.type === 'levelDone') {
        playSuccess();
        showToast('Challenge complete! Nice building.');
        status.textContent = `Challenge complete. Score ${world.state.score}.`;
      }
    }
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    updateHud();
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM && screen === SCREEN_TITLE) {
      screen = SCREEN_PLAY;
      status.textContent = 'Playing.';
    } else if (actions & ACTION_PAUSE && (screen === SCREEN_PLAY || screen === SCREEN_PAUSED)) {
      togglePause();
    } else if (actions & ACTION_GRAVITY && screen === SCREEN_PLAY) {
      world.state.gravityOn = !world.state.gravityOn;
      showToast(world.state.gravityOn ? 'Gravity on.' : 'Gravity off — everything floats!');
      updateHud();
    } else if (actions & ACTION_LAUNCH && screen === SCREEN_PLAY && world.state.levelId === 'launch') {
      if (launchCart(world)) playBoom();
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP) {
        const events = world.step(STEP);
        handleEvents(events);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, screen === SCREEN_PLAY ? input.ghost() : null);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) togglePause();
  });

  status.textContent = 'TumbleWorks. Click to play.';
  requestAnimationFrame(frame);
}

if (shot) {
  buildToolbar();
  buildTabs();
  runShot(shot);
} else {
  runGame();
}
