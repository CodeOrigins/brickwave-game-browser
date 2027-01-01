'use strict';

const promptBox = document.querySelector('#prompt');
const abilityButtons = document.querySelectorAll('#abilities [data-ability]');

function boardName(board) {
  const key = `board.${board.id}`;
  return Object.hasOwn(messagesByLanguage.en, key) ? text(key) : display.boardLabel?.(board) ?? board.name;
}

function updateStatus() {
  document.querySelector('#score').textContent = number(game.score, 6, false);
  document.querySelector('#level').textContent = number(game.level + 1, 2, false);
  document.querySelector('.total').textContent = text('boardTotal', { total: number(game.boards.length, 2, false) });
  document.querySelector('#name').textContent = boardName(game.boards[game.level]);
  const hearts = document.querySelector('#lives');
  hearts.setAttribute('aria-label', text('lives', undefined, game.lives));
  while (hearts.children.length < game.lives) hearts.append(document.createElement('i'));
  while (hearts.children.length > Math.max(3, game.lives)) hearts.lastElementChild.remove();
  [...hearts.children].forEach((heart, i) => heart.classList.toggle('spent', i >= game.lives));
}

function updatePowers() {
  for (const button of touchMode ? touchAbilityButtons : abilityButtons) {
    const name = button.dataset.ability;
    const count = game.abilities[name];
    button.hidden = !touchMode && count === undefined;
    if (button.hidden) continue;
    const needed = ABILITY_RETURNS[name];
    const ready = count === needed;
    const blocked = ready && (name === 'sideStep' ? game.shiftBlocked() : touchMode && !game.balls.some(game.switchbackBall));
    button.disabled = game.phase !== 'playing' || !ready || blocked;
    const state = count === undefined ? 'unavailable' : blocked ? 'wait' : !ready ? 'charge' :
      name === 'sideStep' ? game.sideOpen ? 'close' : 'open' : 'ready';
    const status = text(state, state === 'charge' ? { current: number(count), total: number(needed) } : undefined);
    button.dataset.command = state;
    const label = button.querySelector('b');
    if (label.textContent !== status) label.textContent = status;
  }
  updateRallyStatus(game, display.art);
  if (touchMode) updateTouchActions();
}

function updatePanel() {
  const { phase, reason, score, level, lives, missCause } = game;
  const paused = phase === 'paused';
  arena.dataset.phase = phase;
  promptBox.hidden = phase === 'playing';
  promptBox.classList.toggle('between', phase === 'ready' && reason !== 'start');
  const waiting = phase === 'ready' && (reason !== 'start' || level > 0);
  restartButton.hidden = !paused && !(waiting && capture !== 'locked');
  pauseButton.disabled = !paused && phase !== 'playing';
  pauseButton.toggleAttribute('data-resume', paused);
  pauseButton.ariaLabel = text(paused ? 'resume' : 'pause');
  pauseButton.title = text('shortcut', { action: pauseButton.ariaLabel, key: 'P' });
  if (!promptBox.hidden) {
    const points = { score: number(score), boards: number(game.boards.length) };
    const victory = game.startLevel || game.escaped ? 'winFinal' : game.boards.length === 3 ? 'winThree' : 'winAll';
    const breach = missCause === 'descent';
    const destination = () => text('next', { board: boardName(game.boards[level]) });
    const prompts = {
      start: () => ['', '', 'launch'],
      miss: () => [breach ? 'limit' : 'ballLost', text('livesLeft', undefined, lives), 'launch'],
      clear: () => ['cleared', destination(), 'launch'],
      escape: () => ['escaped', destination(), 'launch'],
      paused: () => ['paused', '', 'resume'],
      lost: () => ['lost', text(breach ? 'descentScore' : 'finalScore', points), 'playAgain'],
      won: () => ['won', text(victory, points), 'playAgain']
    };
    const [message, detail, label] = (phase === 'ready' && display.readyPrompt?.()) || (() => {
      const [key, body, action] = prompts[phase === 'ready' ? reason : phase]();
      return [key ? text(key) : '', body, text(action)];
    })();
    document.querySelector('#message').textContent = message;
    document.querySelector('#detail').textContent = detail;
    actionButton.querySelector('span').textContent = label;
    actionButton.dataset.command = `${phase}:${reason}`;
  }
  updateStatus();
  updatePlayerMenus();
  updateScoreResult();
  updatePowers();
  updateControls();
}

const rallyStatus = document.querySelector('#rally-status');
let rallyLive = false;
const rallyGroups = Object.fromEntries(['falling', 'active'].map(group => [group, {
  active: group === 'active',
  list: document.querySelector(`#${group}-list`),
  count: document.querySelector(`#${group}-count`),
  empty: document.querySelector(`#${group}-empty`),
  rows: new Map(),
  signature: '',
  art: null
}]));

function renderRallyGroup(group, entries, count, art) {
  if (!group.active) {
    const signature = JSON.stringify([language, entries]);
    if (group.signature === signature && group.art === art) return;
    group.signature = signature;
    group.count.textContent = number(count);
  }
  if (group.empty.hidden !== (count > 0)) {
    group.empty.hidden = count > 0;
    group.list.hidden = !count;
  }
  const visible = new Set();
  for (const [key, type, titleKey, detail, segments] of entries) {
    visible.add(key);
    let row = group.rows.get(key);
    const fresh = !row;
    if (fresh) {
      row = document.createElement('li');
      row.dataset.effect = key;
      row.classList.toggle('hazard', HAZARDS.has(type));
      const icon = document.createElement('canvas');
      icon.width = 40;
      icon.height = 28;
      icon.setAttribute('aria-hidden', 'true');
      const title = document.createElement('strong');
      const readout = document.createElement(group.active ? 'span' : 'small');
      if (group.active) {
        readout.className = segments ? 'effect-bar charges' : 'effect-bar';
        if (type && !HAZARDS.has(type)) readout.style.setProperty('--effect-fill', POWER_COLORS[type]);
        readout.setAttribute('role', 'img');
        for (let i = 0; i < (segments ?? 1); i++) readout.append(document.createElement('i'));
      }
      row.append(icon, title, readout);
      group.list.append(row);
      group.rows.set(key, row);
    }
    const languageChanged = row.language !== language;
    if (languageChanged) {
      row.children[1].textContent = text(titleKey);
      row.language = language;
    }
    if (fresh || row.art !== art) {
      const ctx = row.firstChild.getContext('2d');
      ctx.clearRect(0, 0, 40, 28);
      if (type) art.drawPickup(ctx, type, 20, 14);
      else art.drawBall(ctx, { x: 20, y: 14 }, [], '#ffe19d');
      row.art = art;
    }
    if (group.active) {
      const bar = row.lastChild;
      if (languageChanged || row.remaining !== detail) {
        row.remaining = detail;
        if (segments) {
          [...bar.children].forEach((segment, i) => segment.classList.toggle('filled', i < detail));
        } else {
          bar.style.setProperty('--remaining', detail ?? 1);
        }
        const state = text(segments ? (detail === segments ? 'chargesFull' : 'chargesUsed') :
          (detail === null ? 'whileSplit' : detail === 1 ? 'timeFull' : detail < .25 ? 'timeLow' : 'timeLeft'));
        if (bar.ariaLabel !== state) bar.ariaLabel = state;
      }
    } else {
      const quantity = text('multiplier', { count: number(detail) });
      row.lastChild.textContent = quantity;
      if (HAZARDS.has(type)) row.setAttribute('aria-label', text('hazard', { name: text(titleKey), detail: quantity }));
    }
  }
  for (const [key, row] of group.rows) {
    const hidden = !visible.has(key);
    if (row.hidden !== hidden) row.hidden = hidden;
  }
  group.art = art;
}

function updateRallyStatus(game, art) {
  const live = game.phase === 'playing' || game.phase === 'paused';
  const visible = live || touchMode;
  if (rallyStatus.hidden === visible) rallyStatus.hidden = !visible;
  if (!live) {
    if (rallyLive) for (const group of Object.values(rallyGroups)) {
      renderRallyGroup(group, [], 0, art);
      group.list.scrollTop = 0;
    }
  }
  rallyLive = live;
  if (!live) return;
  const drops = new Map();
  for (const { type } of game.drops) drops.set(type, (drops.get(type) ?? 0) + 1);
  const falling = [...drops].map(([type, count]) => [type, type, type, count]);
  const active = [];
  const add = (key, type, detail, label = type, segments) => active.push([key, type, label, detail, segments]);
  for (const [type, time] of Object.entries(game.timers)) {
    if (time > 0) add(type, type, time / POWER_TIME[type]);
  }
  if (game.explosiveCharges) add('explosive', 'explosive', game.explosiveCharges, 'explosive', EXPLOSIVE_CHARGES);
  if (game.balls.length > 1) add('multiball', 'multiball', null);
  let burnTime = 0, burnRatio = 0;
  for (const { burn, hp } of game.bricks) {
    if (!burn) continue;
    const onlyFirstHit = !burn.final && hp === 1;
    const left = burn.left + (burn.final || onlyFirstHit ? 0 : BURN_FINAL_DELAY);
    if (left <= burnTime) continue;
    burnTime = left;
    burnRatio = left / (onlyFirstHit ? BURN_FIRST_HIT : BURN_DURATION);
  }
  if (burnTime) add('burning', 'fireball', burnRatio, 'burning');
  const held = Math.max(...game.balls.map(ball => ball.held?.left || 0));
  if (held) add('held', 'magnet', held / MAGNET_HOLD_TIME, 'held');
  const haste = Math.max(...game.balls.map(ball => ball.boost || 0));
  if (haste) add('ghost', null, haste / GHOST_BOOST_TIME, 'ghost');
  const blast = Math.max(...game.balls.map(ball => ball.impactBoost || 0));
  if (blast) add('blast', 'explosive', blast / EXPLOSIVE_TIME, 'impact');
  renderRallyGroup(rallyGroups.falling, falling, game.drops.length, art);
  renderRallyGroup(rallyGroups.active, active, active.length, art);
}
