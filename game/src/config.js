// Every tuning number and colour for Ember Cup Soccer, in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the
// window, so no rule below depends on the screen size.
export const VIEW = { width: 1280, height: 720 };

/** The pitch: the green rectangle the ball and players live on. */
export const PITCH = { x: 90, y: 84, width: 1100, height: 552 };
export const GOAL = { mouth: 150, depth: 26, postRadius: 5, crossbarZ: 48 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A full match is 150 real seconds and reads as 90 match minutes on the clock. */
export const MATCH = { realSeconds: 150, halfSeconds: 75, matchMinutes: 90 };

export const TEAMS = {
  home: {
    key: 'home',
    name: 'Amber Foxes',
    short: 'FOX',
    shirt: '#f59e0b',
    shirtDark: '#92400e',
    shorts: '#451a03',
    socks: '#fbbf24',
    number: '#451a03',
  },
  away: {
    key: 'away',
    name: 'Teal Herons',
    short: 'HER',
    shirt: '#14b8a6',
    shirtDark: '#0f766e',
    shorts: '#134e4a',
    socks: '#5eead4',
    number: '#ffffff',
  },
};

export const PLAYER = {
  radius: 13,
  walkSpeed: 205,
  sprintMultiplier: 1.38,
  acceleration: 1500,
  dribbleOffset: 20,
  tackleRange: 36,
  tackleCooldown: 0.9,
  stealChance: 0.62,
  collectRange: 26,
};

export const STAMINA = {
  max: 100,
  sprintDrain: 17,
  regen: 11,
  tiredBelow: 25,
  tiredSpeed: 0.82,
};

export const BALL = {
  radius: 8,
  friction: 0.55,
  zGravity: 620,
  passSpeed: 430,
  shootSpeed: 640,
  maxSpeed: 900,
};

export const PALETTE = {
  backdrop: '#0c1a12',
  stand: '#16241c',
  standEdge: '#24382c',
  grassA: '#2e9e4f',
  grassB: '#279246',
  line: '#e8f5e9',
  ball: '#f8fafc',
  panel: '#101c15',
  panelEdge: '#2e4a38',
  text: '#f1f5f1',
  muted: '#a7b8ab',
  gold: '#fbbf24',
  red: '#ef4444',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best (biggest winning margin) result is kept between visits (this browser only). */
export const BEST_KEY = 'ember-cup-soccer.best';
