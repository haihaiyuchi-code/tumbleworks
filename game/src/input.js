// Pointer and keyboard input. The canvas reports pointer positions in field
// coordinates; the game loop reads the tool state and the one-shot actions.
// Planks are drawn by dragging from one end to the other; grab drags a body with
// a spring; bombs and spawns fire on click.

import { FIELD, SPAWN } from './config.js';
import { TOOL_IDS } from './tools.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_GRAVITY = 4;
export const ACTION_LAUNCH = 8;

const PAUSE_KEYS = new Set(['KeyP', 'Escape']);
const CONFIRM_KEYS = new Set(['Space', 'Enter']);
const GRAVITY_KEYS = new Set(['KeyG']);
const LAUNCH_KEYS = new Set(['KeyL']);

export function createInput(canvas, view, callbacks) {
  let tool = 'grab';
  let pointer = { x: FIELD.width / 2, y: FIELD.height / 2, inside: false };
  let plankStart = null;
  let dragging = false;
  let actions = 0;

  function toField(event) {
    const rect = canvas.getBoundingClientRect();
    const px = (event.clientX - rect.left) * (canvas.width / rect.width);
    const py = (event.clientY - rect.top) * (canvas.height / rect.height);
    return {
      x: (px - view.x) / view.scale,
      y: (py - view.y) / view.scale,
    };
  }

  function selectTool(id) {
    if (!TOOL_IDS.includes(id)) return;
    tool = id;
    plankStart = null;
    dragging = false;
    callbacks.onTool(tool);
  }

  canvas.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    const p = toField(event);
    pointer = { x: p.x, y: p.y, inside: true };
    if (tool === 'plank') {
      plankStart = p;
      dragging = true;
      return;
    }
    callbacks.onPress(tool, p);
  });

  canvas.addEventListener('pointermove', (event) => {
    const p = toField(event);
    pointer = { x: p.x, y: p.y, inside: true };
    if (dragging && tool === 'plank') {
      callbacks.onPlankDrag(plankStart, p);
      return;
    }
    callbacks.onMove(tool, p);
  });

  canvas.addEventListener('pointerup', (event) => {
    const p = toField(event);
    if (dragging && tool === 'plank' && plankStart) {
      callbacks.onPlankRelease(plankStart, p);
      plankStart = null;
      dragging = false;
      return;
    }
    callbacks.onRelease(tool, p);
  });

  canvas.addEventListener('pointerleave', () => {
    pointer.inside = false;
  });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    if (PAUSE_KEYS.has(event.code)) actions |= ACTION_PAUSE;
    else if (CONFIRM_KEYS.has(event.code)) actions |= ACTION_CONFIRM;
    else if (GRAVITY_KEYS.has(event.code)) actions |= ACTION_GRAVITY;
    else if (LAUNCH_KEYS.has(event.code)) actions |= ACTION_LAUNCH;
    else if (event.code.startsWith('Digit')) {
      const index = Number(event.code.slice(5)) - 1;
      if (index >= 0 && index < TOOL_IDS.length) selectTool(TOOL_IDS[index]);
      return;
    } else return;
    event.preventDefault();
  });

  window.addEventListener('blur', () => {
    dragging = false;
    plankStart = null;
    callbacks.onRelease(tool, pointer);
  });

  return {
    get tool() { return tool; },
    selectTool,
    pointer() { return pointer; },
    plankStart() { return plankStart; },
    /** The ghost preview for the active tool, or null. */
    ghost() {
      if (!pointer.inside) return null;
      if (tool === 'ball') return { kind: 'circle', x: pointer.x, y: pointer.y, r: SPAWN.ballRadius };
      if (tool === 'wheel') return { kind: 'circle', x: pointer.x, y: pointer.y, r: SPAWN.wheelRadius };
      if (tool === 'box') return { kind: 'box', x: pointer.x, y: pointer.y, w: SPAWN.boxSize, h: SPAWN.boxSize };
      if (tool === 'stone') return { kind: 'box', x: pointer.x, y: pointer.y, w: SPAWN.stoneSize, h: SPAWN.stoneSize };
      if (tool === 'plank' && plankStart) {
        return { kind: 'plank', x1: plankStart.x, y1: plankStart.y, x2: pointer.x, y2: pointer.y };
      }
      if (tool === 'bomb') return { kind: 'circle', x: pointer.x, y: pointer.y, r: 26 };
      return null;
    },
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
