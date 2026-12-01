// Keyboard and mouse state, kept apart from the world so the game, the
// staged screenshots and the autotest can all drive the same step().
export function createInput() {
  return {
    keys: new Set(),
    mx: 0, // movement vector, -1..1 each axis
    my: 0,
    aimAngle: null, // radians from the player toward the mouse
    aimX: 0, // mouse position in world coordinates
    aimY: 0,
    gather: false, // hold to harvest the nearest node
    attack: false, // click to swing
    attackQueued: false, // a click since the last tick
    mouseDown: false,
  };
}

const MOVE_KEYS = {
  KeyW: [0, -1], ArrowUp: [0, -1],
  KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
};

/** Recompute the movement vector from the keys currently held. */
export function refreshMove(input) {
  let x = 0;
  let y = 0;
  for (const code of input.keys) {
    const d = MOVE_KEYS[code];
    if (d) {
      x += d[0];
      y += d[1];
    }
  }
  input.mx = x;
  input.my = y;
  // Gathering is Space, or holding the mouse button on a node.
  input.gather = input.keys.has('Space') || input.mouseDown;
}

export function attachInput(input, canvas, callbacks) {
  const onKeyDown = (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    input.keys.add(e.code);
    refreshMove(input);
    if (callbacks.onKey) callbacks.onKey(e.code);
  };
  const onKeyUp = (e) => {
    input.keys.delete(e.code);
    refreshMove(input);
  };
  const onMouseMove = (e) => {
    const rect = canvas.getBoundingClientRect();
    callbacks.setAim(e.clientX - rect.left, e.clientY - rect.top);
  };
  const onMouseDown = (e) => {
    if (e.button !== 0) return;
    input.mouseDown = true;
    input.attackQueued = true;
    refreshMove(input);
    if (callbacks.onClick) callbacks.onClick(e.clientX, e.clientY);
  };
  const onMouseUp = () => {
    input.mouseDown = false;
    refreshMove(input);
  };
  const onBlur = () => {
    input.keys.clear();
    input.mouseDown = false;
    refreshMove(input);
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('blur', onBlur);
  return () => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    canvas.removeEventListener('mousemove', onMouseMove);
    canvas.removeEventListener('mousedown', onMouseDown);
    window.removeEventListener('mouseup', onMouseUp);
    window.removeEventListener('blur', onBlur);
  };
}
