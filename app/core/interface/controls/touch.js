'use strict';

const touchControls = document.querySelector('#touch-controls');
const steeringStrip = document.querySelector('#touch-steer');
const touchActionButton = document.querySelector('#touch-action');
const touchPauseButton = document.querySelector('#touch-pause');
const touchRestartButton = document.querySelector('#touch-restart');
const touchAbilityButtons = touchControls.querySelectorAll('[data-ability]');

touchControls.closest('main').insertAdjacentHTML('beforebegin', `
  <dialog id="touch-offer" aria-labelledby="touch-title">
    <form method="dialog">
      <h2 id="touch-title" data-text="touchTitle"></h2>
      <p data-text="touchConfirm"></p>
      <button type="button" id="accept-touch" data-text="touchAccept"></button>
      <button type="button" id="decline-touch" data-text="touchDecline"></button>
    </form>
  </dialog>
`);
const touchOffer = document.querySelector('#touch-offer');
const coarseTouch = matchMedia('(any-pointer: coarse)');
const precisePointer = matchMedia('(any-pointer: fine), (any-hover: hover)');
const portrait = matchMedia('(orientation: portrait)');
const handheld = navigator.userAgentData?.mobile || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // iPadOS desktop UA
let touchConsent = null;
let externalInputSeen = false;
let touchMode = false;
let touchPointer = null;
let selectTouchPointer = automaticTouchPointer;
let steering = null;
let suppressMouseClick = false;
const touchTaps = new Map();

function eligibleForTouch() {
  const upright = screen.orientation?.type ? screen.orientation.type.startsWith('portrait') :
    typeof window.orientation === 'number' ? window.orientation % 180 === 0 : portrait.matches;
  return !!(handheld && window.PointerEvent && navigator.maxTouchPoints && coarseTouch.matches &&
    upright && !precisePointer.matches && !externalInputSeen);
}

function offerTouchControls() {
  if (!touchMode && touchConsent === null && eligibleForTouch() && !anyGameDialog() && game.canChooseMode && !document.hidden) {
    touchOffer.showModal();
  }
}

function automaticTouchPointer() {
  return touchConsent === true && eligibleForTouch() ? 'touch' : null;
}

function syncTouchMode() {
  const pointer = selectTouchPointer();
  if ((pointer || !eligibleForTouch()) && touchOffer.open) touchOffer.close();
  if (pointer !== touchPointer) {
    const next = pointer !== null;
    touchPointer = pointer;
    touchMode = next;
    touchControls.hidden = !next;
    if (next) document.body.dataset.input = 'touch';
    else delete document.body.dataset.input;
    updateSoundTitle();
    if (!next && game.phase === 'playing') pause();
    else {
      resetInput();
      releaseMouse();
      updatePanel();
    }
    if (!next && game.phase === 'paused' && !anyGameDialog() && document.hasFocus()) {
      actionButton.focus({ preventScroll: true });
    }
    if (helpDialog.open) prepareGuide(display.art, display.motion, false);
  }
  offerTouchControls();
}

function answerTouchOffer(accepted) {
  touchConsent = accepted;
  touchOffer.close();
  syncTouchMode();
}

window.addEventListener('focus', syncTouchMode);
document.querySelector('#accept-touch').addEventListener('click', () => answerTouchOffer(true));
document.querySelector('#decline-touch').addEventListener('click', () => answerTouchOffer(false));
touchOffer.addEventListener('cancel', event => {
  event.preventDefault();
  answerTouchOffer(false);
});
for (const query of [coarseTouch, precisePointer, portrait]) query.addEventListener('change', syncTouchMode);
screen.orientation?.addEventListener('change', syncTouchMode);
window.addEventListener('orientationchange', syncTouchMode);
window.addEventListener('pagehide', () => {
  if (!touchMode) return;
  if (game.phase === 'playing') pause();
  else resetInput();
});
document.addEventListener('close', offerTouchControls, true);
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncTouchMode(); });

function observeExternalInput(event) {
  if (event.type === 'pointerdown' && event.pointerType === 'mouse') suppressMouseClick = false;
  if (!handheld || externalInputSeen || !event.isTrusted) return;
  const keyboard = event.type === 'keydown';
  if (keyboard ? !event.code || event.code === 'Unidentified' || event.isComposing ||
    event.target.closest?.('input, textarea, select, [contenteditable]') :
    event.pointerType !== 'mouse' || event.sourceCapabilities?.firesTouchEvents) return;
  externalInputSeen = true;
  if (touchPointer === 'touch' || touchOffer.open) {
    // The key that causes the handoff must not also resume or launch the game.
    if (keyboard) {
      event.preventDefault();
      event.stopPropagation();
    }
    else if (event.type === 'pointerdown') {
      suppressMouseClick = true;
      event.preventDefault();
      event.stopPropagation();
    }
    syncTouchMode();
  }
}

for (const type of ['pointermove', 'pointerdown', 'keydown']) {
  window.addEventListener(type, observeExternalInput, { capture: true });
}
for (const type of ['click', 'auxclick']) {
  window.addEventListener(type, event => {
    if (!suppressMouseClick || (!event.pointerType && !event.detail) ||
      (event.pointerType && event.pointerType !== 'mouse') || event.sourceCapabilities?.firesTouchEvents) return;
    suppressMouseClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, { capture: true });
}

function cancelTouchGestures() {
  if (steering) {
    const { id } = steering;
    steering = null;
    if (steeringStrip.hasPointerCapture(id)) steeringStrip.releasePointerCapture(id);
  }
  for (const [id, { button }] of touchTaps) {
    if (button.hasPointerCapture(id)) button.releasePointerCapture(id);
  }
  touchTaps.clear();
}

function availableTouch(event, element) {
  return touchMode && (event.pointerType === 'touch' || event.pointerType === touchPointer) &&
    !anyGameDialog() && element.getClientRects().length > 0;
}

steeringStrip.addEventListener('pointerdown', event => {
  if (event.button !== 0 || steering || !availableTouch(event, steeringStrip) || !['ready', 'playing'].includes(game.phase)) return;
  event.preventDefault();
  target = null;
  steeringStrip.setPointerCapture(event.pointerId);
  steering = { id: event.pointerId, x: event.clientX, scale: SIZE / steeringStrip.clientWidth };
});
function endSteering(event) {
  if (steering?.id !== event.pointerId) return;
  steering = null;
  target = null;
}
steeringStrip.addEventListener('lostpointercapture', endSteering);
touchControls.addEventListener('contextmenu', event => event.preventDefault());

const touchCommands = new Map([
  [touchActionButton, () => act()],
  [touchPauseButton, () => togglePause()],
  [touchRestartButton, () => restartButton.click()],
  ...[...touchAbilityButtons].map(button => [button, () => useAbility(button.dataset.ability)])
]);
function inTap(event, { startX, startY, button, command }) {
  return !button.disabled && command === button.dataset.command &&
    Math.hypot(event.clientX - startX, event.clientY - startY) <= 12 &&
    button.contains(document.elementFromPoint(event.clientX, event.clientY));
}

window.addEventListener('pointermove', event => {
  if (steering?.id === event.pointerId) {
    const delta = (event.clientX - steering.x) * steering.scale;
    steering.x = event.clientX;
    if (delta) steerRelative(delta);
  }
  const tap = touchTaps.get(event.pointerId);
  if (tap && !inTap(event, tap)) touchTaps.delete(event.pointerId);
}, { capture: true });
window.addEventListener('pointerup', event => {
  endSteering(event);
  const tap = touchTaps.get(event.pointerId);
  touchTaps.delete(event.pointerId);
  if (tap && availableTouch(event, tap.button) && inTap(event, tap)) touchCommands.get(tap.button)();
}, { capture: true });
window.addEventListener('pointercancel', event => {
  endSteering(event);
  touchTaps.delete(event.pointerId);
}, { capture: true });

for (const [button, run] of touchCommands) {
  button.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !availableTouch(event, button) || button.disabled) return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    touchTaps.set(event.pointerId, {
      button, command: button.dataset.command, startX: event.clientX, startY: event.clientY
    });
  });
  button.addEventListener('lostpointercapture', event => touchTaps.delete(event.pointerId));
  button.addEventListener('click', event => {
    if (touchMode && !button.disabled && !anyGameDialog() && !event.detail && !event.pointerType) run();
  });
}

function updateTouchActions() {
  const paused = game.phase === 'paused';
  const playing = game.phase === 'playing';
  const held = game.balls.some(ball => ball.held);
  const powerAction = held ? 'release' : game.timers.laser ? 'fire' : 'paddleAction';
  touchActionButton.dataset.command = paused || playing ? powerAction : actionButton.dataset.command;
  const action = paused || playing ? text(powerAction) : actionButton.querySelector('span').textContent;
  if (touchActionButton.textContent !== action) touchActionButton.textContent = action;
  touchActionButton.disabled = paused || (playing && !held && !game.canFireLaser());
  touchPauseButton.dataset.command = paused ? 'resume' : 'pause';
  const pauseLabel = text(touchPauseButton.dataset.command);
  if (touchPauseButton.textContent !== pauseLabel) touchPauseButton.textContent = pauseLabel;
  touchPauseButton.disabled = !paused && !playing;
  touchRestartButton.disabled = restartButton.hidden;
  steeringStrip.classList.toggle('idle', !playing && game.phase !== 'ready');
}
