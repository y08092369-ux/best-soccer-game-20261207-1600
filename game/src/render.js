// Drawing only: the match state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the
// backdrop colour. Flat shapes and canvas text; the crowd is a field of dots that
// bounce harder the more excited they are.
import { BALL, FONT, GOAL, PALETTE, PITCH, TEAMS, VIEW } from './config.js';
import { PHASE_FULL, PHASE_GOAL, PHASE_HALF, PHASE_PLAY, clockText, halfText } from './match.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const CROWD_COLOURS = ['#f87171', '#fbbf24', '#60a5fa', '#f8fafc', '#a78bfa'];

/** The crowd: one dot per seat, scattered by an integer hash so the stands never show stripes. */
function hash01(n) {
  let x = (n * 2654435761) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 2246822519) >>> 0;
  x ^= x >>> 13;
  x = Math.imul(x, 3266489917) >>> 0;
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}
const CROWD = [];
for (let i = 0; i < 900; i += 1) {
  const side = i % 4;
  CROWD.push({
    side,
    t: hash01(i),
    u: hash01(i + 10007),
    hue: Math.floor(hash01(i + 20011) * CROWD_COLOURS.length),
    phase: hash01(i + 30013),
  });
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / VIEW.width, height / VIEW.height);
    view.x = (width - VIEW.width * view.scale) / 2;
    view.y = (height - VIEW.height * view.scale) / 2;
  }

  /** Convert a screen pixel back to playfield coordinates, or null outside it. */
  function toPitch(px, py) {
    const x = (px - view.x) / view.scale;
    const y = (py - view.y) / view.scale;
    if (x < 0 || y < 0 || x > VIEW.width || y > VIEW.height) return null;
    return { x, y };
  }

  function text(value, x, y, size, color, align, weight) {
    const key = `${size}:${weight || ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? `${weight} ` : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.fillText(value, x, y);
  }

  function crowdDot(cx, cy, colour, lift) {
    context.fillStyle = colour;
    context.beginPath();
    context.arc(cx, cy - lift, 3.2, 0, Math.PI * 2);
    context.fill();
  }

  function drawCrowd(state, now) {
    const excitement = state.excitement;
    const jump = state.crowdJump;
    for (const dot of CROWD) {
      const bounce = (excitement * 7 + jump * 14) * Math.abs(Math.sin(now * 6 + dot.phase * Math.PI * 2));
      const colour = CROWD_COLOURS[dot.hue];
      if (dot.side === 0) {
        crowdDot(PITCH.x + 30 + dot.t * (PITCH.width - 60), PITCH.y - 52 + dot.u * 34, colour, bounce);
      } else if (dot.side === 1) {
        crowdDot(PITCH.x + 30 + dot.t * (PITCH.width - 60), PITCH.y + PITCH.height + 18 + dot.u * 34, colour, bounce);
      } else if (dot.side === 2) {
        crowdDot(PITCH.x - 62 + dot.u * 40, PITCH.y + 30 + dot.t * (PITCH.height - 60), colour, bounce);
      } else {
        crowdDot(PITCH.x + PITCH.width + 22 + dot.u * 40, PITCH.y + 30 + dot.t * (PITCH.height - 60), colour, bounce);
      }
    }
  }

  function drawPitch() {
    // Mowing stripes.
    for (let i = 0; i < 10; i += 1) {
      context.fillStyle = i % 2 === 0 ? PALETTE.grassA : PALETTE.grassB;
      context.fillRect(PITCH.x + (i * PITCH.width) / 10, PITCH.y, PITCH.width / 10, PITCH.height);
    }
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 3;
    context.strokeRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    // Halfway line and centre circle.
    context.beginPath();
    context.moveTo(PITCH.x + PITCH.width / 2, PITCH.y);
    context.lineTo(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height);
    context.stroke();
    context.beginPath();
    context.arc(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 74, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.line;
    context.beginPath();
    context.arc(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 4, 0, Math.PI * 2);
    context.fill();
    // Penalty boxes, goal areas and arcs, both ends.
    for (const side of [0, 1]) {
      const gx = side === 0 ? PITCH.x : PITCH.x + PITCH.width;
      const dir = side === 0 ? 1 : -1;
      context.strokeRect(Math.min(gx, gx + dir * 150), PITCH.y + PITCH.height / 2 - 130, 150, 260);
      context.strokeRect(Math.min(gx, gx + dir * 62), PITCH.y + PITCH.height / 2 - 82, 62, 164);
      context.beginPath();
      context.arc(gx + dir * 105, PITCH.y + PITCH.height / 2, 4, 0, Math.PI * 2);
      context.fill();
      context.beginPath();
      context.arc(gx + dir * 105, PITCH.y + PITCH.height / 2, 82, side === 0 ? -Math.PI / 3 : Math.PI - Math.PI / 3, side === 0 ? Math.PI / 3 : Math.PI + Math.PI / 3);
      context.stroke();
      // Corner arcs.
      const cy = side === 0 ? PITCH.y : PITCH.y + PITCH.height;
      context.beginPath();
      context.arc(PITCH.x, cy, 18, side === 0 ? 0 : -Math.PI / 2, side === 0 ? Math.PI / 2 : 0);
      context.stroke();
      context.beginPath();
      context.arc(PITCH.x + PITCH.width, cy, 18, side === 0 ? Math.PI / 2 : Math.PI, side === 0 ? Math.PI : Math.PI * 1.5);
      context.stroke();
    }
  }

  function drawGoals() {
    const centreY = PITCH.y + PITCH.height / 2;
    for (const side of [0, 1]) {
      const gx = side === 0 ? PITCH.x : PITCH.x + PITCH.width;
      const dir = side === 0 ? -1 : 1;
      // Net: a pale box behind the line with a mesh.
      context.fillStyle = 'rgba(248, 250, 252, 0.16)';
      context.fillRect(Math.min(gx, gx + dir * GOAL.depth), centreY - GOAL.mouth / 2, GOAL.depth, GOAL.mouth);
      context.strokeStyle = 'rgba(248, 250, 252, 0.45)';
      context.lineWidth = 1;
      for (let i = 1; i < 4; i += 1) {
        context.beginPath();
        context.moveTo(gx + (dir * GOAL.depth * i) / 4, centreY - GOAL.mouth / 2);
        context.lineTo(gx + (dir * GOAL.depth * i) / 4, centreY + GOAL.mouth / 2);
        context.stroke();
      }
      for (let i = 1; i < 6; i += 1) {
        context.beginPath();
        context.moveTo(Math.min(gx, gx + dir * GOAL.depth), centreY - GOAL.mouth / 2 + (GOAL.mouth * i) / 6);
        context.lineTo(Math.max(gx, gx + dir * GOAL.depth), centreY - GOAL.mouth / 2 + (GOAL.mouth * i) / 6);
        context.stroke();
      }
      // Posts and crossbar.
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.arc(gx, centreY - GOAL.mouth / 2, GOAL.postRadius, 0, Math.PI * 2);
      context.arc(gx, centreY + GOAL.mouth / 2, GOAL.postRadius, 0, Math.PI * 2);
      context.fill();
      context.fillRect(gx - 3, centreY - GOAL.mouth / 2 - 3, 6, 6);
      context.fillRect(gx - 3, centreY + GOAL.mouth / 2 - 3, 6, 6);
    }
  }

  function drawPlayer(p, state, now) {
    const team = TEAMS[p.team];
    const isControlled = state.controlled === p;
    const isCelebrating = state.phase === PHASE_GOAL && state.celebrant === p;
    // Shadow.
    context.fillStyle = 'rgba(0, 0, 0, 0.25)';
    context.beginPath();
    context.ellipse(p.x + 2, p.y + 9, 13, 5, 0, 0, Math.PI * 2);
    context.fill();
    // Ring for the player you control, with a small arrow above them.
    if (isControlled && state.phase === PHASE_PLAY) {
      context.strokeStyle = '#ffffff';
      context.lineWidth = 2.5;
      context.beginPath();
      context.arc(p.x, p.y, PLAYER_RADIUS + 5, 0, Math.PI * 2);
      context.stroke();
      const bob = Math.sin(now * 5) * 2;
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.moveTo(p.x, p.y - 30 + bob);
      context.lineTo(p.x - 7, p.y - 40 + bob);
      context.lineTo(p.x + 7, p.y - 40 + bob);
      context.closePath();
      context.fill();
    }
    // Body: shirt circle, darker ring, number.
    context.fillStyle = team.shirt;
    context.beginPath();
    context.arc(p.x, p.y, PLAYER_RADIUS, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = team.shirtDark;
    context.lineWidth = 2;
    context.stroke();
    if (isCelebrating) {
      // Arms out: two short lines either side.
      context.strokeStyle = team.shirt;
      context.lineWidth = 4;
      context.beginPath();
      context.moveTo(p.x - 12, p.y - 2);
      context.lineTo(p.x - 24, p.y - 12);
      context.moveTo(p.x + 12, p.y - 2);
      context.lineTo(p.x + 24, p.y - 12);
      context.stroke();
    }
    context.fillStyle = team.number;
    context.font = `bold 12px ${FONT}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(String(p.number), p.x, p.y + 0.5);
    // Stamina bar over the controlled player.
    if (isControlled && state.phase === PHASE_PLAY) {
      const w = 40;
      const frac = p.stamina / 100;
      context.fillStyle = 'rgba(0, 0, 0, 0.45)';
      context.fillRect(p.x - w / 2, p.y + 20, w, 5);
      context.fillStyle = frac < 0.25 ? PALETTE.red : PALETTE.gold;
      context.fillRect(p.x - w / 2, p.y + 20, w * frac, 5);
    }
  }

  function drawBall(ball) {
    const heightScale = 1 + ball.z / 260;
    // Shadow stays on the grass and shrinks as the ball rises.
    const shadowR = BALL.radius * (1 - Math.min(0.45, ball.z / 500));
    context.fillStyle = 'rgba(0, 0, 0, 0.3)';
    context.beginPath();
    context.ellipse(ball.x, ball.y + 4, shadowR + 2, shadowR * 0.45, 0, 0, Math.PI * 2);
    context.fill();
    // The ball itself, lifted by its height, with dark patches so it reads at speed.
    const by = ball.y - ball.z;
    context.fillStyle = PALETTE.ball;
    context.beginPath();
    context.arc(ball.x, by, BALL.radius * heightScale, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#1e293b';
    context.lineWidth = 1.5;
    context.stroke();
    context.fillStyle = '#1e293b';
    context.beginPath();
    context.arc(ball.x - 2.5, by - 1.5, 2.4, 0, Math.PI * 2);
    context.arc(ball.x + 3, by + 2.5, 1.8, 0, Math.PI * 2);
    context.fill();
  }

  function drawScoreboard(state) {
    const w = 460;
    const h = 46;
    const x = (VIEW.width - w) / 2;
    const y = 8;
    context.fillStyle = 'rgba(10, 18, 13, 0.88)';
    context.beginPath();
    context.roundRect(x, y, w, h, 10);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1.5;
    context.stroke();
    context.textBaseline = 'middle';
    text(TEAMS.home.short, x + 18, y + h / 2 + 1, 22, TEAMS.home.shirt, 'left', 'bold');
    text(String(state.score.home), x + 92, y + h / 2 + 1, 26, PALETTE.text, 'center', 'bold');
    text('–', x + w / 2, y + h / 2 + 1, 22, PALETTE.muted, 'center', 'bold');
    text(String(state.score.away), x + w - 92, y + h / 2 + 1, 26, PALETTE.text, 'center', 'bold');
    text(TEAMS.away.short, x + w - 18, y + h / 2 + 1, 22, TEAMS.away.shirt, 'right', 'bold');
    text(clockText(state), x + w / 2, y + h / 2 - 9, 15, PALETTE.text, 'center', 'bold');
    text(halfText(state), x + w / 2, y + h / 2 + 10, 11, PALETTE.muted, 'center');
  }

  function drawHud(state) {
    // Bottom strip: who you are and what to press, on a solid bar so the crowd
    // never crowds the words.
    context.fillStyle = 'rgba(10, 18, 13, 0.88)';
    context.fillRect(0, VIEW.height - 32, VIEW.width, 32);
    context.textBaseline = 'alphabetic';
    const you = state.controlled;
    if (you && state.phase === PHASE_PLAY) {
      text(`You: ${you.name} #${you.number}   ·   WASD move · Shift sprint · X pass · Space shoot · C tackle · Click: through pass · P pause`, 24, VIEW.height - 11, 14, PALETTE.text, 'left');
    } else {
      text('WASD move · Shift sprint · X pass · Space shoot · C tackle · Click: through pass · P pause', 24, VIEW.height - 11, 14, PALETTE.muted, 'left');
    }
  }

  function drawBanner(state) {
    if (state.bannerTimer <= 0 || !state.banner) return;
    const pop = state.phase === PHASE_GOAL ? 1 + 0.12 * Math.sin(Math.min(1, (GOAL_CELEBRATION - state.celebration) * 6)) : 1;
    const size = Math.round(54 * pop);
    context.textBaseline = 'middle';
    context.font = `bold ${size}px ${FONT}`;
    const bw = context.measureText(state.banner).width + 70;
    context.fillStyle = 'rgba(10, 18, 13, 0.72)';
    context.beginPath();
    context.roundRect((VIEW.width - bw) / 2, VIEW.height / 2 - 170, bw, 76, 14);
    context.fill();
    text(state.banner, VIEW.width / 2, VIEW.height / 2 - 131, size, PALETTE.gold, 'center', 'bold');
  }

  function drawPanel(title, lines, prompt) {
    const width = 640;
    const lineH = 30;
    const height = 150 + lines.length * lineH + 74;
    const x = (VIEW.width - width) / 2;
    const y = (VIEW.height - height) / 2;
    context.fillStyle = 'rgba(16, 28, 21, 0.94)';
    context.beginPath();
    context.roundRect(x, y, width, height, 16);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.stroke();
    context.textBaseline = 'alphabetic';
    text(title, VIEW.width / 2, y + 74, 44, PALETTE.text, 'center', 'bold');
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], VIEW.width / 2, y + 122 + i * lineH, 19, PALETTE.muted, 'center');
    }
    text(prompt, VIEW.width / 2, y + height - 34, 20, PALETTE.gold, 'center', 'bold');
  }

  /** Paint one frame: stands and crowd, pitch, goals, players, ball, scoreboard, panels. */
  function draw(state, screen, best, now) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    // Stands: dark bands around the pitch.
    context.fillStyle = PALETTE.stand;
    context.fillRect(0, 0, VIEW.width, VIEW.height);
    context.fillStyle = PALETTE.standEdge;
    context.fillRect(PITCH.x - 78, PITCH.y - 66, PITCH.width + 156, 58);
    context.fillRect(PITCH.x - 78, PITCH.y + PITCH.height + 8, PITCH.width + 156, 58);
    context.fillRect(PITCH.x - 78, PITCH.y - 8, 70, PITCH.height + 16);
    context.fillRect(PITCH.x + PITCH.width + 8, PITCH.y - 8, 70, PITCH.height + 16);
    drawCrowd(state, now);
    drawPitch();
    drawGoals();
    for (const p of state.players) drawPlayer(p, state, now);
    drawBall(state.ball);
    drawScoreboard(state);
    if (screen === SCREEN_TITLE) {
      drawPanel('EMBER CUP SOCCER', [
        `${TEAMS.home.name} vs ${TEAMS.away.name} — a five-a-side match,`,
        'two 45-minute halves in two and a half minutes.',
        'Pass to shape the move, sprint when it matters,',
        'and shoot when the keeper is out of position.',
        '',
        `Best result: ${best}`,
      ], 'Press Space or click to kick off');
      return;
    }
    drawHud(state);
    drawBanner(state);
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The clock is stopped. The crowd waits.'], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      const home = state.stats.home;
      const away = state.stats.away;
      const result = state.winner
        ? `${TEAMS[state.winner].name} win ${state.score.home} – ${state.score.away}`
        : `A draw, ${state.score.home} – ${state.score.away}`;
      drawPanel('FULL TIME', [
        result,
        `Shots: ${TEAMS.home.short} ${home.shots} · ${TEAMS.away.short} ${away.shots}`,
        `Passes: ${TEAMS.home.short} ${home.passes} · ${TEAMS.away.short} ${away.passes}`,
        `Best result: ${best}`,
      ], 'Press Space or click to play again');
    } else if (state.phase === PHASE_HALF) {
      drawPanel('HALF TIME', [
        `${TEAMS.home.name} ${state.score.home} – ${state.score.away} ${TEAMS.away.name}`,
        'The teams swap ends for the second half.',
      ], 'Second half kicks off shortly');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toPitch };
}

const PLAYER_RADIUS = 13;
const GOAL_CELEBRATION = 3.2;
