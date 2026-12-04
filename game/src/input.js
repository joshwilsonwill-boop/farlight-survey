// Keyboard and mouse input. WASD or arrows thrust, E holds a scan, F docks or
// undocks, B fires the distress beacon, P pauses, Enter confirms, R restarts.
// A mouse click sets a nav target on a site or a waypoint in empty space.
// Buttons are hit-tested by the main loop through the renderer's layout.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_DOCK = 8;
export const ACTION_BEACON = 16;

export function createInput(canvas) {
  const keys = new Set();
  const state = {
    actions: 0,
    scanHeld: false,
    click: null,
    mouse: { x: 0, y: 0 },
  };

  function keyDown(e) {
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Enter' || e.code === 'Space') state.actions |= ACTION_CONFIRM;
    if (e.code === 'KeyP' || e.code === 'Escape') state.actions |= ACTION_PAUSE;
    if (e.code === 'KeyR') state.actions |= ACTION_RESTART;
    if (e.code === 'KeyF') state.actions |= ACTION_DOCK;
    if (e.code === 'KeyB') state.actions |= ACTION_BEACON;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  }
  function keyUp(e) {
    keys.delete(e.code);
  }
  function mouseMove(e) {
    const rect = canvas.getBoundingClientRect();
    state.mouse.x = (e.clientX - rect.left) * (canvas.width / rect.width);
    state.mouse.y = (e.clientY - rect.top) * (canvas.height / rect.height);
  }
  function mouseDown(e) {
    mouseMove(e);
    state.click = { x: state.mouse.x, y: state.mouse.y };
  }
  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', keyUp);
  canvas.addEventListener('mousemove', mouseMove);
  canvas.addEventListener('mousedown', mouseDown);

  return {
    state,
    direction() {
      let tx = 0;
      let ty = 0;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) tx -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) tx += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp')) ty -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) ty += 1;
      return { tx, ty };
    },
    scanHeld() {
      return keys.has('KeyE');
    },
    takeActions() {
      const taken = state.actions;
      state.actions = 0;
      return taken;
    },
    takeClick() {
      const click = state.click;
      state.click = null;
      return click;
    },
  };
}
