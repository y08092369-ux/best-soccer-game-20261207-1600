// The screenshot scenes behind ?shot=kickoff|play|shot|goal|fulltime. Each one plays
// the real rules forward from a fresh match for a fixed number of steps, steered by a
// simple autopilot (chase the ball, pass when pressed, shoot when close), so the frame
// is what a short game really looks like and the same seed always gives the same frame.
// The goal and shot scenes stage a real shot through the same physics; the full-time
// scene plays a whole match out.
import { PITCH, STEP } from './config.js';
import { EVENT_GOAL, PHASE_FULL, PHASE_TITLE, startMatch, stepMatch } from './match.js';
import { kickBall } from './ball.js';
import { SCREEN_OVER, SCREEN_PLAY } from './render.js';

const PLAY_SECONDS = 20;
const FULL_LIMIT_SECONDS = 400;

function goalTarget(state, team) {
  const attacksRight = team === 'home' ? state.homeAttacksRight : !state.homeAttacksRight;
  return { x: attacksRight ? PITCH.x + PITCH.width : PITCH.x, y: PITCH.y + PITCH.height / 2 };
}

/** The autopilot's control for one step: chase, pass, shoot, tackle. */
function autopilot(state) {
  const ctrl = { mx: 0, my: 0, sprint: false, pass: false, shoot: false, tackle: false, click: null };
  const me = state.controlled;
  const ball = state.ball;
  if (!me) return ctrl;
  if (ball.owner === me) {
    const target = goalTarget(state, 'home');
    const dist = Math.hypot(target.x - me.x, target.y - me.y);
    // In range: shoot. The block rule already punishes shooting into a crowd. A
    // pass under pressure only hands the press to the next carrier, so the pilot
    // dribbles through instead of passing sideways.
    if (dist < 200) {
      ctrl.shoot = true;
      return ctrl;
    }
    ctrl.mx = (target.x - me.x) / (dist || 1);
    ctrl.my = (target.y - me.y) / (dist || 1);
    ctrl.sprint = me.stamina > 45;
    return ctrl;
  }
  if (ball.owner && ball.owner.team !== 'home') {
    const d = Math.hypot(ball.owner.x - me.x, ball.owner.y - me.y);
    if (d < 30) ctrl.tackle = true;
  }
  // Chase the ball, or where it is going.
  const speed = Math.hypot(ball.vx, ball.vy);
  const lead = speed > 60 ? 0.25 : 0;
  const tx = ball.x + ball.vx * lead;
  const ty = ball.y + ball.vy * lead;
  const dist = Math.hypot(tx - me.x, ty - me.y);
  if (dist > 6) {
    ctrl.mx = (tx - me.x) / dist;
    ctrl.my = (ty - me.y) / dist;
    ctrl.sprint = dist > 160 && me.stamina > 40;
  }
  return ctrl;
}

function playFor(state, seconds) {
  for (let i = 0; i < seconds / STEP; i += 1) {
    stepMatch(state, autopilot(state), STEP);
  }
}

/** Set `state` to the named scene and return the screen to draw over it. */
export function stageShot(name, state) {
  state.phase = PHASE_TITLE;
  if (name === 'kickoff') {
    startMatch(state);
    playFor(state, 1.5);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'play') {
    startMatch(state);
    playFor(state, PLAY_SECONDS);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'shot') {
    // A real shot: the captain owns the ball at the edge of the box and shoots.
    // The defenders are pulled off the shot's lane first, so the frame shows the
    // ball rising at the goal, not a block.
    startMatch(state);
    const me = state.controlled;
    const target = goalTarget(state, 'home');
    me.x = target.x - (state.homeAttacksRight ? 260 : -260);
    me.y = PITCH.y + PITCH.height / 2 - 40;
    for (const other of state.players) {
      if (other.team === 'home' || other === me) continue;
      if (Math.abs(other.y - me.y) < 90) other.y = Math.min(PITCH.y + PITCH.height - 20, Math.max(PITCH.y + 20, other.y + 150));
    }
    state.ball.owner = me;
    state.ball.x = me.x;
    state.ball.y = me.y;
    stepMatch(state, { mx: 0, my: 0, sprint: false, pass: false, shoot: true, tackle: false, click: null }, STEP);
    // Let the ball fly for a third of a second: still rising, keeper beaten.
    for (let i = 0; i < 0.33 / STEP; i += 1) stepMatch(state, autopilot(state), STEP);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'goal') {
    // A real goal: a low driven ball from close range, through the same physics.
    startMatch(state);
    const target = goalTarget(state, 'home');
    const fromX = target.x - (state.homeAttacksRight ? 150 : -150);
    const fromY = PITCH.y + PITCH.height / 2 + 10;
    state.ball.owner = null;
    state.ball.x = fromX;
    state.ball.y = fromY;
    state.ball.z = 0;
    kickBall(state.ball, target.x - fromX, target.y - fromY, 620, 40, 'home');
    state.stats.home.shots += 1;
    let scored = false;
    for (let i = 0; i < 2 / STEP && !scored; i += 1) {
      const events = stepMatch(state, autopilot(state), STEP);
      if (events & EVENT_GOAL) scored = true;
    }
    // A second into the celebration: the banner is up and the crowd is jumping.
    for (let i = 0; i < 1.0 / STEP; i += 1) stepMatch(state, autopilot(state), STEP);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'fulltime') {
    startMatch(state);
    for (let i = 0; i < FULL_LIMIT_SECONDS / STEP; i += 1) {
      stepMatch(state, autopilot(state), STEP);
      if (state.phase === PHASE_FULL) break;
    }
    return { screen: SCREEN_OVER };
  }
  startMatch(state);
  playFor(state, 1.5);
  return { screen: SCREEN_PLAY };
}
