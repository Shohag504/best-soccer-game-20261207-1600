// Keyboard and mouse input. One clear job: turn raw DOM events into a small,
// edge-triggered state object the game loop reads once per frame.
export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set(); // keys pressed since the last frame was consumed
  const mouse = { x: 0, y: 0, clicked: false, inside: false };

  function codeOf(event) {
    return event.code;
  }

  window.addEventListener('keydown', (event) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
    if (!event.repeat) pressed.add(codeOf(event));
    keys.add(codeOf(event));
  });
  window.addEventListener('keyup', (event) => keys.delete(codeOf(event)));
  window.addEventListener('blur', () => {
    keys.clear();
    pressed.clear();
  });

  canvas.addEventListener('mousemove', (event) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = (event.clientX - rect.left) * (canvas.width / rect.width);
    mouse.y = (event.clientY - rect.top) * (canvas.height / rect.height);
    mouse.inside = true;
  });
  canvas.addEventListener('mouseleave', () => {
    mouse.inside = false;
  });
  canvas.addEventListener('mousedown', (event) => {
    if (event.button === 0) mouse.clicked = true;
  });

  return {
    // Held movement direction, normalised. WASD or arrow keys.
    moveVector() {
      let x = 0;
      let y = 0;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp')) y -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) y += 1;
      if (x !== 0 && y !== 0) {
        const inv = 1 / Math.hypot(x, y);
        x *= inv;
        y *= inv;
      }
      return { x, y };
    },
    sprinting() {
      return keys.has('ShiftLeft') || keys.has('ShiftRight');
    },
    // Edge-triggered: true once per physical press.
    wasPressed(code) {
      return pressed.has(code);
    },
    // Level-triggered: true while the key is held down.
    isHeld(code) {
      return keys.has(code);
    },
    mouse,
    // Called at the end of each frame so presses do not leak into the next one.
    endFrame() {
      pressed.clear();
      mouse.clicked = false;
    },
  };
}
