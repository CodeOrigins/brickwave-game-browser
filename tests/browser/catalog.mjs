import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import entries from '../../app/develop/lab/games.js';
import { looks as styles, withChrome } from './chrome.mjs';
import { clickLabRow, pickLab } from './lab-ui.mjs';

const [dir] = process.argv.slice(2);
assert.ok(dir, 'Usage: node tests\\browser\\catalog.mjs output-directory');
mkdirSync(dir, { recursive: true });
const save = (name, record) => writeFileSync(join(dir, `${name}.json`), JSON.stringify(record, null, 2) + '\n');
const shot = async (browser, name) => writeFileSync(join(dir, `${name}.png`), await browser.screenshot());
const sizes = [[800, 480], [320, 620], [1440, 900], [1280, 720], [1024, 768], [920, 600],
  [800, 600], [761, 560], [768, 1024], [760, 700], [390, 760]];
const alphabetical = new Intl.Collator('en').compare;

function paths(group = document.querySelector('#lab-tree')) {
  return [...group.children].map(node => {
    const { id, textContent: name } = node.firstElementChild;
    return node.dataset.trial ? { row: `#${id}`, name, id: node.dataset.trial } :
      { row: `#${id}`, name, children: paths(node.lastElementChild) };
  });
}

function inventory(nodes, parents = []) {
  const labels = nodes.map(node => node.name);
  const group = parents.join(' / ') || 'Lab';
  assert.deepEqual(labels, labels.toSorted(alphabetical), `${group}: sibling labels must be alphabetical`);
  assert.ok(labels.length > 0 && labels.length <= 6, `${group}: expected a short, nonempty list`);
  return nodes.flatMap(node => {
    const path = [...parents, node.name];
    return node.children ? inventory(node.children, path) : [{ ...node, path }];
  });
}

function selection() {
  const focused = document.activeElement;
  const row = focused.firstElementChild;
  const chosen = document.querySelector('#lab-tree [aria-selected="true"]');
  const { x, y, width, height } = chosen.firstElementChild.getBoundingClientRect();
  return {
    id: game.boards[0].id, phase: game.phase, selected: chosen.dataset.trial,
    selectedCount: document.querySelectorAll('#lab-tree [aria-selected="true"]').length,
    focus: focused.dataset.trial, hit: chosen.contains(document.elementFromPoint(x + width / 2, y + height / 2)),
    outline: getComputedStyle(row).outlineStyle, name: document.querySelector('#lab-name').textContent,
    how: document.querySelector('#lab-how').textContent, task: document.querySelector('#lab-task').textContent
  };
}

function measure() {
  const selectors = ['h1', '#options-open', '#help-open', '#scores-open', '#sound', '#pause',
    '.stats', '#arena', '#action', '#rally-status', '#tip', '#lab-toggle'];
  const rect = selector => document.querySelector(selector).getBoundingClientRect().toJSON();
  const hit = selector => {
    const element = document.querySelector(selector);
    const r = element.getBoundingClientRect();
    return !!r.width && element.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  };
  return {
    geometry: Object.fromEntries(selectors.map(s => [s, rect(s)])),
    hits: Object.fromEntries([...selectors, '#lab-close'].map(s => [s, hit(s)])),
    panel: rect('#lab-panel'), overflowX: document.documentElement.scrollWidth > innerWidth,
    expanded: document.querySelector('#lab-toggle').getAttribute('aria-expanded'),
    focus: document.activeElement.id
  };
}

async function offline(browser, style, input = 'mouse') {
  const { open, evaluate, click, press } = browser;
  await open();
  assert.deepEqual(await evaluate('[location.protocol, navigator.onLine]'), ['file:', false]);
  await evaluate(`window.actions = [];
    for (const type of ['pointerdown', 'wheel', 'keydown']) addEventListener(type, e => {
      actions.push([type, e.code ?? e.target.id, e.isTrusted]);
    }, true)`);
  if (input === 'mouse') await browser.chooseOptions({ style });
  else {
    await press('Tab');
    assert.equal(await evaluate('document.activeElement.id'), 'options-open');
    await press('Space');
    await press('Tab');
    for (let i = 0; i < styles.indexOf(style); i++) await press('Tab');
    assert.equal(await evaluate('document.activeElement.dataset.style'), style);
    await press('Space');
    await press('Escape');
    assert.equal(await evaluate('document.activeElement.id'), 'options-open');
  }
  await evaluate('document.fonts.ready.then(() => true)');
  assert.equal(await evaluate('document.body.dataset.look'), style);
}

for (const style of styles) for (const input of ['mouse', 'keyboard']) await withChrome(async browser => {
  const { evaluate, click, press, resize, product, errors, requests } = browser;
  const prefix = `${style}-${input}`;
  const record = { product, input, style, entries: [], requests, errors };
  try {
    await resize(320, 620);
    await offline(browser, style, input);
    const mouse = input === 'mouse';
    if (mouse) await click('#lab-toggle');
    else await press('KeyL');
    const roots = record.tree = await evaluate(`(${paths})()`);
    assert.deepEqual(roots.map(root => root.name), ['Features', 'Proposals']);
    const leaves = inventory(roots);
    assert.deepEqual(leaves.map(node => node.id).sort(), entries.map(entry => entry.id).sort());
    assert.equal(new Set(leaves.map(node => node.name.toLowerCase())).size, 41);
    assert.deepEqual(leaves.find(node => node.id === 'descending')?.path, ['Features', 'Bricks', 'Descending Bricks']);
    assert.ok(leaves.every(node => !/\d/.test(node.name)));
    assert.ok(leaves.filter(node => node.path[0] === 'Features').every(node => !/\bpower[- ](?:up|down)\b/i.test(node.name)));
    assert.deepEqual(leaves.filter(node => node.id.startsWith('explosive')).map(node => node.name),
      ['Explosive Brick', 'Explosive Ball']);
    const groups = new Map(leaves.map(({ id, path }) => [id, path.slice(1, -1).join(' / ')]));
    for (const [group, ids] of [
      ['Bricks / Movement', ['expanding', 'horizontal', 'moving-barrier', 'moving-teleporters', 'vertical']],
      ['Power-ups / Ball', ['explosive', 'fireball', 'multiball', 'pierce', 'slow']],
      ['Power-ups / Extras', ['life', 'lightning', 'portal', 'shield']],
      ['Power-ups / Paddle', ['laser', 'magnet', 'wide']],
      ['Power-downs / Ball', ['accelerate']],
      ['Power-downs / Effects', ['discharge']],
      ['Power-downs / Paddle', ['shrink']],
      ['Level Abilities', ['bullseye', 'relay']],
      ['Scoring', ['cash']],
      ['Sprites', ['spotter']]
    ]) {
      for (const id of ids) assert.equal(groups.get(id), group, id);
    }
    const featureGroups = new Set(leaves.filter(leaf => leaf.path[0] === 'Features').map(leaf => groups.get(leaf.id)));
    for (const proposal of leaves.filter(leaf => leaf.path[0] === 'Proposals')) {
      assert.ok(featureGroups.has(groups.get(proposal.id)), `No matching Features group for ${proposal.name}`);
    }
    assert.equal(await evaluate('document.activeElement.dataset.trial'), 'wide');
    const assertBranchOnly = async activate => {
      const before = await evaluate('JSON.stringify(game)');
      await activate();
      assert.equal(await evaluate('JSON.stringify(game)'), before, 'Browsing a branch reloaded the drill');
    };
    async function observe(node) {
      const item = entries.find(entry => entry.id === node.id);
      const observed = await evaluate(`(${selection})()`);
      const { path, name } = leaves.find(leaf => leaf.id === node.id);
      const [root] = path;
      assert.equal(root.toLowerCase(), item.list);
      assert.deepEqual(observed, { id: item.id, phase: 'ready', selected: item.id, selectedCount: 1,
        focus: item.id, hit: true, outline: mouse ? 'none' : 'solid', name, how: item.how, task: item.task });
      record.entries.push({ path, ...observed });
      if (['armored', 'descending', 'moving-teleporters', 'cash', 'spotter', 'explosive', 'fireball'].includes(item.id)) {
        await shot(browser, `${prefix}-${item.id}-320x620`);
      }
    }
    if (mouse) {
      await assertBranchOnly(() => clickLabRow(browser, roots.at(-1).row));
      for (const item of leaves) {
        await pickLab(browser, item.id, { collapse: false });
        await observe(item);
      }
      await click('#lab-exit');
    } else {
      await press('Home');
      async function walk(nodes) {
        for (const [index, node] of nodes.entries()) {
          assert.equal(await evaluate('document.activeElement.firstElementChild.id'), node.row.slice(1));
          if (node.children) {
            if (await evaluate('document.activeElement.getAttribute("aria-expanded") === "false"')) {
              await assertBranchOnly(() => press('ArrowRight'));
            }
            await assertBranchOnly(() => press('ArrowRight'));
            await walk(node.children);
          } else {
            await press(record.entries.length % 2 ? 'Space' : 'Enter');
            await observe(node);
          }
          if (index < nodes.length - 1) await assertBranchOnly(() => press('ArrowDown'));
        }
      }
      await walk(roots);
      await assertBranchOnly(() => press('ArrowLeft'));
      await assertBranchOnly(() => press('ArrowLeft'));
      assert.equal(await evaluate('document.activeElement.getAttribute("aria-expanded")'), 'false');
      const last = await evaluate(`[...document.querySelectorAll('#lab-tree [role="treeitem"]')]
        .filter(node => !node.closest('[hidden]')).at(-1).firstElementChild.id`);
      await press('End');
      assert.equal(await evaluate('document.activeElement.firstElementChild.id'), last);
      await press('Home');
      assert.equal(await evaluate('document.activeElement.firstElementChild.textContent'), 'Features');
      await press('Escape');
      assert.ok(await evaluate('document.querySelector("#lab-panel").hidden && document.activeElement === actionButton'));
      await press('Tab');
      assert.ok(await evaluate('!document.querySelector("#lab-panel").contains(document.activeElement)'));
      await press('KeyL');
    }
    record.actions = await evaluate('actions');
    record.exited = await evaluate('game === campaign && game.level === 0 && game.phase === "ready"');
    assert.equal(record.entries.length, 41);
    assert.ok(record.actions.every(([type, , trusted]) => trusted && (mouse ? type !== 'keydown' : type === 'keydown')));
    assert.deepEqual(errors, []);
    assert.ok(record.exited && requests.every(r => r.startsWith('file:')));
  } finally {
    save(prefix, record);
  }
});

for (const style of styles) await withChrome(async browser => {
  const { evaluate, click, press, resize, product, errors, requests } = browser;
  const layouts = [];
  await resize(...sizes[0]);
  await offline(browser, style);
  const read = () => evaluate(`(${measure})()`);
  const snapshot = () => evaluate('JSON.stringify(game)');
  try {
    for (const [index, [width, height]] of sizes.entries()) {
      await resize(width, height);
      const size = `${width}x${height}`;
      const campaign = await read();
      const normal = await snapshot();
      if (index < 3) await shot(browser, `${style}-${size}-campaign`);
      await click('#lab-toggle');
      for (const [root, id] of [['feature', 'moving-teleporters'], ['proposal', 'cash']]) {
        await pickLab(browser, id, { collapse: false });
        const expanded = await read();
        const testLevel = await snapshot();
        if (index < 3) await shot(browser, `${style}-${size}-${root}-expanded`);
        if (index === 1) {
          const rootRow = await evaluate(`'#' + document.querySelector('#lab-tree [aria-selected="true"]')
            .closest('#lab-tree > li').firstElementChild.id`);
          await clickLabRow(browser, rootRow);
        }
        await click('#lab-close');
        const collapsed = await read();
        if (index < 3) await shot(browser, `${style}-${size}-${root}-collapsed`);
        layouts.push({ size, id, campaign, expanded, collapsed });
        assert.deepEqual(expanded.geometry, campaign.geometry, `${style} ${size}: expanded view moved the game`);
        assert.deepEqual(collapsed.geometry, campaign.geometry, `${style} ${size}: collapsed view moved the game`);
        assert.deepEqual(collapsed.hits, campaign.hits, `${style} ${size}: collapsed view blocks a game target`);
        assert.ok(collapsed.hits['#lab-toggle'] && collapsed.hits['#action'] && collapsed.hits['#arena']);
        assert.equal(collapsed.focus, 'action');
        assert.equal(collapsed.panel.height, 0);
        assert.deepEqual([campaign.expanded, expanded.expanded, collapsed.expanded], ['false', 'true', 'false']);
        assert.ok(expanded.hits['#lab-close'] && expanded.panel.left >= 0 && expanded.panel.right <= width &&
          expanded.panel.top >= 0 && expanded.panel.bottom <= height && !expanded.overflowX, `${style} ${size}: panel is clipped`);
        assert.equal(await snapshot(), testLevel);
        await click('#lab-toggle');
        assert.equal(await snapshot(), testLevel, 'Reopening reset the selected test level');
        const reopened = await evaluate(`(${selection})()`);
        assert.ok(reopened.focus === id && reopened.hit, 'Reopening did not reveal the selected row');
      }
      await press('KeyL');
      assert.equal(await snapshot(), normal);
    }
    assert.deepEqual(errors, []);
    assert.ok(requests.every(r => r.startsWith('file:')));
  } finally {
    save(`${style}-layouts`, { style, product, layouts, errors, requests });
  }
});

for (const style of styles) await withChrome(async browser => {
  const { evaluate, click, press, rect, resize, send, errors, requests } = browser;
  const record = { style, method: 'Trusted browser targets and focus, stepped flight for same-frame comparisons' };
  const state = () => evaluate(`({
    game: JSON.stringify(game), capture, locked: document.pointerLockElement?.id ?? null,
    target, keys: [...keys], cues: [...testCues], active: document.activeElement.id,
    expanded: !document.querySelector('#lab-panel').hidden
  })`);
  const unchanged = (before, after) => assert.deepEqual([after.game, after.cues], [before.game, before.cues]);
  const observe = () => evaluate(`window.testCues = []; {
    const cue = game.cue; game.cue = (name, item) => { testCues.push(name); cue(name, item); };
  }`);
  const waitFor = async predicate => {
    for (let i = 0; i < 80; i++) {
      if (await evaluate(predicate)) return;
      await wait(20);
    }
    assert.fail(predicate);
  };
  try {
    await resize(800, 480);
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: `window.ms = 0; window.requestAnimationFrame = frame => { window.frame = frame; };
        window.step = (n = 1) => { for (let i = 0; i < n; i++) frame(ms += 20); };`
    });
    await offline(browser, style);
    await pickLab(browser, 'wide');
    await observe();
    await press('Space');
    await evaluate('step(24)');
    assert.ok(await evaluate('game.phase === "playing" && game.timers.wide > 0'));
    record.beforeArrow = await state();
    await press('ArrowDown');
    record.afterArrow = await state();
    unchanged(record.beforeArrow, record.afterArrow);

    await pickLab(browser, 'laser');
    await observe();
    await press('Space');
    await evaluate('step(24)');
    assert.ok(await evaluate('game.phase === "playing" && game.timers.laser > 0'));
    record.activeLaser = await state();
    await click('#lab-toggle');
    await press('ArrowLeft');
    await press('Space');
    await press('ArrowRight');
    await press('ArrowDown');
    await click('#lab-how');
    await click('#lab-task', 'right');
    record.browsing = await state();
    unchanged(record.activeLaser, record.browsing);
    assert.deepEqual([record.browsing.target, record.browsing.keys], [null, []]);
    const search = '#lab-search';
    const searchState = () => evaluate(`({
      query: document.querySelector('#lab-search').value,
      active: document.activeElement.id,
      roots: [...document.querySelector('#lab-tree').children].filter(n => !n.closest('[hidden]'))
        .map(n => n.firstElementChild.textContent),
      leaves: [...document.querySelectorAll('#lab-tree [data-trial]')].filter(n => !n.closest('[hidden]'))
        .map(n => n.dataset.trial),
      status: document.querySelector('#lab-search-status').textContent
    })`);
    const branches = () => evaluate(`[...document.querySelectorAll('#lab-tree [aria-expanded]')]
      .map(n => [n.hidden, n.getAttribute('aria-expanded')])`);
    const type = text => send('Input.insertText', { text });
    const beforeSearch = await branches();
    const enabled = await evaluate('sound.enabled');
    assert.ok(await evaluate('!!document.querySelector("#lab-search")'), 'Lab needs a visible search field');
    await click(search);
    for (const key of ['KeyL', 'KeyR', 'KeyM', 'KeyP', 'KeyX', 'Space']) {
      await press(key);
      await type(key === 'Space' ? ' ' : key.at(-1).toLowerCase());
    }
    await press('ArrowLeft');
    await press('Enter');
    record.emptySearch = await searchState();
    assert.deepEqual(record.emptySearch, { query: 'lrmpx ', active: 'lab-search', roots: [], leaves: [],
      status: 'No matching test levels.' });
    assert.equal(await evaluate('sound.enabled'), enabled);
    unchanged(record.activeLaser, await state());
    await press('Escape');
    assert.deepEqual(await branches(), beforeSearch, 'clearing search must restore branch expansion');
    assert.equal((await searchState()).active, 'lab-search');
    await click('#lab-close');
    record.collapsed = await state();
    unchanged(record.activeLaser, record.collapsed);
    assert.equal(record.collapsed.expanded, false);
    await press('Tab', { shift: true });
    assert.ok(await evaluate('!document.querySelector("#lab-panel").contains(document.activeElement)'));
    unchanged(record.activeLaser, await state());
    const field = await rect('#arena');
    await click('#board');
    await waitFor('capture === "locked" && document.pointerLockElement === arena');
    assert.ok(await evaluate('game.shots.length === 2 && !game.canChooseMode && document.querySelector("#lab-toggle").disabled'));
    record.captured = await state();
    await press('KeyP');
    await waitFor('game.phase === "paused" && document.pointerLockElement === null');
    record.pausedLaser = await state();
    await click('#lab-toggle');
    await press('Escape');
    unchanged(record.pausedLaser, await state());
    await evaluate('step(50)');
    unchanged(record.pausedLaser, await state());
    await click('#action');
    await waitFor('game.phase === "playing" && document.pointerLockElement === arena');
    record.resumed = await state();
    await press('KeyP');
    await waitFor('game.phase === "paused" && document.pointerLockElement === null');

    await pickLab(browser, 'switchback');
    await observe();
    await press('Space');
    await evaluate('step()');
    assert.ok(await evaluate('game.abilities.switchback === ABILITY_RETURNS.switchback'));
    const before = await state();
    await click('#lab-toggle');
    await press('KeyX');
    await click('#lab-task', 'right');
    await click('#lab-close');
    unchanged(before, await state());
    const button = '[data-ability="switchback"]';
    const targetBox = await rect(button);
    assert.ok(targetBox.left >= field.left && targetBox.right <= field.right);
    await click(button);
    assert.equal(await evaluate('game.abilities.switchback'), 0);
    record.ability = await state();
    assert.ok(record.ability.cues.includes('flip') && !record.ability.expanded);
    await press('KeyR');
    assert.ok(await evaluate('game.phase === "ready" && game.abilities.switchback === ABILITY_RETURNS.switchback'));

    await pickLab(browser, 'cash');
    await observe();
    await press('Space');
    await evaluate('step(24)');
    assert.ok(await evaluate('game.boards[0].id === "cash" && game.phase === "playing"'));
    record.proposalInPlay = await state();
    await click('#lab-toggle');
    const reopened = await evaluate(`(${selection})()`);
    assert.ok(reopened.focus === 'cash' && reopened.hit && reopened.name === 'Cash Out Bonus');
    record.proposalReopened = await state();
    unchanged(record.proposalInPlay, record.proposalReopened);
    await resize(320, 620);
    await click(search);
    await type('Tele');
    const partial = await searchState();
    assert.deepEqual([partial.roots, partial.leaves], [['Features'], ['moving-teleporters', 'teleporter']]);
    await type(' mOv');
    record.filtered = await searchState();
    assert.deepEqual([record.filtered.roots, record.filtered.leaves], [['Features'], ['moving-teleporters']]);
    unchanged(record.proposalInPlay, await state());
    await shot(browser, `${style}-search-320x620`);
    await press('ArrowDown');
    assert.equal(await evaluate('document.activeElement.dataset.trial'), 'moving-teleporters');
    await press('ArrowLeft');
    await press('ArrowRight');
    assert.equal(await evaluate('document.activeElement.dataset.trial'), 'moving-teleporters', 'Right skipped hidden siblings');
    await press('Enter');
    assert.ok(await evaluate('game.boards[0].id === "moving-teleporters" && game.phase === "ready"'));
    const selectedAfterSearch = await state();
    await click('#lab-close');
    assert.ok(await evaluate('document.querySelector("#lab-panel").hidden'));
    await click('#lab-toggle');
    assert.deepEqual(await searchState(), record.filtered);
    unchanged(selectedAfterSearch, await state());
    await press('Escape');
    await type('multiH\u00cdT back');
    assert.deepEqual((await searchState()).leaves, ['backfill-multi']);
    await press('Escape');
    await type('ball explo');
    assert.deepEqual((await searchState()).leaves, ['explosive']);
    await press('Escape');
    await type('out, CASH');
    record.proposalSearch = await searchState();
    assert.deepEqual([record.proposalSearch.roots, record.proposalSearch.leaves], [['Proposals'], ['cash']]);
    const match = await evaluate(`'#' + document.querySelector('#lab-tree [data-trial="cash"]').firstElementChild.id`);
    await clickLabRow(browser, match);
    assert.ok(await evaluate('game.boards[0].id === "cash" && game.phase === "ready"'));
    await press('KeyL');
    await press('KeyL');
    assert.equal((await searchState()).query, '', 'a new Lab visit starts with unfiltered browsing');
    await press('KeyL');
    assert.deepEqual(errors, []);
    assert.ok(requests.every(r => r.startsWith('file:')));
    record.passed = true;
  } finally {
    save(`${style}-input-boundary`, record);
  }
});

console.log(styles.join(', '), '41 trusted mouse and keyboard selections, 11 matched layouts, live input boundaries.');
