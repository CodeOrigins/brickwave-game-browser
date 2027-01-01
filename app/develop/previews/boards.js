'use strict';

// Preview drops must not consume the campaign's random stream.
const preview = new Game(present, () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32);

window.addEventListener('keydown', event => {
  if (location.protocol !== 'file:' || !canUseShortcut(event) || event.repeat) return;
  if ((game !== campaign && game !== preview) || !game.canChooseMode || !/^[1-9]$/.test(event.key)) return;
  const level = Number(event.key) - 1;
  if (level >= preview.boards.length) return;
  preview.restart(level);
  showGame(preview);
});

arena.addEventListener('controlschange', () => {
  if (game === preview && game.finished) scoreResult.textContent = 'Board previews do not enter the high scores.';
});
