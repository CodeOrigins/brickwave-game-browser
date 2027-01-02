'use strict';

document.querySelector('main').insertAdjacentHTML('beforebegin', `
  <dialog id="restart-dialog" aria-labelledby="restart-title">
    <form method="dialog">
      <h2 id="restart-title" data-text="restartTitle"></h2>
      <p data-text="restartNote"></p>
      <button autofocus data-text="cancel"></button>
      <button id="confirm-restart" data-text="restart"></button>
    </form>
  </dialog>
  <dialog id="options-dialog" class="player-dialog" aria-labelledby="options-title">
    <form method="dialog" class="dialog-heading">
      <h2 id="options-title" data-text="options"></h2>
      <button autofocus data-text="done"></button>
    </form>
    <div class="options-fields">
      <fieldset>
        <legend><b data-text="style"></b> <span data-text="lookSound"></span></legend>
        <button type="button" data-style="retro" data-text="retro" aria-pressed="true"></button>
        <button type="button" data-style="modern" data-text="modern" aria-pressed="false"></button>
        <button type="button" data-style="pinball" data-text="pinball" aria-pressed="false"></button>
        <button type="button" data-style="industrial" data-text="industrial" aria-pressed="false"></button>
      </fieldset>
      <fieldset>
        <legend data-text="difficulty"></legend>
        <button type="button" data-mode="relaxed" data-text="relaxed" aria-pressed="true"></button>
        <button type="button" data-mode="arcade" data-text="arcade" aria-pressed="false"></button>
      </fieldset>
      <p id="options-storage-status" role="status"></p>
      <label for="player-name"><b data-text="userName"></b> <span data-text="optional"></span></label>
      <input id="player-name" type="text" maxlength="24" autocomplete="off" spellcheck="false"
        data-placeholder="anonymous" aria-describedby="name-note">
      <small id="name-note" data-text="nameNote"></small>
      <p id="name-storage-status" role="status"></p>
      <label for="player-language" data-text="language"></label>
      <select id="player-language" size="5" aria-describedby="language-storage-status"></select>
      <button id="apply-language" type="button" data-text="apply"></button>
      <p id="language-storage-status" role="status"></p>
    </div>
  </dialog>
`);

const restartButton = document.querySelector('#restart');
const restartDialog = document.querySelector('#restart-dialog');
const optionsButton = document.querySelector('#options-open');
const helpButton = document.querySelector('#help-open');
const scoresButton = document.querySelector('#scores-open');
const optionsDialog = document.querySelector('#options-dialog');
const choices = [...optionsDialog.querySelectorAll('[data-mode], [data-style]')];
const optionsStorageStatus = document.querySelector('#options-storage-status');
const languageSelect = document.querySelector('#player-language');
const languageStorageStatus = document.querySelector('#language-storage-status');
const OPTIONS_KEY = 'brickwave.options.v1';
const RENAMED_STYLES = { realistic: 'pinball', 'tech-noir': 'industrial' };
let optionsNotice, languageNotice;

function readOptions() {
  try {
    const raw = window.localStorage.getItem(OPTIONS_KEY);
    if (raw === null) return;
    const saved = JSON.parse(raw);
    let migrated = false;
    if (typeof saved?.style === 'string' && Object.hasOwn(RENAMED_STYLES, saved.style)) {
      saved.style = RENAMED_STYLES[saved.style];
      migrated = true;
    }
    if (['style', 'mode'].every(key => typeof saved?.[key] === 'string' &&
      choices.some(button => button.dataset[key] === saved[key]))) {
      if (migrated) {
        try {
          window.localStorage.setItem(OPTIONS_KEY, JSON.stringify(saved));
          optionsNotice = undefined;
        } catch (error) {
          if (!(error instanceof DOMException)) throw error;
          optionsNotice = 'optionsWrite';
        }
      }
      return saved;
    }
  } catch (error) {
    if (error instanceof DOMException) {
      optionsNotice = 'optionsRead';
      return;
    }
    if (!(error instanceof SyntaxError)) throw error;
  }
  optionsNotice = 'optionsInvalid';
}

function saveOptions() {
  try {
    window.localStorage.setItem(OPTIONS_KEY, JSON.stringify({ style: document.body.dataset.look, mode: game.mode }));
    optionsNotice = undefined;
  } catch (error) {
    if (!(error instanceof DOMException)) throw error;
    optionsNotice = 'optionsWrite';
  }
}

function readLanguage() {
  try {
    const tag = window.localStorage.getItem(LANGUAGE_KEY);
    if (tag === null || supportsLanguage(tag)) return tag;
    languageNotice = 'languageInvalid';
  } catch (error) {
    if (!(error instanceof DOMException)) throw error;
    languageNotice = 'languageRead';
  }
  return DEFAULT_LANGUAGE;
}

function showLanguageChoices() {
  languageSelect.replaceChildren(...languageChoices().map(({ label, tag }) => new Option(label, tag)));
  languageSelect.value = language;
  revealSelectedLanguage();
}

function revealSelectedLanguage() {
  if (!optionsDialog.open) return;
  const row = languageSelect.selectedOptions[0].getBoundingClientRect();
  const top = languageSelect.getBoundingClientRect().top + languageSelect.clientTop;
  const bottom = top + languageSelect.clientHeight;
  if (row.top < top) languageSelect.scrollTop += row.top - top;
  else if (row.bottom > bottom) languageSelect.scrollTop += row.bottom - bottom;
}

document.querySelector('#apply-language').addEventListener('click', () => {
  const tag = languageSelect.value;
  if (!supportsLanguage(tag) || tag === language) return;
  try {
    window.localStorage.setItem(LANGUAGE_KEY, tag);
    languageNotice = undefined;
  } catch (error) {
    if (!(error instanceof DOMException)) throw error;
    languageNotice = 'languageWrite';
  }
  applyLanguage(tag);
});

function anyGameDialog() {
  return document.querySelector('dialog[open]');
}

function openPlayerDialog(trigger, dialog, prepare) {
  trigger.addEventListener('click', () => {
    if (trigger.disabled || anyGameDialog()) return;
    resetInput();
    releaseMouse();
    prepare?.();
    dialog.showModal();
  });
}

function restart() {
  campaignResult = null;
  campaign.restart();
  showGame(campaign);
}

restartButton.addEventListener('click', event => {
  event.stopPropagation();
  resetInput();
  restartDialog.showModal();
});
document.querySelector('#confirm-restart').addEventListener('click', () => restart());

let optionsOpenedByMouse = false;
optionsButton.addEventListener('click', event => { optionsOpenedByMouse = event.detail > 0; });
openPlayerDialog(optionsButton, optionsDialog, () => { languageSelect.value = language; });
optionsButton.addEventListener('click', revealSelectedLanguage);
function returnToCourt(event) {
  if (!optionsOpenedByMouse) return;
  event.preventDefault();
  optionsDialog.close();
  document.querySelector('#board').focus({ preventScroll: true });
}
optionsDialog.querySelector('form').addEventListener('submit', returnToCourt);
optionsDialog.addEventListener('cancel', returnToCourt);

for (const button of choices) {
  button.addEventListener('click', () => {
    if (!game.canChooseMode) return;
    const { mode, style } = button.dataset;
    if (mode) game.mode = mode;
    else selectStyle(style);
    saveOptions();
    updatePanel();
  });
}

function updatePlayerMenus() {
  const hasMenu = game.phase !== 'playing';
  optionsButton.disabled = !game.canChooseMode && game.phase !== 'paused';
  helpButton.disabled = !hasMenu;
  scoresButton.disabled = !hasMenu;
  playerName.disabled = !game.canChooseMode;
  for (const button of choices) {
    const { mode, style } = button.dataset;
    button.disabled = !game.canChooseMode;
    button.ariaPressed = String(mode ? game.mode === mode : document.body.dataset.look === style);
  }
  document.querySelector('#options-current').textContent = text('selection', {
    mode: text(game.mode), style: text(document.body.dataset.look)
  });
  optionsStorageStatus.textContent = optionsNotice ? text(optionsNotice) : '';
  languageStorageStatus.textContent = languageNotice ? text(languageNotice) : '';
}
