// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical
// area; the renderer scales it to the window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720, groundY: 664 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;
/** Physics substeps per fixed step, and solver passes per substep. */
export const SUBSTEPS = 2;
export const SOLVER_PASSES = 8;

/** Downward acceleration, pixels per second squared. */
export const GRAVITY = 1500;

/** Cap on live bodies so a wild sandbox stays fast. */
export const MAX_BODIES = 140;

export const MATERIALS = {
  wood:   { density: 0.0012, restitution: 0.15, friction: 0.55, base: '#b07a3f', dark: '#8a5a28', light: '#d29a5b' },
  metal:  { density: 0.0030, restitution: 0.25, friction: 0.35, base: '#8d9aa8', dark: '#5d6a78', light: '#c3d0dc' },
  stone:  { density: 0.0028, restitution: 0.05, friction: 0.85, base: '#7d7a74', dark: '#55524d', light: '#9d9a93' },
  rubber: { density: 0.0010, restitution: 0.65, friction: 0.90, base: '#3a3f46', dark: '#23262b', light: '#5a616c' },
};

export const SPAWN = {
  ballRadius: 22,
  boxSize: 56,
  stoneSize: 64,
  wheelRadius: 26,
  plankThickness: 16,
  plankMinLength: 48,
  plankMaxLength: 280,
  bombRadius: 230,
  bombImpulse: 900,
};

export const PALETTE = {
  backdrop: '#101623',
  skyTop: '#2b4a6f',
  skyMid: '#7fa8c9',
  skyBottom: '#cfe3ee',
  hillFar: '#5d7d5a',
  hillNear: '#47684a',
  ground: '#6b4a2f',
  groundTop: '#58a34c',
  water: '#2f6fb2',
  panel: '#1c2433',
  panelEdge: '#33405a',
  text: '#eef1f5',
  muted: '#9aa7ba',
  accent: '#f2c94c',
  danger: '#e5534b',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'tumbleworks.best';
