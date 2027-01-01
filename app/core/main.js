'use strict';

const styles = {
  retro: { art: RETRO, motion: RETRO_MOTION, cues: typeof RETRO_CUES === 'undefined' ? null : RETRO_CUES },
  modern: { art: MODERN, motion: MODERN_MOTION, cues: typeof MODERN_CUES === 'undefined' ? null : MODERN_CUES },
  realistic: { art: REALISTIC, motion: REALISTIC_MOTION, cues: typeof REALISTIC_CUES === 'undefined' ? null : REALISTIC_CUES },
  'tech-noir': { art: TECH_NOIR, motion: TECH_NOIR_MOTION, cues: typeof TECH_NOIR_CUES === 'undefined' ? null : TECH_NOIR_CUES }
};
const display = new Display(document.querySelector('#board'));
const sound = typeof Sound === 'undefined' ? null : new Sound();

function present(name, item) {
  display.impact(name, item, game.level);
  if (item?.fromX !== undefined) display.impact(name, { x: item.fromX, y: item.y }, game.level);
  sound?.present(name);
}

const campaign = new Game(present);
let game = campaign;

function showGame(next) {
  resetInput();
  releaseMouse();
  next.mode = game.mode;
  game = next;
  clearPresentation();
  updatePanel();
}

function clearPresentation() {
  sound?.beginFrame();
  sound?.stop();
  display.reset();
  display.draw(game, 0);
}

function selectStyle(style) {
  document.body.dataset.look = style;
  const { art, motion, cues } = styles[style];
  display.art = art;
  display.motion = motion;
  if (sound) sound.cues = cues;
  if (!sound || !cues) disableSound('audioMissing');
  for (const path of document.querySelectorAll('[data-icon]')) {
    path.setAttribute('d', art.controls[path.dataset.icon]);
  }
  clearPresentation();
}

function applyLanguage(tag) {
  setLanguage(tag);
  localizeMarkup();
  showLanguageChoices();
  renderUser();
  renderKeyHints();
  updateSoundTitle();
  updatePanel();
}

let previous;
function frame(now) {
  const dt = previous === undefined ? 0 : Math.min((now - previous) / 1000, .1);
  previous = now;
  const { phase, score } = game;
  sound?.beginFrame();
  advanceWithInput(dt);
  if (phase !== game.phase) {
    resetInput();
    if (game.finished) releaseMouse();
    updatePanel();
  } else if (score !== game.score) {
    updateStatus();
  }
  const elapsed = game.phase === 'paused' ? 0 : dt;
  updatePowers();
  display.draw(game, elapsed, now);
  requestAnimationFrame(frame);
}

const savedOptions = readOptions();
if (savedOptions) game.mode = savedOptions.mode;
selectStyle(savedOptions?.style ?? document.body.dataset.look);
applyLanguage(readLanguage());
syncTouchMode();
requestAnimationFrame(frame);
