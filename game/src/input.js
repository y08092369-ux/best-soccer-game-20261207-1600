// Keyboard and mouse input. Held keys give a steering direction; one-shot presses
// (pass, shoot, tackle, start, pause) are queued as flags and taken once by the loop,
// so a press between two frames is never lost and never counted twice. A mouse click
// on the pitch is a through pass toward that spot.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const SPRINT = new Set(['ShiftLeft', 'ShiftRight']);
const PASS = new Set(['KeyX', 'KeyK']);
const SHOOT = new Set(['Space', 'KeyJ', 'KeyZ']);
const TACKLE = new Set(['KeyC', 'KeyL']);
const CONFIRM = new Set(['Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);

export function createInput(canvas, toPitch) {
  let up = false;
  let down = false;
  let left = false;
  let right = false;
  let sprint = false;
  let pass = false;
  let shoot = false;
  let tackle = false;
  let actions = 0;
  let click = null;

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (SPRINT.has(event.code)) sprint = true;
    else if (PASS.has(event.code)) {
      if (!event.repeat) pass = true;
    } else if (SHOOT.has(event.code)) {
      if (!event.repeat) {
        shoot = true;
        // Space starts the match as well as shooting: the loop flushes the shot on
        // kick-off, so the kick-off taker does not shoot from the halfway line.
        actions |= ACTION_CONFIRM;
      }
    } else if (TACKLE.has(event.code)) {
      if (!event.repeat) tackle = true;
    } else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (SPRINT.has(event.code)) sprint = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    up = false;
    down = false;
    left = false;
    right = false;
    sprint = false;
  });
  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    const point = toPitch(event.clientX - rect.left, event.clientY - rect.top);
    if (point) click = point;
    actions |= ACTION_CONFIRM;
  });

  return {
    /** The steering and one-shot moves for this step; one-shots are consumed. */
    control() {
      const taken = {
        mx: (right ? 1 : 0) - (left ? 1 : 0),
        my: (down ? 1 : 0) - (up ? 1 : 0),
        sprint,
        pass,
        shoot,
        tackle,
        click,
      };
      pass = false;
      shoot = false;
      tackle = false;
      click = null;
      return taken;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** Drop any queued one-shot moves (a Space that started the match must not shoot). */
    flush() {
      pass = false;
      shoot = false;
      tackle = false;
      click = null;
    },
  };
}
