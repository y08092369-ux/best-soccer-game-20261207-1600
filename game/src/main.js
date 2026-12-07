// Boot and the one loop: input is read every frame, the match advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title, play, paused and full time.
//
// ?seed=N fixes the match's random draws. ?shot=kickoff|play|shot|goal|fulltime (with
// &seed=N) stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { EVENT_GOAL, EVENT_KICK, EVENT_OUT, EVENT_PASS, EVENT_POST, EVENT_SAVE, EVENT_SHOT, EVENT_WHISTLE, PHASE_FULL, createMatch, startMatch, stepMatch } from './match.js';
import { ACTION_CONFIRM, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const state = createMatch(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

// Exposed for play-testing from the console: the match state and the screen.
window.__game = { state, screen: SCREEN_TITLE };

function readBest() {
  try {
    return window.localStorage.getItem(BEST_KEY) ?? 'No match yet — win your first!';
  } catch {
    return 'No match yet — win your first!';
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, value);
  } catch {
    // Storage can be off (private windows): the best result then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, state);
  window.__game.screen = scene.screen;
  let painted = 0;
  function paint() {
    renderer.draw(state, scene.screen, readBest(), 1.2);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, renderer.toPitch);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each goal.
  function announce(message) {
    status.textContent = message;
  }

  function react(events) {
    if (events & EVENT_KICK) audio.kick(1);
    if (events & EVENT_PASS) audio.kick(0.6);
    if (events & EVENT_SHOT) audio.kick(1.4);
    if (events & EVENT_POST) audio.post();
    if (events & EVENT_SAVE) audio.post();
    if (events & EVENT_GOAL) {
      audio.cheer();
      announce(`${state.banner} ${state.score.home} – ${state.score.away}.`);
    }
    if (events & EVENT_WHISTLE) audio.whistle(state.phase === PHASE_FULL ? 3 : 1);
    if (events & EVENT_OUT) announce('Out of play.');
    audio.setCrowd(state.excitement);
  }

  function kickOff() {
    audio.unlock();
    startMatch(state);
    input.flush();
    screen = SCREEN_PLAY;
    window.__game.screen = screen;
    audio.whistle(1);
    announce(`Kick off. ${state.score.home} – ${state.score.away}.`);
  }

  function endMatch() {
    screen = SCREEN_OVER;
    window.__game.screen = screen;
    const result = state.winner
      ? `${state.score.home} – ${state.score.away} to the ${state.winner === 'home' ? 'Amber Foxes' : 'Teal Herons'}`
      : `a ${state.score.home} – ${state.score.away} draw`;
    saveBest(`Last match: ${result}`);
    best = readBest();
    announce(`Full time. ${result}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) kickOff();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      window.__game.screen = screen;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      input.flush();
      screen = SCREEN_PLAY;
      window.__game.screen = screen;
      announce('Playing.');
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      stepMatch(state, null, STEP);
      return;
    }
    const events = stepMatch(state, input.control(), STEP);
    react(events);
    if (state.phase === PHASE_FULL && screen === SCREEN_PLAY) endMatch();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(state, screen, best, now / 1000);
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      window.__game.screen = screen;
      announce('Paused.');
    }
  });

  announce('Ember Cup Soccer. Press Space or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
