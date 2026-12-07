// The ball: position, velocity and height above the grass, with no drawing and no
// browser in it. A shot rises (vz) and falls under gravity; its shadow stays on the
// grass, so a shot reads as rising. step() moves it one fixed step and reports what
// happened as bit flags, so the match can react without the ball knowing the rules.
import { BALL, GOAL, PITCH } from './config.js';

export const BALL_GOAL_LEFT = 1;
export const BALL_GOAL_RIGHT = 2;
export const BALL_OUT = 4;
export const BALL_POST = 8;

export function createBall() {
  return {
    x: PITCH.x + PITCH.width / 2,
    y: PITCH.y + PITCH.height / 2,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    owner: null,
    lastTouch: 'home',
    shot: false,
    outX: 0,
    outY: 0,
  };
}

function insideMouth(y) {
  const centre = PITCH.y + PITCH.height / 2;
  return Math.abs(y - centre) < GOAL.mouth / 2;
}

function clampSpeed(ball) {
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > BALL.maxSpeed) {
    ball.vx = (ball.vx / speed) * BALL.maxSpeed;
    ball.vy = (ball.vy / speed) * BALL.maxSpeed;
  }
}

/** Kick the ball in `direction` (unit x/y) at `speed`, with an optional rise `vz`. */
export function kickBall(ball, dx, dy, speed, vz, team, isShot) {
  const len = Math.hypot(dx, dy) || 1;
  ball.vx = (dx / len) * speed;
  ball.vy = (dy / len) * speed;
  ball.vz = vz || 0;
  ball.owner = null;
  ball.lastTouch = team;
  ball.shot = !!isShot;
  clampSpeed(ball);
}

export function stopBall(ball, x, y) {
  ball.x = x;
  ball.y = y;
  ball.z = 0;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.owner = null;
  ball.shot = false;
}

export function stepBall(ball, dt) {
  let events = 0;
  if (ball.owner) return events;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.z += ball.vz * dt;
  if (ball.z > 0 || ball.vz !== 0) {
    ball.vz -= BALL.zGravity * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      ball.vz = 0;
    }
  }
  const drag = Math.max(0, 1 - BALL.friction * dt);
  ball.vx *= drag;
  ball.vy *= drag;
  if (Math.hypot(ball.vx, ball.vy) < 4) {
    ball.vx = 0;
    ball.vy = 0;
  }

  const left = PITCH.x;
  const right = PITCH.x + PITCH.width;
  const top = PITCH.y;
  const bottom = PITCH.y + PITCH.height;
  const centreY = PITCH.y + PITCH.height / 2;
  const mouthTop = centreY - GOAL.mouth / 2;
  const mouthBottom = centreY + GOAL.mouth / 2;

  // Goal posts: a low ball clips the post and bounces off; a ball over the bar sails on.
  for (const postY of [mouthTop, mouthBottom]) {
    for (const postX of [left, right]) {
      const dx = ball.x - postX;
      const dy = ball.y - postY;
      const dist = Math.hypot(dx, dy);
      if (ball.z < GOAL.crossbarZ && dist > 0 && dist < BALL.radius + GOAL.postRadius) {
        const nx = dx / dist;
        const ny = dy / dist;
        const into = ball.vx * nx + ball.vy * ny;
        if (into < 0) {
          ball.vx -= 2 * into * nx;
          ball.vy -= 2 * into * ny;
          ball.vx *= 0.7;
          ball.vy *= 0.7;
          ball.x = postX + nx * (BALL.radius + GOAL.postRadius + 0.5);
          ball.y = postY + ny * (BALL.radius + GOAL.postRadius + 0.5);
          events |= BALL_POST;
        }
      }
    }
  }

  // Across a goal line, inside the mouth and under the bar: a goal.
  if (ball.x < left - 2 && insideMouth(ball.y) && ball.z < GOAL.crossbarZ) {
    events |= BALL_GOAL_LEFT;
    return events;
  }
  if (ball.x > right + 2 && insideMouth(ball.y) && ball.z < GOAL.crossbarZ) {
    events |= BALL_GOAL_RIGHT;
    return events;
  }

  // Out of play: behind a goal (outside the mouth, or over the bar) or past a touchline.
  const behindGoal =
    (ball.x < left - 2 || ball.x > right + 2) &&
    (!insideMouth(ball.y) || ball.z >= GOAL.crossbarZ);
  const pastTouchline = ball.y < top - 2 || ball.y > bottom + 2;
  if (behindGoal || pastTouchline) {
    ball.outX = ball.x;
    ball.outY = ball.y;
    events |= BALL_OUT;
  }
  return events;
}
