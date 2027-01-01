'use strict';

const arena = document.querySelector('#arena');
const actionButton = document.querySelector('#action');
const pauseButton = document.querySelector('#pause');
const soundButton = document.querySelector('#sound');
const mouseHint = document.querySelector('#mouse-hint');
const keyHint = document.querySelector('#key-hint');
const tip = document.querySelector('#tip');
let audioNotice;

const keys = new Set();
let target = null;
let pointerOffset = 0;
let anchorRoom = 0;
let switching = false;
let usingMouse = false;
let capture = arena.requestPointerLock && document.exitPointerLock ? 'free' : 'unavailable';

function resetInput() {
  cancelTouchGestures();
  keys.clear();
  target = null;
  pointerOffset = 0;
  anchorRoom = 0;
  switching = false;
  usingMouse = false;
}

function updateControls() {
  mouseHint.hidden = capture !== 'free' || (game.phase !== 'ready' && game.phase !== 'paused');
  keyHint.hidden = !mouseHint.hidden;
  tip.textContent = text(touchMode ? 'touchTip' : capture === 'locked' ? 'lockTip' :
    capture === 'unavailable' ? 'lockDenied' : game.phase === 'playing' ? 'lockPlaying' : 'aimTip');
  arena.dispatchEvent(new Event('controlschange'));
  if (touchMode) updateTouchActions();
  offerTouchControls();
}

function renderKeyHints() {
  for (const [target, key] of [[mouseHint, 'mouseHint'], [keyHint, 'keyHint']]) {
    const [before, after] = text(key, { space: '\0' }).split('\0');
    const kbd = document.createElement('kbd');
    kbd.textContent = 'Space';
    target.replaceChildren(before, kbd, after);
  }
}

function captureFailed() {
  if (capture !== 'requesting') return;
  capture = 'unavailable';
  updateControls();
}

function captureMouse() {
  usingMouse = true;
  if (capture !== 'free') return;
  capture = 'requesting';
  try {
    // Older implementations report the result only through document events.
    arena.requestPointerLock()?.catch(captureFailed);
  } catch (error) {
    if (!(error instanceof DOMException)) throw error;
    captureFailed();
  }
}

function releaseMouse() {
  if (capture !== 'unavailable') capture = 'free';
  if (document.pointerLockElement === arena) document.exitPointerLock();
}

function lockChanged() {
  if (document.pointerLockElement === arena) {
    if (capture === 'requesting') {
      capture = 'locked';
      target = null;
      updateControls();
    } else if (capture !== 'locked') {
      // A request can succeed after pause, blur or even a keyboard resume.
      document.exitPointerLock();
    }
  } else if (capture === 'locked') {
    pause();
  }
}

document.addEventListener('pointerlockchange', lockChanged);
document.addEventListener('pointerlockerror', captureFailed);

function advanceWithInput(dt) {
  const direction = Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'));
  game.advance(dt, direction, target);
}

function act(event) {
  if (game.finished) return restart();
  if (game.phase !== 'playing') {
    if (game.phase === 'ready' && game.reason !== 'start') clearPresentation();
    if (!soundButton.disabled) sound.unlock();
  }
  game.action();
  if (game.phase === 'playing' && event?.detail > 0 && (!event.pointerType || event.pointerType === 'mouse')) {
    document.querySelector('#board').focus({ preventScroll: true });
    if (!event.defaultPrevented) captureMouse();
  }
  updatePanel();
}

function useAbility(name) {
  game.useAbility(name);
  updatePanel();
}

function pause() {
  resetInput();
  releaseMouse();
  if (game.phase === 'playing') game.pause();
  else if (game.phase !== 'paused') clearPresentation();
  updatePanel();
  if (!restartButton.hidden && !anyGameDialog() && document.hasFocus()) {
    (touchMode ? touchPauseButton : actionButton).focus({ preventScroll: true });
  }
}

function togglePause(event) {
  if (game.phase === 'paused') act(event);
  else pause();
}

function updateSoundTitle() {
  const label = text(soundButton.disabled ? 'audioUnavailable' : sound.enabled ? 'mute' : 'unmute');
  soundButton.title = touchMode || soundButton.disabled ? label : text('shortcut', { action: label, key: 'M' });
  document.querySelector('#audio-error').textContent = audioNotice ? text(audioNotice) : '';
}

function disableSound(key) {
  audioNotice = key;
  soundButton.disabled = true;
  soundButton.ariaPressed = 'false';
  updateSoundTitle();
}

function toggleSound() {
  sound.toggle();
  if (soundButton.disabled) return;
  soundButton.ariaPressed = String(sound.enabled);
  updateSoundTitle();
}

arena.addEventListener('click', event => { if (!touchMode) act(event); });
arena.addEventListener('contextmenu', event => {
  if (!touchMode && 'switchback' in game.abilities && game.phase === 'playing') event.preventDefault();
});
arena.addEventListener('pointerdown', event => {
  if (touchMode) return;
  const name = { 1: 'sideStep', 2: 'switchback' }[event.button];
  if (!name || !(name in game.abilities) || game.phase !== 'playing') return;
  event.preventDefault();
  useAbility(name);
});
arena.addEventListener('auxclick', event => {
  if (!touchMode && event.button === 1 && 'sideStep' in game.abilities && game.phase === 'playing') event.preventDefault();
});
for (const button of abilityButtons) {
  button.addEventListener('click', event => {
    event.stopPropagation();
    button.blur();
    useAbility(button.dataset.ability);
  });
}
pauseButton.addEventListener('click', event => {
  pauseButton.blur();
  togglePause(event);
});
soundButton.addEventListener('click', () => {
  soundButton.blur();
  toggleSound();
});

function steerRelative(delta) {
  const edge = game.width / 2;
  // Accumulate fast input, but reverse from the visible paddle, not a queued destination.
  const goal = target ?? game.x;
  const reversing = (goal - game.x) * delta < 0;
  target = clamp((reversing ? game.x : goal) + delta, edge, SIZE - edge);
}

arena.addEventListener('mousemove', event => {
  if (touchMode || document.pointerLockElement !== arena || keys.size || !event.movementX) return;
  if (capture === 'requesting') lockChanged();
  if (capture !== 'locked') return;
  steerRelative(event.movementX * SIZE / arena.getBoundingClientRect().width);
});
window.addEventListener('pointermove', event => {
  if (touchMode || anyGameDialog() || document.pointerLockElement || keys.size || (game.phase !== 'playing' && game.phase !== 'ready')) return;
  if (game.phase === 'ready' && !arena.contains(event.target)) return;
  usingMouse = event.pointerType === 'mouse';
  const bounds = arena.getBoundingClientRect();
  const x = (event.clientX - bounds.left) * SIZE / bounds.width;
  // Anchor the mouse to the last keyboard position instead of chasing a stale cursor.
  if (switching) {
    pointerOffset = game.x - x;
    anchorRoom = 0;
    switching = false;
  }
  // Keep a distance, not a coordinate that a resize can put outside the window.
  // At the very edge, wait for inward motion before fading on the way back.
  const left = pointerOffset > 0;
  const lastX = innerWidth - 1;
  const remaining = Math.max(0, left ? event.clientX : lastX - event.clientX);
  anchorRoom ||= remaining;
  const margin = Math.min(anchorRoom, left ? bounds.left : lastX - bounds.right);
  const offset = margin > 0 ? pointerOffset * Math.min(1, remaining / margin) : pointerOffset;
  target = clamp(x + offset, 0, SIZE);
  if (target === 0 || target === SIZE) pointerOffset = target - clamp(x, 0, SIZE);
});
window.addEventListener('pointerout', event => {
  if (!anyGameDialog() && usingMouse && event.pointerType === 'mouse' && !event.relatedTarget && !document.pointerLockElement) pause();
});
function canUseShortcut(event) {
  return !touchMode && !anyGameDialog() && !event.defaultPrevented && !event.altKey && !event.ctrlKey && !event.metaKey;
}

window.addEventListener('keydown', event => {
  if (!canUseShortcut(event)) return;
  if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
    event.preventDefault();
    if (event.repeat) return;
    keys.add(event.code);
    target = null;
    switching = true;
    usingMouse = false;
    return;
  }
  if (event.repeat) return;
  if (event.code === 'Space') {
    if (event.target instanceof HTMLButtonElement || event.target instanceof HTMLSelectElement) return;
    event.preventDefault();
    act();
  } else if (event.code === 'KeyP') {
    togglePause();
  } else if (event.code === 'Escape') {
    pause();
  } else if (event.code === 'KeyX' || event.code === 'KeyC') {
    useAbility(event.code === 'KeyX' ? 'switchback' : 'sideStep');
  } else if (event.code === 'KeyM' && !soundButton.disabled) {
    toggleSound();
  }
});
window.addEventListener('keyup', event => keys.delete(event.code));
window.addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
});
