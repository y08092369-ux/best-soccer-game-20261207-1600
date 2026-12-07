// The match: the clock, the score, the phases (kickoff, play, goal, half time, full
// time) and the moves — passing, shooting, tackling, collecting a loose ball. It owns
// the state; the renderer only paints it and the input only feeds it a control each step.
import { BALL, GOAL, MATCH, PITCH, PLAYER, STEP, TEAMS } from './config.js';
import { BALL_GOAL_LEFT, BALL_GOAL_RIGHT, BALL_OUT, BALL_POST, createBall, kickBall, stopBall, stepBall } from './ball.js';
import { createSquads, moveControlled, nearestOutfield, placeForKickoff, updateAiPlayer } from './players.js';

export const EVENT_NONE = 0;
export const EVENT_GOAL = 1;
export const EVENT_POST = 2;
export const EVENT_WHISTLE = 4;
export const EVENT_KICK = 8;
export const EVENT_PASS = 16;
export const EVENT_SHOT = 32;
export const EVENT_OUT = 64;
export const EVENT_SAVE = 128;

export const PHASE_TITLE = 'title';
export const PHASE_PLAY = 'play';
export const PHASE_GOAL = 'goal';
export const PHASE_HALF = 'half';
export const PHASE_FULL = 'full';

const GOAL_CELEBRATION = 3.2;
const HALF_BREAK = 4;
const RESTART_PAUSE = 1.1;
const STAMINA_TIRED = 25;

export function createMatch(random) {
  const players = createSquads();
  const ball = createBall();
  const state = {
    players,
    ball,
    random,
    phase: PHASE_TITLE,
    score: { home: 0, away: 0 },
    half: 1,
    elapsed: 0,
    homeAttacksRight: true,
    kickingOff: 'home',
    controlled: null,
    celebration: 0,
    breakTimer: 0,
    restartTimer: 0,
    banner: '',
    bannerTimer: 0,
    excitement: 0.25,
    crowdJump: 0,
    stats: {
      home: { shots: 0, passes: 0, completed: 0 },
      away: { shots: 0, passes: 0, completed: 0 },
    },
    lastGoalTeam: null,
    celebrant: null,
    winner: null,
    switchCooldown: 0,
  };
  resetForKickoff(state);
  return state;
}

function resetForKickoff(state) {
  const { ball } = state;
  placeForKickoff(state.players, state.homeAttacksRight, state.kickingOff);
  stopBall(ball, PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2);
  const taker = state.players.find((p) => p.team === state.kickingOff && p.role === 'forward');
  ball.owner = taker || null;
  if (taker) {
    ball.x = taker.x;
    ball.y = taker.y;
  }
  state.controlled = state.players.find((p) => p.team === 'home' && p.role === 'forward' && p.number === 9) || null;
  state.restartTimer = 0;
}

/** Match minutes shown on the clock: 150 real seconds read as 90 minutes. */
export function clockMinutes(state) {
  return (state.elapsed / MATCH.realSeconds) * MATCH.matchMinutes;
}

export function clockText(state) {
  const minutes = clockMinutes(state);
  const whole = Math.floor(minutes);
  const seconds = Math.floor((minutes - whole) * 60);
  return `${String(whole).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function halfText(state) {
  if (state.phase === PHASE_FULL) return 'FULL TIME';
  return state.half === 1 ? '1ST HALF' : '2ND HALF';
}

function goalTarget(state, team) {
  const attacksRight = team === 'home' ? state.homeAttacksRight : !state.homeAttacksRight;
  const goalX = attacksRight ? PITCH.x + PITCH.width : PITCH.x;
  return { x: goalX, y: PITCH.y + PITCH.height / 2 };
}

function pickPassTarget(state, passer, dx, dy) {
  let best = null;
  let bestScore = -Infinity;
  const len = Math.hypot(dx, dy) || 1;
  const nx = dx / len;
  const ny = dy / len;
  for (const mate of state.players) {
    if (mate.team !== passer.team || mate === passer || mate.role === 'keeper') continue;
    const rx = mate.x - passer.x;
    const ry = mate.y - passer.y;
    const dist = Math.hypot(rx, ry);
    if (dist < 30) continue;
    const align = (rx * nx + ry * ny) / dist;
    if (align < -0.2) continue;
    const forward = passer.team === 'home' ? rx : -rx;
    const open = nearestOpponentDistance(state, mate);
    const score = align * 2 + Math.min(1, forward / 400) + Math.min(1, open / 160) - dist / 900;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

function nearestOpponentDistance(state, player) {
  let best = Infinity;
  for (const other of state.players) {
    if (other.team === player.team) continue;
    best = Math.min(best, Math.hypot(other.x - player.x, other.y - player.y));
  }
  return best;
}

function doPass(state, passer, tx, ty) {
  const dx = tx - passer.x;
  const dy = ty - passer.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 10) return EVENT_NONE;
  const lead = 0.18;
  const target = pickPassTarget(state, passer, dx, dy);
  let aimX = tx;
  let aimY = ty;
  if (target) {
    aimX = target.x + target.vx * lead;
    aimY = target.y + target.vy * lead;
  }
  kickBall(state.ball, aimX - passer.x, aimY - passer.y, BALL.passSpeed, 0, passer.team);
  state.stats[passer.team].passes += 1;
  state.ball.lastTouch = passer.team;
  return EVENT_PASS;
}

function doShoot(state, shooter) {
  // A shot needs a wind-up: no player shoots twice in a second.
  if (shooter.shootTimer > 0) return EVENT_NONE;
  shooter.shootTimer = 1.0;
  const target = goalTarget(state, shooter.team);
  const dist = Math.hypot(target.x - shooter.x, target.y - shooter.y);
  // A defender standing in the shot's path blocks it: shooting into a crowd is wasted.
  for (const other of state.players) {
    if (other.team === shooter.team) continue;
    const ax = target.x - shooter.x;
    const ay = target.y - shooter.y;
    const len2 = ax * ax + ay * ay;
    if (len2 === 0) continue;
    const t = Math.max(0, Math.min(1, ((other.x - shooter.x) * ax + (other.y - shooter.y) * ay) / len2));
    const px = shooter.x + ax * t;
    const py = shooter.y + ay * t;
    if (Math.hypot(other.x - px, other.y - py) < 26 && state.random() < 0.35) {
      // Blocked: the ball ricochets sideways, away from the shooter.
      const side = state.random() < 0.5 ? -1 : 1;
      const perpX = -ay / (Math.hypot(ax, ay) || 1);
      const perpY = ax / (Math.hypot(ax, ay) || 1);
      kickBall(state.ball, perpX * side, perpY * side, 380, 60, shooter.team, false);
      state.stats[shooter.team].shots += 1;
      return EVENT_KICK;
    }
  }
  // Aim inside the mouth, but a tired or distant shooter sprays it: some shots go wide.
  const spread = GOAL.mouth * (0.55 + Math.min(0.5, dist / 700) + (shooter.stamina < STAMINA_TIRED ? 0.25 : 0));
  const aimY = target.y + (state.random() - 0.5) * spread;
  const power = BALL.shootSpeed * (0.85 + Math.min(0.3, dist / 1500));
  const rise = 150 + dist * 0.22;
  kickBall(state.ball, target.x - shooter.x, aimY - shooter.y, power, rise, shooter.team, true);
  state.stats[shooter.team].shots += 1;
  state.excitement = Math.min(1, state.excitement + 0.35);
  return EVENT_SHOT;
}

/**
 * The keeper's save: a fast ball flying at the goal, with the keeper near its line,
 * is parried back into play instead of going in. A ball the keeper cannot reach still
 * scores, so shooting into the corners beats them.
 */
function tryKeeperSave(state) {
  const { ball } = state;
  if (ball.owner || !ball.shot || Math.hypot(ball.vx, ball.vy) < 380 || ball.z >= GOAL.crossbarZ) return EVENT_NONE;
  const headingLeft = ball.vx < 0;
  const goalX = headingLeft ? PITCH.x : PITCH.x + PITCH.width;
  const defending = (headingLeft ? state.homeAttacksRight : !state.homeAttacksRight) ? 'home' : 'away';
  const keeper = state.players.find((p) => p.team === defending && p.role === 'keeper');
  if (!keeper) return EVENT_NONE;
  const distToLine = Math.abs(ball.x - goalX);
  if (distToLine > 130) return EVENT_NONE;
  // Where the ball will cross the line, not where it is now: the keeper dives at the
  // crossing point, so a shot placed near a post beats them even while it is still
  // travelling across the box.
  const timeToLine = (goalX - ball.x) / ball.vx;
  if (timeToLine <= 0 || timeToLine > 0.6) return EVENT_NONE;
  const crossY = ball.y + ball.vy * timeToLine;
  const centreY = PITCH.y + PITCH.height / 2;
  if (Math.abs(crossY - centreY) > GOAL.mouth / 2 + 12) return EVENT_NONE; // Heading wide anyway.
  const corner = Math.max(0, Math.abs(crossY - centreY) - 40) * 0.5;
  const reach = Math.max(14, 28 + (state.random() < 0.4 ? 12 : 0) - corner + timeToLine * 90);
  if (Math.abs(crossY - keeper.y) > reach) return EVENT_NONE;
  if (state.random() < 0.12) return EVENT_NONE; // Beaten anyway: a fumble, or unsighted.
  if (state.random() < 0.35) {
    // Caught cleanly: the keeper holds it and the attack is over.
    stopBall(ball, keeper.x, keeper.y);
    ball.owner = keeper;
    ball.lastTouch = defending;
    state.excitement = Math.min(1, state.excitement + 0.3);
    return EVENT_SAVE;
  }
  // Parry: hard, back out and wide, with a little height, so the rebound falls to a
  // defender on the wing or runs out, not straight back to the shooter.
  ball.vx = -ball.vx * 0.75 + (state.random() - 0.5) * 120;
  ball.vy = (state.random() - 0.5) * 700 + (ball.y - keeper.y) * 2;
  ball.vz = 200;
  ball.shot = false;
  ball.lastTouch = defending;
  state.excitement = Math.min(1, state.excitement + 0.4);
  return EVENT_SAVE;
}

function tryCollect(state) {
  const { ball } = state;
  if (ball.owner || ball.z > 30) return;
  let best = null;
  let bestDist = Infinity;
  for (const p of state.players) {
    const d = Math.hypot(p.x - ball.x, p.y - ball.y);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  if (best && bestDist < PLAYER.collectRange && Math.hypot(ball.vx, ball.vy) < 420) {
    ball.owner = best;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    ball.z = 0;
    ball.shot = false;
    ball.lastTouch = best.team;
    if (best.team === 'home') state.stats.home.completed += 1;
    else state.stats.away.completed += 1;
  }
}

function tryTackle(state, tackler) {
  const { ball } = state;
  if (!ball.owner || ball.owner.team === tackler.team || tackler.tackleTimer > 0) return EVENT_NONE;
  const carrier = ball.owner;
  const dist = Math.hypot(tackler.x - carrier.x, tackler.y - carrier.y);
  if (dist > PLAYER.tackleRange) return EVENT_NONE;
  tackler.tackleTimer = PLAYER.tackleCooldown;
  // The human times a tackle better than the AI does.
  const chance = tackler === state.controlled ? PLAYER.stealChance : PLAYER.stealChance * 0.72;
  if (state.random() < chance) {
    ball.owner = tackler;
    ball.lastTouch = tackler.team;
    ball.shot = false;
    return EVENT_KICK;
  }
  return EVENT_NONE;
}

function onGoal(state, scoringTeam) {
  state.score[scoringTeam] += 1;
  state.lastGoalTeam = scoringTeam;
  // The scorer runs to the corner, arms out: the nearest of their team to the ball.
  let celebrant = null;
  let bestDist = Infinity;
  for (const p of state.players) {
    if (p.team !== scoringTeam) continue;
    const d = Math.hypot(p.x - state.ball.x, p.y - state.ball.y);
    if (d < bestDist) {
      bestDist = d;
      celebrant = p;
    }
  }
  state.celebrant = celebrant;
  state.phase = PHASE_GOAL;
  state.celebration = GOAL_CELEBRATION;
  state.banner = `GOAL! ${TEAMS[scoringTeam].name} score!`;
  state.bannerTimer = GOAL_CELEBRATION;
  state.excitement = 1;
  state.crowdJump = 1;
  state.kickingOff = scoringTeam === 'home' ? 'away' : 'home';
  return EVENT_GOAL | EVENT_WHISTLE;
}

function onOut(state) {
  const other = state.ball.lastTouch === 'home' ? 'away' : 'home';
  state.banner = state.ball.outY < PITCH.y || state.ball.outY > PITCH.y + PITCH.height
    ? 'Throw-in'
    : 'Goal kick';
  state.bannerTimer = 1.2;
  const x = Math.min(PITCH.x + PITCH.width - 40, Math.max(PITCH.x + 40, state.ball.outX));
  const y = Math.min(PITCH.y + PITCH.height - 40, Math.max(PITCH.y + 40, state.ball.outY));
  stopBall(state.ball, x, y);
  const taker = nearestOutfield(state.players, other, state.ball);
  if (taker) {
    taker.x = x;
    taker.y = y;
    state.ball.owner = taker;
  }
  state.phase = PHASE_PLAY;
  state.restartTimer = RESTART_PAUSE;
  return EVENT_OUT | EVENT_WHISTLE;
}

function endHalf(state) {
  if (state.half === 1) {
    state.half = 2;
    state.homeAttacksRight = !state.homeAttacksRight;
    state.kickingOff = 'home';
    state.phase = PHASE_HALF;
    state.breakTimer = HALF_BREAK;
    state.banner = 'HALF TIME';
    state.bannerTimer = HALF_BREAK;
    resetForKickoff(state);
    return EVENT_WHISTLE;
  }
  state.phase = PHASE_FULL;
  state.winner =
    state.score.home === state.score.away
      ? null
      : state.score.home > state.score.away
        ? 'home'
        : 'away';
  // No banner: the full-time panel carries the result, and a banner under it would
  // show through and double it.
  state.banner = '';
  state.bannerTimer = 0;
  state.excitement = 0.8;
  return EVENT_WHISTLE;
}

/**
 * Advance the match one fixed step. `ctrl` is the human control for this step
 * ({mx, my, sprint, pass, shoot, tackle, click}) or null for the title screen's
 * idle sway. Returns what happened as EVENT_* flags.
 */
export function stepMatch(state, ctrl, dt) {
  let events = EVENT_NONE;
  if (state.bannerTimer > 0) state.bannerTimer -= dt;
  state.excitement = Math.max(0.15, state.excitement - dt * 0.03);
  if (state.crowdJump > 0) state.crowdJump = Math.max(0, state.crowdJump - dt * 0.5);
  if (state.switchCooldown > 0) state.switchCooldown -= dt;

  if (state.phase === PHASE_TITLE) {
    // Idle sway behind the title panel: the ball sits at the spot, players hold shape.
    return events;
  }
  if (state.phase === PHASE_GOAL) {
    state.celebration -= dt;
    if (state.celebration <= 0) {
      state.phase = PHASE_PLAY;
      resetForKickoff(state);
      state.restartTimer = RESTART_PAUSE;
    }
    return events;
  }
  if (state.phase === PHASE_HALF) {
    state.breakTimer -= dt;
    if (state.breakTimer <= 0) {
      state.phase = PHASE_PLAY;
      state.banner = 'Second half';
      state.bannerTimer = 1.5;
    }
    return events;
  }
  if (state.phase === PHASE_FULL) return events;
  if (state.restartTimer > 0) {
    state.restartTimer -= dt;
    return events;
  }

  // --- play: the clock runs, and only the second half can end the match.
  state.elapsed += dt;
  if (state.elapsed >= MATCH.realSeconds) {
    state.elapsed = MATCH.realSeconds;
    return endHalf(state);
  }
  if (state.half === 1 && state.elapsed >= MATCH.halfSeconds) {
    state.elapsed = MATCH.halfSeconds;
    return endHalf(state);
  }

  const { ball } = state;
  const homeAttacksRight = state.homeAttacksRight;

  // The shot wind-up ticks down for everyone.
  for (const p of state.players) {
    if (p.shootTimer > 0) p.shootTimer -= dt;
  }

  // Who the human controls: the home outfielder nearest the ball, with a short
  // hold so control does not flicker between two players every step.
  const nearest = nearestOutfield(state.players, 'home', ball);
  if (nearest && state.switchCooldown <= 0 && nearest !== state.controlled) {
    const currentDist = state.controlled ? Math.hypot(state.controlled.x - ball.x, state.controlled.y - ball.y) : Infinity;
    const newDist = Math.hypot(nearest.x - ball.x, nearest.y - ball.y);
    if (!state.controlled || newDist < currentDist - 24 || ball.owner === nearest || ball.owner === state.controlled) {
      state.controlled = nearest;
      state.switchCooldown = 0.4;
    }
  }

  // Move the controlled player; the AI moves everyone else.
  if (ctrl && state.controlled) {
    moveControlled(state.controlled, ctrl.mx, ctrl.my, ctrl.sprint, dt);
  }
  const homePresser = nearestOutfield(state.players, 'home', ball);
  const awayPresser = nearestOutfield(state.players, 'away', ball);
  for (const p of state.players) {
    if (p === state.controlled) continue;
    if (ball.owner === p) continue;
    const attacksRight = p.team === 'home' ? homeAttacksRight : !homeAttacksRight;
    updateAiPlayer(
      p,
      {
        ball,
        attacksRight,
        ballTeam: ball.owner ? ball.owner.team : ball.lastTouch,
        presser: p.team === 'home' ? homePresser : awayPresser,
      },
      dt,
    );
  }

  // The ball carrier dribbles: the ball rides just ahead of their feet.
  if (ball.owner) {
    const carrier = ball.owner;
    if (carrier === state.controlled && ctrl) {
      ball.x = carrier.x + carrier.faceX * PLAYER.dribbleOffset;
      ball.y = carrier.y + carrier.faceY * PLAYER.dribbleOffset;
    } else if (carrier.role === 'keeper') {
      // A keeper with the ball throws it out to a defender at once.
      const defender = state.players.find((p) => p.team === carrier.team && p.role === 'defender');
      if (defender) events |= doPass(state, carrier, defender.x, defender.y);
    } else {
      // AI carriers run at the goal, steering into space away from the nearest
      // defender, pass when pressed, and shoot when they are close enough.
      const target = goalTarget(state, carrier.team);
      const dist = Math.hypot(target.x - carrier.x, target.y - carrier.y);
      const goalX = target.x;
      let dirX = (goalX - carrier.x) / (dist || 1);
      let dirY = (target.y - carrier.y) / (dist || 1);
      let nearest = Infinity;
      let nearestFoe = null;
      for (const other of state.players) {
        if (other.team === carrier.team) continue;
        const d = Math.hypot(other.x - carrier.x, other.y - carrier.y);
        if (d < nearest) {
          nearest = d;
          nearestFoe = other;
        }
      }
      if (nearestFoe && nearest < 130) {
        const awayX = (carrier.x - nearestFoe.x) / (nearest || 1);
        const awayY = (carrier.y - nearestFoe.y) / (nearest || 1);
        dirX = dirX * 0.7 + awayX * 0.55;
        dirY = dirY * 0.7 + awayY * 0.55;
        const dlen = Math.hypot(dirX, dirY) || 1;
        dirX /= dlen;
        dirY /= dlen;
      }
      carrier.faceX = dirX;
      carrier.faceY = dirY;
      const speed = PLAYER.walkSpeed * 0.92 * carrier.speedJitter;
      carrier.x += dirX * speed * dt;
      carrier.y += dirY * speed * dt;
      ball.x = carrier.x + dirX * PLAYER.dribbleOffset;
      ball.y = carrier.y + dirY * PLAYER.dribbleOffset;
      if (nearest < 60 && state.random() < dt * 1.8) {
        events |= doPass(state, carrier, carrier.x + dirX * 160, carrier.y + dirY * 160);
      } else if (dist < 200 && state.random() < dt * 2.0) {
        events |= doShoot(state, carrier);
      } else if (dist < 260 && state.random() < dt * 1.4) {
        events |= doShoot(state, carrier);
      }
    }
  }

  // Human moves with the ball.
  if (ctrl && state.controlled) {
    if (ctrl.tackle) events |= tryTackle(state, state.controlled);
    if (ball.owner === state.controlled) {
      if (ctrl.shoot) events |= doShoot(state, state.controlled);
      else if (ctrl.pass) events |= doPass(state, state.controlled, state.controlled.x + state.controlled.faceX * 120, state.controlled.y + state.controlled.faceY * 120);
      else if (ctrl.click) events |= doPass(state, state.controlled, ctrl.click.x, ctrl.click.y);
    }
  }

  tryCollect(state);
  const ballEvents = stepBall(ball, dt);
  if (!(ballEvents & (BALL_GOAL_LEFT | BALL_GOAL_RIGHT | BALL_OUT))) {
    events |= tryKeeperSave(state);
  }
  // AI pressing: the nearest defender lunges when close to the carrier.
  if (ball.owner) {
    for (const p of state.players) {
      if (p === state.controlled || ball.owner === p || p.team === ball.owner.team) continue;
      if (p.tackleTimer > 0) continue;
      const d = Math.hypot(p.x - ball.owner.x, p.y - ball.owner.y);
      if (d < PLAYER.tackleRange && state.random() < dt * 1.6) events |= tryTackle(state, p);
    }
  }
  if (ballEvents & BALL_GOAL_LEFT) {
    events |= onGoal(state, homeAttacksRight ? 'away' : 'home');
  } else if (ballEvents & BALL_GOAL_RIGHT) {
    events |= onGoal(state, homeAttacksRight ? 'home' : 'away');
  } else if (ballEvents & BALL_OUT) {
    events |= onOut(state);
  }
  if (ballEvents & BALL_POST) {
    events |= EVENT_POST;
    state.excitement = Math.min(1, state.excitement + 0.3);
  }
  // A shot flying at the goal lifts the crowd even before it lands.
  if (!ball.owner && Math.hypot(ball.vx, ball.vy) > 500) {
    state.excitement = Math.min(1, state.excitement + dt * 0.2);
  }
  return events;
}

/** Start the match from the title screen. */
export function startMatch(state) {
  state.phase = PHASE_PLAY;
  state.elapsed = 0;
  state.half = 1;
  state.score = { home: 0, away: 0 };
  state.homeAttacksRight = true;
  state.kickingOff = 'home';
  state.stats = {
    home: { shots: 0, passes: 0, completed: 0 },
    away: { shots: 0, passes: 0, completed: 0 },
  };
  state.winner = null;
  state.excitement = 0.3;
  resetForKickoff(state);
}
