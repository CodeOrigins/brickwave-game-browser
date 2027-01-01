'use strict';

const LAB_GROUPS = {
  Bricks: {
    descending: 'Descending Bricks',
    Durability: {
      armored: 'Armored Brick', indestructible: 'Indestructible Brick', ordinary: 'Ordinary Brick',
      reinforced: 'Reinforced Brick'
    },
    Movement: {
      expanding: 'Expanding Brick Travel', horizontal: 'Horizontal Brick Travel', 'moving-barrier': 'Moving Barrier',
      'moving-teleporters': 'Moving Paired Teleporters', vertical: 'Vertical Brick Travel'
    },
    Repair: {
      'backfill-multi': 'Multi-Hit Backfill Brick', regenerating: 'Regenerating Brick',
      backfill: 'Single-Hit Backfill Brick'
    },
    'Special Effects': {
      'explosive-brick': 'Explosive Brick', fuse: 'Fuse Wire', mystery: 'Mystery Brick', teleporter: 'Teleporter Brick'
    }
  },
  'Level Abilities': {
    bullseye: 'Bullseye Paddle', relay: 'Relay Pad', step: 'Side Step Shutter', switchback: 'Switchback Reversal'
  },
  'Power-downs': {
    Ball: { accelerate: 'Ball Acceleration' },
    Effects: { discharge: 'Power Discharge' },
    Paddle: { shrink: 'Paddle Shrink' }
  },
  'Power-ups': {
    Ball: {
      explosive: 'Explosive Ball', fireball: 'Fireball', multiball: 'Multiball',
      pierce: 'Piercing Ball', slow: 'Slow Ball'
    },
    Extras: { portal: 'Escape Portal', life: 'Extra Life', shield: 'Floor Shield', lightning: 'Lightning Strike' },
    Paddle: { magnet: 'Magnetic Paddle', laser: 'Twin Laser', wide: 'Wide Paddle' }
  },
  Scoring: { cash: 'Cash Out Bonus', courier: 'Courier Parcel' },
  Sprites: { carrier: 'Carrier Ghost', drifter: 'Drifter Ghost', spotter: 'Spotter Ghost' }
};

const LAB_TERMS = {
  armored: 'armored', reinforced: 'reinforced', indestructible: 'indestructible', descending: 'descending',
  regenerating: 'regenerating', 'explosive-brick': 'blast', fuse: 'fuse', mystery: 'mystery', teleporter: 'teleporter',
  step: 'sideStep', switchback: 'switchback', carrier: 'carrier', drifter: 'drifter',
  ...Object.fromEntries(Object.keys(POWER_COLORS).map(key => [key, key]))
};
const LAB_GROUP_TERMS = { Bricks: 'bricks', Sprites: 'sprites', 'Power-ups': 'benefits', 'Power-downs': 'hazards',
  'Level Abilities': 'abilities', Ball: 'ball', Paddle: 'paddle' };

const LAB_GUIDE_LABELS = {
  ordinary: () => guideText('ordinary')[0],
  horizontal: () => guideText('horizontal')[0],
  vertical: () => guideText('vertical')[0],
  expanding: () => `${guideText('horizontal')[0]} (+)`,
  'moving-barrier': () => `${text('indestructible')} / ${guideText('horizontal')[0]}`,
  'moving-teleporters': () => `${text('teleporter')} / ${guideText('vertical')[0]}`,
  backfill: () => `${guideText('backfill')[0]} (${number(1)})`,
  'backfill-multi': () => `${guideText('backfill')[0]} (${number(3)})`
};

function createLab() {
  const experiments = labExperiments({ Game, SIZE, RADIUS, PADDLE_Y, BRICK_W, BRICK_H, EFFECT_OBJECTS });
  const trials = new Map(experiments.map(trial => [trial.id, trial]));
  const toggle = document.querySelector('#lab-toggle');
  const panel = document.querySelector('#lab-panel');
  const touchPreview = document.querySelector('#lab-touch');
  const tree = document.querySelector('#lab-tree');
  const search = document.querySelector('#lab-search');
  const searchStatus = document.querySelector('#lab-search-status');
  const title = document.querySelector('#lab-name');
  const how = document.querySelector('#lab-how');
  const task = document.querySelector('#lab-task');
  const state = document.querySelector('#lab-state');
  const board = document.querySelector('#board');
  document.querySelector('.tools').prepend(toggle);
  document.querySelector('header').append(panel);
  let returnGame = null;
  const banks = Object.fromEntries(Object.entries(styles).map(([style, { cues }]) =>
    [style, cues && { ...cues, ...LAB_CUES[style] }]));
  const labels = new Map();
  const localizedRows = new Map();
  let labLanguage;
  let cursor, selected, unfiltered, labelNumber = 0;
  const words = text => text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '').match(/[\p{L}\p{N}]+/gu) ?? [];

  function trialLabel(id, name) {
    if (language === 'en') return name;
    if (Object.hasOwn(LAB_GUIDE_LABELS, id)) return LAB_GUIDE_LABELS[id]();
    return Object.hasOwn(LAB_TERMS, id) ? text(LAB_TERMS[id]) : name;
  }

  function addNode(group, name, id) {
    const node = document.createElement('li');
    const row = document.createElement('span');
    row.className = 'lab-node';
    row.id = `lab-label-${++labelNumber}`;
    row.textContent = name;
    if (id && (Object.hasOwn(LAB_TERMS, id) || Object.hasOwn(LAB_GUIDE_LABELS, id))) {
      localizedRows.set(row, () => trialLabel(id, name));
    } else if (!id && Object.hasOwn(LAB_GROUP_TERMS, name)) {
      localizedRows.set(row, () => language === 'en' ? name : text(LAB_GROUP_TERMS[name]));
    }
    node.setAttribute('role', 'treeitem');
    node.setAttribute('aria-labelledby', row.id);
    node.tabIndex = -1;
    node.append(row);
    group.append(node);
    if (id) {
      row.dataset.drillName = name;
      labels.set(node, words(name).join(''));
      node.dataset.trial = id;
      node.setAttribute('aria-selected', 'false');
      return;
    }
    const children = document.createElement('ul');
    children.setAttribute('role', 'group');
    node.append(children);
    expand(node, false);
    return children;
  }

  function expand(node, open) {
    node.setAttribute('aria-expanded', String(open));
    node.lastElementChild.hidden = !open;
  }

  function nodesFor(groups, list) {
    return Object.entries(groups).flatMap(([key, value]) => {
      if (typeof value === 'string') return trials.get(key).list === list ? [{ name: value, id: key }] : [];
      const children = nodesFor(value, list);
      return children.length ? [{ name: key, children }] : [];
    }).sort((a, b) => a.name.localeCompare(b.name, 'en'));
  }

  function addNodes(group, nodes) {
    for (const { name, id, children } of nodes) {
      const branch = addNode(group, name, id);
      if (children) addNodes(branch, children);
    }
  }

  for (const root of ['Features', 'Proposals']) addNodes(addNode(tree, root), nodesFor(LAB_GROUPS, root.toLowerCase()));

  function setCursor(node) {
    if (cursor) cursor.tabIndex = -1;
    cursor = node;
    if (node) node.tabIndex = 0;
  }

  function focusNode(node) {
    setCursor(node);
    node.focus({ preventScroll: true });
    const row = node.firstElementChild.getBoundingClientRect();
    const bounds = tree.getBoundingClientRect();
    const top = bounds.top + tree.clientTop;
    const bottom = top + tree.clientHeight;
    if (row.top < top) tree.scrollTop += row.top - top;
    else if (row.bottom > bottom) tree.scrollTop += row.bottom - bottom;
  }

  const parentOf = node => node.parentElement.closest('[role="treeitem"]');
  const visibleNodes = () => [...tree.querySelectorAll('[role="treeitem"]')].filter(n => !n.closest('[hidden]'));

  function revealSelection() {
    for (let node = parentOf(selected); node; node = parentOf(node)) expand(node, true);
  }

  function filterTree() {
    const terms = words(search.value);
    const filtering = terms.length > 0;
    if (!unfiltered) {
      if (!filtering) return;
      unfiltered = {
        open: new Map([...tree.querySelectorAll('[aria-expanded]')].map(n => [n, n.getAttribute('aria-expanded') === 'true'])),
        selected, scroll: tree.scrollTop
      };
    }

    function showMatches(group) {
      let any = false;
      for (const node of group.children) {
        const label = labels.get(node);
        const match = label === undefined ? showMatches(node.lastElementChild) : terms.every(term => label.includes(term));
        node.hidden = !match;
        if (label === undefined) expand(node, filtering ? match : unfiltered.open.get(node));
        any ||= match;
      }
      return any;
    }

    tree.hidden = !showMatches(tree);
    searchStatus.textContent = tree.hidden ? 'No matching test levels.' : '';
    if (filtering) {
      tree.scrollTop = 0;
    } else {
      if (selected !== unfiltered.selected) revealSelection();
      tree.scrollTop = unfiltered.scroll;
      unfiltered = undefined;
    }
    const visible = visibleNodes();
    setCursor(visible.includes(selected) ? selected : visible.find(node => node.dataset.trial) ?? visible[0]);
  }

  search.addEventListener('input', filterTree);
  search.addEventListener('keydown', event => {
    const modified = event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
    if (event.code === 'Escape' && !event.isComposing && !modified) {
      if (!search.value) return; // An empty search leaves Escape to the panel.
      event.preventDefault();
      search.value = '';
      filterTree();
    } else if (!event.isComposing && !modified && ['ArrowDown', 'Enter'].includes(event.code)) {
      event.preventDefault();
      if (cursor) focusNode(cursor);
    }
    event.stopPropagation();
  });

  function focusGame() {
    const control = touchMode ? (game.phase === 'paused' ? touchPauseButton : touchActionButton) : actionButton;
    (control.disabled || control.closest('[hidden]') ? board : control).focus({ preventScroll: true });
  }

  function setOpen(open) {
    panel.hidden = !open;
    if (open) {
      if (search.value) search.focus({ preventScroll: true });
      else {
        revealSelection();
        focusNode(selected);
      }
      readout();
    } else {
      focusGame();
    }
    updateControls();
  }

  function load(trial) {
    const next = trial ? new trial.rules(present, { ...trial, name: selected.firstElementChild.dataset.drillName }) : returnGame;
    if (!trial) returnGame = null;
    display.readyPrompt = trial ? prompt : null;
    display.boardLabel = trial ? board => trialLabel(board.id, board.name) : null;
    display.overlay = trial ? (ctx, current) => {
      readout();
      if (trial.list === 'proposals') drawExperiment(ctx, current);
    } : null;
    document.body.toggleAttribute('data-lab', !!trial);
    showGame(next);
  }

  function choose(node) {
    const trial = trials.get(node.dataset.trial);
    selected?.setAttribute('aria-selected', 'false');
    selected = node;
    selected.setAttribute('aria-selected', 'true');
    updateTrialTitle();
    how.textContent = trial.how;
    task.textContent = trial.task;
    load(trial);
  }

  function updateTrialTitle() {
    const row = selected.firstElementChild;
    title.textContent = row.textContent;
    title.lang = row.lang || 'en';
  }

  function activate(node) {
    if (node.hasAttribute('aria-expanded')) expand(node, node.getAttribute('aria-expanded') === 'false');
    else choose(node);
    focusNode(node);
  }

  tree.addEventListener('click', event => {
    const row = event.target.closest('.lab-node');
    if (row) activate(row.parentElement);
  });

  tree.addEventListener('keydown', event => {
    const node = event.target;
    if (event.altKey || event.ctrlKey || event.metaKey || !node.matches('[role="treeitem"]')) return;
    const expanded = node.getAttribute('aria-expanded');
    switch (event.code) {
      case 'ArrowRight':
        if (expanded === 'false') expand(node, true);
        else if (expanded === 'true') focusNode(node.lastElementChild.querySelector(':scope > li:not([hidden])'));
        break;
      case 'ArrowLeft':
        if (expanded === 'true') expand(node, false);
        else if (parentOf(node)) focusNode(parentOf(node));
        break;
      case 'ArrowDown':
      case 'ArrowUp':
      case 'Home':
      case 'End': {
        const visible = visibleNodes();
        const i = visible.indexOf(node);
        const next = { ArrowDown: visible[i + 1], ArrowUp: visible[i - 1], Home: visible[0], End: visible.at(-1) };
        if (next[event.code]) focusNode(next[event.code]);
        break;
      }
      case 'Space':
      case 'Enter':
        if (!event.repeat) activate(node);
        break;
      default: return;
    }
    event.preventDefault();
  });

  panel.addEventListener('focusin', event => {
    if (!panel.contains(event.relatedTarget)) resetInput();
  });
  for (const element of [panel, toggle]) {
    element.addEventListener('pointermove', event => event.stopPropagation());
  }
  // Serve normally, but keep the pointer free to browse an expanded panel.
  arena.addEventListener('click', event => {
    if (!panel.hidden) event.preventDefault();
  }, true);
  panel.addEventListener('keydown', event => {
    if (!['KeyL', 'KeyR', 'KeyP', 'KeyM'].includes(event.code)) event.stopPropagation();
    if (event.code !== 'Escape' || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    if (!event.repeat) setOpen(false);
  });

  function enter() {
    returnGame = game;
    choose(tree.querySelector(`[data-trial="${experiments[0].id}"]`));
    setOpen(true);
  }

  function leave() {
    panel.hidden = true;
    search.value = '';
    filterTree();
    load(null);
    setTouchPreview(false);
    focusGame();
  }

  const reset = () => load(trials.get(selected.dataset.trial));
  const previewingTouch = () => touchPreview.ariaPressed === 'true';
  function setTouchPreview(enabled) {
    touchPreview.ariaPressed = String(enabled);
    selectTouchPointer = enabled ? () => 'mouse' : automaticTouchPointer;
    syncTouchMode();
  }
  touchPreview.addEventListener('click', () => {
    if (!returnGame) return;
    setTouchPreview(!previewingTouch());
    touchPreview.focus({ preventScroll: true });
  });
  document.querySelector('#confirm-restart').addEventListener('click', event => {
    if (!returnGame || !previewingTouch()) return;
    event.stopImmediatePropagation();
    reset();
  }, true);
  toggle.addEventListener('click', () => {
    if (!returnGame) enter();
    else setOpen(panel.hidden);
  });
  document.querySelector('#lab-close').addEventListener('click', () => setOpen(false));
  document.querySelector('#lab-reset').addEventListener('click', reset);
  document.querySelector('#lab-exit').addEventListener('click', leave);

  function readout() {
    if (panel.hidden) return;
    const status = game.status ?? (game.shards.length ? 'Dodge red!' :
      game.explosiveCharges ? `${game.explosiveCharges} impacts` :
      game.courier ? 'Deliver left' : game.portal ? 'Exit right' :
      game.boards[0].id === 'life' ? `${game.lives} lives` : `${game.score} pts`);
    if (state.textContent !== status) state.textContent = status;
  }

  window.addEventListener('keydown', event => {
    if (event.repeat || (!canUseShortcut(event) &&
      !(previewingTouch() && !anyGameDialog() && !event.defaultPrevented && !event.altKey && !event.ctrlKey && !event.metaKey))) return;
    if (event.code === 'KeyL' && (returnGame || game.canChooseMode)) returnGame ? leave() : enter();
    else if (event.code === 'KeyR' && returnGame) reset();
    else return;
    event.preventDefault();
  });

  function sync() {
    if (labLanguage !== language) {
      labLanguage = language;
      for (const [row, label] of localizedRows) {
        row.textContent = label();
        row.lang = language;
        if (row.parentElement.dataset.trial) {
          labels.set(row.parentElement, words(`${row.dataset.drillName} ${row.textContent}`).join(''));
        }
      }
      if (selected) updateTrialTitle();
      if (search.value) filterTree();
    }
    const active = !!returnGame;
    toggle.hidden = !active && !game.canChooseMode;
    toggle.disabled = active && (capture === 'locked' || capture === 'requesting');
    toggle.setAttribute('aria-expanded', String(!panel.hidden));
    toggle.ariaLabel = !active ? 'Open Gameplay Lab' : panel.hidden ? 'Open Lab panel' : 'Collapse Lab panel';
    toggle.title = toggle.disabled ? 'Release the mouse with Esc or P to open Lab' :
      active ? toggle.ariaLabel : 'Gameplay Lab (L)';
    const style = document.body.dataset.look;
    if (sound) sound.cues = active ? banks[style] : styles[style].cues;
    if (!active) return;
    playerName.disabled = true;
    if (!previewingTouch()) restartButton.hidden = true;
    if (promptBox.hidden && document.activeElement === actionButton) actionButton.blur();
    if (!panel.hidden) {
      mouseHint.hidden = true;
      keyHint.hidden = false;
      if (capture === 'free') tip.textContent = text('aimTip');
      readout();
    }
  }

  function prompt() {
    if (game.reason === 'start') return ['', '', text('launch')];
    if (game.reason === 'escape') return [text('escaped'), text('next', { board: boardName(game.boards[game.level]) }), text('launch')];
    const clear = game.reason === 'clear';
    const message = clear ? 'Lab clear!' : text(game.missCause === 'descent' ? 'limit' : 'ballLost');
    return [message, `${game.lastScore} points  -  Fresh board`, clear ? 'Repeat' : 'Retry'];
  }

  arena.addEventListener('controlschange', sync);
  sync();
}

if (location.protocol === 'file:') createLab();
