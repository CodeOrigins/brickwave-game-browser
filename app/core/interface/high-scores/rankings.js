'use strict';

document.querySelector('main').insertAdjacentHTML('beforebegin', `
  <dialog id="scores-dialog" class="player-dialog" aria-labelledby="scores-title">
    <form method="dialog" class="dialog-heading">
      <h2 id="scores-title" data-text="highScores"></h2>
      <button autofocus data-text="close"></button>
    </form>
    <label for="ranking-mode" data-text="difficulty"></label>
    <select id="ranking-mode">
      <option value="relaxed" data-text="relaxed"></option>
      <option value="arcade" data-text="arcade"></option>
    </select>
    <p data-text="scoreNote"></p>
    <div id="ranking-status" role="status"></div>
    <ol id="ranking-list" data-label="rankedScores"></ol>
  </dialog>
`);

const scoresDialog = document.querySelector('#scores-dialog');
const playerName = document.querySelector('#player-name');
const scoreResult = document.querySelector('#score-result');
const scoreMode = document.querySelector('#ranking-mode');
const localScores = () => window.localStorage;
const currentUser = document.querySelector('#current-user');
const nameStorageStatus = document.querySelector('#name-storage-status');
const savedUser = readUserName(localScores);
let userName = savedUser.name;
let nameNotice = savedUser.error;
playerName.value = userName;
playerName.addEventListener('input', () => {
  userName = cleanUserName(playerName.value);
  nameNotice = saveUserName(localScores, userName);
  renderUser();
});
let campaignResult = null;

function renderUser() {
  currentUser.textContent = userName || text('anonymous');
  nameStorageStatus.textContent = nameNotice ? text(nameNotice) : '';
}

function renderRankings() {
  const { rankings, error } = readRankings(localScores);
  const status = document.querySelector('#ranking-status');
  const list = document.querySelector('#ranking-list');
  const table = rankings?.[scoreMode.value] ?? [];
  status.textContent = error ? text(error) : (table.length ? '' : text('scoreEmpty'));
  list.replaceChildren(...table.map(entry => {
    const row = document.createElement('li');
    const name = document.createElement('bdi');
    const score = document.createElement('strong');
    name.textContent = entry.name || text('anonymous');
    score.textContent = number(entry.score);
    row.append(name, score);
    return row;
  }));
}

openPlayerDialog(scoresButton, scoresDialog, () => {
  scoreMode.value = game.mode;
  renderRankings();
});
scoreMode.addEventListener('change', renderRankings);

function updateScoreResult() {
  if (game === campaign && campaign.finished && campaignResult === null) {
    campaignResult = saveScore(localScores, game.mode, userName, game.score);
  }
  const result = game === campaign && campaign.finished && campaignResult ?
    text(campaignResult.key, { rank: number(campaignResult.rank ?? 0) }) : '';
  if (scoreResult.textContent !== result) scoreResult.textContent = result;
}
