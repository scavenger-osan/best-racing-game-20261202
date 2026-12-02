// Unified keyboard and mouse input tracker for driving controls and UI click targets.

export function createInputHandler(canvas) {
  const keys = new Set();
  const queued = [];
  const pointer = { x: 0, y: 0, down: false, clicked: false };

  function normalizeMouse(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    pointer.x = ((clientX - rect.left) / rect.width) * 1280;
    pointer.y = ((clientY - rect.top) / rect.height) * 720;
  }

  window.addEventListener('keydown', (e) => {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }
    if (!keys.has(code)) queued.push(code);
    keys.add(code);
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  });

  window.addEventListener('blur', () => {
    keys.clear();
    pointer.down = false;
  });

  canvas.addEventListener('pointerdown', (e) => {
    normalizeMouse(e.clientX, e.clientY);
    pointer.down = true;
    pointer.clicked = true;
  });

  canvas.addEventListener('pointermove', (e) => {
    normalizeMouse(e.clientX, e.clientY);
  });

  window.addEventListener('pointerup', () => {
    pointer.down = false;
  });

  function readDrive() {
    const up = keys.has('KeyW') || keys.has('ArrowUp');
    const down = keys.has('KeyS') || keys.has('ArrowDown');
    const left = keys.has('KeyA') || keys.has('ArrowLeft');
    const right = keys.has('KeyD') || keys.has('ArrowRight');
    const handbrake = keys.has('Space');
    return {
      throttle: up ? 1 : 0,
      brake: down ? 1 : 0,
      steer: (right ? 1 : 0) - (left ? 1 : 0),
      handbrake,
    };
  }

  function consumeKeyPresses() {
    return queued.splice(0, queued.length);
  }

  function consumeClick() {
    if (!pointer.clicked) return null;
    pointer.clicked = false;
    return { x: pointer.x, y: pointer.y };
  }

  return { readDrive, consumeKeyPresses, consumeClick, pointer };
}
