// The two squads: five players a side (a keeper, two defenders, two forwards), their
// names and numbers, their formation spots, and how the ones nobody controls move.
// Nothing here draws or reads the browser: it only moves players.
import { PITCH, PLAYER, STAMINA } from './config.js';

const HOME_NAMES = [
  { name: 'Bramble', number: 1, role: 'keeper' },
  { name: 'Sorrel', number: 4, role: 'defender' },
  { name: 'Wren', number: 5, role: 'defender' },
  { name: 'Ash', number: 9, role: 'forward' },
  { name: 'Rowan', number: 7, role: 'forward' },
];
const AWAY_NAMES = [
  { name: 'Reed', number: 1, role: 'keeper' },
  { name: 'Marsh', number: 3, role: 'defender' },
  { name: 'Tern', number: 6, role: 'defender' },
  { name: 'Pike', number: 10, role: 'forward' },
  { name: 'Lark', number: 8, role: 'forward' },
];

/** Formation spots as fractions of the pitch, measured from the team's own goal. */
const SPOTS = {
  keeper: { x: 0.05, y: 0.5 },
  defender: { x: 0.28, y: 0.28 },
  defender2: { x: 0.28, y: 0.72 },
  forward: { x: 0.62, y: 0.32 },
  forward2: { x: 0.62, y: 0.68 },
};

function makePlayer(team, info, index, attackRight) {
  const spotKey = info.role === 'keeper' ? 'keeper' : info.role === 'defender' ? (index === 1 ? 'defender' : 'defender2') : index === 3 ? 'forward' : 'forward2';
  const spot = SPOTS[spotKey];
  return {
    team,
    role: info.role,
    name: info.name,
    number: info.number,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    faceX: attackRight ? 1 : -1,
    faceY: 0,
    stamina: STAMINA.max,
    tackleTimer: 0,
    shootTimer: 0,
    homeX: spot.x,
    homeY: spot.y,
    speedJitter: 0.92 + ((index * 37) % 10) / 100,
  };
}

export function createSquads() {
  const players = [];
  for (let i = 0; i < 5; i += 1) players.push(makePlayer('home', HOME_NAMES[i], i, true));
  for (let i = 0; i < 5; i += 1) players.push(makePlayer('away', AWAY_NAMES[i], i, false));
  return players;
}

/** Put both squads on their kickoff spots; `homeAttacksRight` says which way is forward. */
export function placeForKickoff(players, homeAttacksRight, kickingOff) {
  for (const p of players) {
    const attacksRight = p.team === 'home' ? homeAttacksRight : !homeAttacksRight;
    const fx = attacksRight ? p.homeX : 1 - p.homeX;
    p.x = PITCH.x + fx * PITCH.width;
    p.y = PITCH.y + p.homeY * PITCH.height;
    p.vx = 0;
    p.vy = 0;
    p.faceX = attacksRight ? 1 : -1;
    p.faceY = 0;
    p.tackleTimer = 0;
    if (p.role === 'keeper') {
      p.x = PITCH.x + (attacksRight ? 0.03 : 0.97) * PITCH.width;
      p.y = PITCH.y + PITCH.height / 2;
    }
  }
  // The kickoff taker stands beside the ball.
  const taker = players.find((p) => p.team === kickingOff && p.role === 'forward');
  if (taker) {
    taker.x = PITCH.x + PITCH.width / 2 + (kickingOff === 'home' === homeAttacksRight ? -24 : 24);
    taker.y = PITCH.y + PITCH.height / 2 + 18;
  }
}

function clampToPitch(p) {
  p.x = Math.min(PITCH.x + PITCH.width - 6, Math.max(PITCH.x + 6, p.x));
  p.y = Math.min(PITCH.y + PITCH.height - 6, Math.max(PITCH.y + 6, p.y));
}

function steerToward(p, tx, ty, dt, speed) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 4) {
    p.vx *= Math.max(0, 1 - 8 * dt);
    p.vy *= Math.max(0, 1 - 8 * dt);
    return;
  }
  const wantX = (dx / dist) * speed;
  const wantY = (dy / dist) * speed;
  p.vx += (wantX - p.vx) * Math.min(1, PLAYER.acceleration * dt / speed);
  p.vy += (wantY - p.vy) * Math.min(1, PLAYER.acceleration * dt / speed);
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  if (dist > 8) {
    p.faceX = dx / dist;
    p.faceY = dy / dist;
  }
  clampToPitch(p);
}

/** Where a player holds when their team has the ball: their spot, pulled toward the ball. */
function supportSpot(p, ball, attacksRight) {
  const fx = attacksRight ? p.homeX : 1 - p.homeX;
  const anchorX = PITCH.x + fx * PITCH.width;
  const anchorY = PITCH.y + p.homeY * PITCH.height;
  const pull = p.role === 'forward' ? 0.45 : 0.3;
  return { x: anchorX + (ball.x - anchorX) * pull, y: anchorY + (ball.y - anchorY) * pull };
}

/** Where a player holds when the other team has the ball: goal-side of the ball. */
function defensiveSpot(p, ball, attacksRight) {
  const ownGoalX = attacksRight ? PITCH.x : PITCH.x + PITCH.width;
  const fx = attacksRight ? p.homeX : 1 - p.homeX;
  const anchorX = PITCH.x + fx * PITCH.width;
  const anchorY = PITCH.y + p.homeY * PITCH.height;
  const goalSideX = ball.x + (ownGoalX - ball.x) * 0.35;
  return { x: anchorX * 0.4 + goalSideX * 0.6, y: anchorY * 0.5 + ball.y * 0.5 };
}

function keeperSpot(p, ball, attacksRight) {
  const goalX = attacksRight ? PITCH.x + 14 : PITCH.x + PITCH.width - 14;
  const centreY = PITCH.y + PITCH.height / 2;
  // The keeper shades toward the ball but guards the middle of the goal: they cannot
  // cover the whole mouth, so a shot placed near a post beats them.
  const t = (ball.y - PITCH.y) / PITCH.height - 0.5;
  return { x: goalX, y: centreY + t * 70 };
}

/**
 * Move one AI player for a step. `ctx` carries the ball, which way the team attacks,
 * who has the ball, and the nearest opponent to the ball (the presser). The keeper
 * guards the line; the nearest outfield player presses the carrier; the rest hold
 * goal-side or support spots, so the shape stays a team, not a chase.
 */
export function updateAiPlayer(p, ctx, dt) {
  const { ball, attacksRight, ballTeam, presser } = ctx;
  const speed = PLAYER.walkSpeed * p.speedJitter;
  if (p.tackleTimer > 0) p.tackleTimer -= dt;
  if (p.role === 'keeper') {
    const spot = keeperSpot(p, ball, attacksRight);
    // Rush out for a loose ball rolling close to the goal — never for a shot, which
    // the keeper meets with a save instead of charging at.
    const ballSpeed = Math.hypot(ball.vx, ball.vy);
    const loose = !ball.owner && !ball.shot && ballSpeed < 300 && Math.abs(ball.x - spot.x) < 190 && Math.abs(ball.y - spot.y) < 130;
    if (loose) steerToward(p, ball.x, ball.y, dt, speed * 1.25);
    else steerToward(p, spot.x, spot.y, dt, speed * 0.8);
    return;
  }
  if (ball.owner === p) return; // Dribbling is driven by the caller, never the AI.
  if (p === presser) {
    // Press the carrier, but stop short and jockey instead of running through them.
    const dx = ball.x - p.x;
    const dy = ball.y - p.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 30) steerToward(p, ball.x, ball.y, dt, speed * 1.12);
    else steerToward(p, p.x + dx * 0.2, p.y + dy * 0.2, dt, speed * 0.5);
    return;
  }
  const spot = ballTeam === p.team ? supportSpot(p, ball, attacksRight) : defensiveSpot(p, ball, attacksRight);
  steerToward(p, spot.x, spot.y, dt, speed * 0.85);
}

/** The outfield player of `team` nearest the ball, for pressing and for control. */
export function nearestOutfield(players, team, ball) {
  let best = null;
  let bestDist = Infinity;
  for (const p of players) {
    if (p.team !== team || p.role === 'keeper') continue;
    const d = Math.hypot(p.x - ball.x, p.y - ball.y);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best;
}

/** Move the controlled player from the input direction, spending stamina on sprints. */
export function moveControlled(p, mx, my, sprint, dt) {
  const len = Math.hypot(mx, my);
  if (len > 0.01) {
    const nx = mx / len;
    const ny = my / len;
    const wantSprint = sprint && p.stamina > 1;
    let speed = PLAYER.walkSpeed * p.speedJitter;
    if (wantSprint) {
      speed *= PLAYER.sprintMultiplier;
      p.stamina = Math.max(0, p.stamina - STAMINA.sprintDrain * dt);
    } else {
      p.stamina = Math.min(STAMINA.max, p.stamina + STAMINA.regen * dt);
    }
    if (p.stamina < STAMINA.tiredBelow) speed *= STAMINA.tiredSpeed;
    p.vx += (nx * speed - p.vx) * Math.min(1, 10 * dt);
    p.vy += (ny * speed - p.vy) * Math.min(1, 10 * dt);
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.faceX = nx;
    p.faceY = ny;
    clampToPitch(p);
  } else {
    p.vx *= Math.max(0, 1 - 8 * dt);
    p.vy *= Math.max(0, 1 - 8 * dt);
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.stamina = Math.min(STAMINA.max, p.stamina + STAMINA.regen * dt);
    clampToPitch(p);
  }
  if (p.tackleTimer > 0) p.tackleTimer -= dt;
}
