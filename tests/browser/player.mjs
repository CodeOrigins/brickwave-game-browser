import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { entry, looks, withChrome } from './chrome.mjs';
import { pickLab } from './lab-ui.mjs';

const [directory] = process.argv.slice(2);
assert.ok(directory, 'Usage: node tests\\browser\\player.mjs output-directory');
mkdirSync(directory, { recursive: true });
const save = (name, data) => writeFileSync(join(directory, `${name}.json`), JSON.stringify(data, null, 2) + '\n');
const shot = async (b, name) => writeFileSync(join(directory, `${name}.png`), await b.screenshot());
const active = b => b.evaluate('document.activeElement.id');
const phase = b => b.evaluate('game.phase');
const records = { entry, menus: [], busy: [], scores: [], failures: [] };
const labels = { retro: 'Retro', modern: 'Modern', realistic: 'Pinball', 'tech-noir': 'Industrial' };
const checked = b => {
  assert.deepEqual(b.errors, []);
  assert.ok(b.requests.every(request => request.startsWith('file:')));
};
async function until(b, expression, timeout = 6000) {
  const end = Date.now() + timeout;
  do {
    const result = await b.evaluate(expression);
    if (result) return result;
    await wait(20);
  } while (Date.now() < end);
  assert.fail(`Browser condition timed out: ${expression}`);
}

async function tabTo(b, expression) {
  for (let i = 0; i < 16; i++) {
    if (await b.evaluate(expression)) return;
    await b.press('Tab');
  }
  assert.fail(`Tab target not reached: ${expression}`);
}

try {
  await withChrome(async b => {
    await b.resize(1440, 900);
    await b.open();
    assert.deepEqual(await b.evaluate('[location.protocol, navigator.onLine]'), ['file:', false]);
    const board = await b.rect('#board');
    assert.equal(await b.evaluate('rallyStatus.hidden'), true);
    assert.equal(await b.evaluate('currentUser.textContent'), 'Anonymous');
    await shot(b, 'retro-1440x900-idle');
    await b.press('Tab');
    assert.equal(await active(b), 'options-open');
    await b.press('Tab');
    assert.equal(await active(b), 'help-open');
    await b.press('Space');
    const retroArmor = await b.evaluate(`guideScenes.get('armored').toDataURL()`);
    const retroBars = await b.evaluate(`guideScenes.get('readouts').toDataURL()`);
    await b.press('Escape');
    await b.press('Tab', { shift: true });
    assert.equal(await active(b), 'options-open');
    await b.press('Enter');
    records.options = await b.evaluate(`[...document.querySelectorAll('[data-style]')].map(n => [n.dataset.style, n.textContent])`);
    assert.deepEqual(records.options, Object.entries(labels));
    const choices = [...looks.map(style => [style, 'relaxed']), ...looks.toReversed().map(style => [style, 'arcade'])];
    const selected = () => b.evaluate(`[
      [...choices].filter(n => n.ariaPressed === 'true').map(n => n.dataset.style ?? n.dataset.mode),
      document.body.dataset.look, game.mode, game.phase, document.pointerLockElement?.id ?? null]`);
    for (const input of ['keyboard', 'mouse']) {
      if (input === 'mouse') await b.click('#options-open');
      for (const [style, mode] of choices) {
        const current = (await selected())[0];
        for (const [property, value] of [['style', style], ['mode', mode]]) {
          if (current.includes(value)) continue;
          if (input === 'mouse') await b.click(`[data-${property}="${value}"]`);
          else {
            await tabTo(b, `document.activeElement.dataset.${property} === '${value}'`);
            await b.press('Space');
          }
        }
        const state = await selected();
        assert.deepEqual(state, [[style, mode], style, mode, 'ready', null]);
        assert.equal(await b.evaluate(`document.querySelector('#options-current').textContent`),
          `${labels[style]} / ${mode === 'arcade' ? 'Arcade' : 'Relaxed'}`);
        assert.ok(await b.evaluate(`display.art === styles['${style}'].art && display.motion === styles['${style}'].motion &&
          sound.cues === styles['${style}'].cues && sound.enabled && document.hasFocus()`));
        records.menus.push({ input, style, mode, state, focus: await active(b) });
      }
      if (input === 'keyboard') {
        await shot(b, 'options-keyboard');
        await b.press('Escape');
        assert.equal(await active(b), 'options-open');
      } else await b.click('#options-dialog [autofocus]');
    }
    await b.press('KeyM');
    assert.equal(await b.evaluate('sound.enabled'), false);
    await b.chooseOptions({ style: 'modern' });
    assert.equal(await b.evaluate('sound.enabled && sound.cues === MODERN_CUES'), false);
    await b.click('#sound');
    assert.ok(await b.evaluate('sound.enabled && sound.cues === MODERN_CUES'));
    assert.deepEqual(await b.rect('#board'), board);
    await shot(b, 'modern-1440x900-idle');
    await tabTo(b, 'document.activeElement.id === "help-open"');
    const original = await b.evaluate('JSON.stringify(game)');
    await b.press('Space');
    assert.equal(await b.evaluate('document.activeElement.textContent'), 'Close');
    assert.equal(await b.evaluate('helpDialog.open'), true);
    assert.equal(await b.evaluate('document.querySelectorAll("#guide-content article").length'), 42);
    assert.notEqual(await b.evaluate(`guideScenes.get('armored').toDataURL()`), retroArmor);
    assert.notEqual(await b.evaluate(`guideScenes.get('readouts').toDataURL()`), retroBars);
    await b.press('KeyP');
    await b.press('KeyX');
    await b.press('Escape');
    assert.equal(await active(b), 'help-open');
    assert.equal(await b.evaluate('JSON.stringify(game)'), original);

    // CDP Tab can traverse headless browser chrome before returning to the page.
    await b.send('Page.bringToFront');
    await b.evaluate(`window.lockTrace = [];
      for (const type of ['click', 'pointerlockchange', 'pointerlockerror']) {
        document.addEventListener(type, event => lockTrace.push([type, event.target.id ?? null,
          event.detail ?? null, capture, game.phase, document.pointerLockElement?.id ?? null]));
      }`);
    await b.click('#action');
    records.beforeLock = await b.evaluate('[capture, game.phase, document.hasFocus(), lockTrace]');
    await until(b, 'game.phase === "playing" && document.pointerLockElement === arena');
    records.afterLock = await b.evaluate('lockTrace');
    assert.deepEqual(await b.evaluate('[optionsButton.disabled, helpButton.disabled, scoresButton.disabled]'),
      [true, true, true]);
    assert.deepEqual(await b.evaluate(`[rallyStatus.hidden,
      document.querySelector('#falling-empty').hidden, document.querySelector('#active-empty').hidden]`), [false, false, false]);
    await b.press('KeyP');
    await until(b, 'game.phase === "paused" && !document.pointerLockElement');
    await b.click('#help-open');
    const frozen = await b.evaluate('JSON.stringify(game)');
    await b.click('#guide-nav button:nth-child(2)');
    assert.equal(await b.evaluate('document.activeElement.textContent'), 'Bricks & movement');
    await shot(b, 'paused-help-modern');
    await b.press('KeyC');
    await b.press('KeyM');
    await b.click('#help-dialog [autofocus]');
    assert.equal(await active(b), 'help-open');
    assert.deepEqual(await b.evaluate('[JSON.stringify(game), capture, sound.enabled]'), [frozen, 'free', true]);
    await b.press('KeyP');
    await until(b, 'game.phase === "playing" && !document.pointerLockElement');

    const reload = async () => {
      await b.evaluate('window.beforeReload = true');
      await b.send('Page.reload');
      await until(b, `!window.beforeReload && performance.getEntriesByType('navigation')[0]?.type === 'reload'
        && document.readyState === 'complete'`);
    };
    await reload();
    records.refreshed = await selected();
    assert.deepEqual(records.refreshed, [['modern', 'arcade'], 'modern', 'arcade', 'ready', null]);
    assert.deepEqual(await b.evaluate(`[document.querySelector('#options-current').textContent,
      display.art === MODERN, sound.cues === MODERN_CUES, game.level, game.lives, game.score]`),
      ['Modern / Arcade', true, true, 0, 3, 0]);
    await shot(b, 'options-after-refresh');
    records.reloads = [];
    for (const style of looks) {
      await b.chooseOptions({ style });
      await b.press('Space');
      await until(b, 'game.phase === "playing" && game.ball.vy !== 0');
      await reload();
      const next = await selected();
      assert.deepEqual(next, [[style, 'arcade'], style, 'arcade', 'ready', null]);
      assert.ok(await b.evaluate(`game.level === 0 && game.lives === 3 && game.score === 0 &&
        game.ball.vy === 0 && display.art === styles['${style}'].art && sound.cues === styles['${style}'].cues`));
      records.reloads.push(next);
    }
    for (const raw of ['bad data', '{"style":"modern","mode":"unknown"}']) {
      await b.evaluate(`localStorage.setItem(OPTIONS_KEY, ${JSON.stringify(raw)})`);
      await reload();
      assert.deepEqual(await selected(), [['retro', 'relaxed'], 'retro', 'relaxed', 'ready', null]);
      assert.match(await b.evaluate('optionsStorageStatus.textContent'), /invalid/);
      assert.equal(await b.evaluate('localStorage.getItem(OPTIONS_KEY)'), raw);
    }
    await b.chooseOptions({ mode: 'arcade' });
    assert.equal(await b.evaluate('optionsStorageStatus.textContent'), '');
    await reload();
    records.recoveredOptions = await selected();
    assert.deepEqual(records.recoveredOptions, [['retro', 'arcade'], 'retro', 'arcade', 'ready', null]);
    checked(b);
    records.browser = b.product;
  });

  for (const style of looks) for (const mode of ['relaxed', 'arcade']) await withChrome(async b => {
    const capture = name => shot(b, `${style}-${mode}-${name}`);
    const reduced = (looks.indexOf(style) % 2 === 1) === (mode === 'relaxed');
    await b.send('Emulation.setEmulatedMedia', { features: [
      { name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }
    ] });
    await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `
      let currentTime = 0;
      const frames = new Map();
      let nextFrame = 0;
      window.requestAnimationFrame = cb => { frames.set(++nextFrame, cb); return nextFrame; };
      window.cancelAnimationFrame = id => frames.delete(id);
      window.step = (n = 1) => {
        for (let i = 0; i < n; i++) {
          currentTime += 20;
          const due = [...frames.keys()];
          for (const id of due) {
            const cb = frames.get(id);
            frames.delete(id);
            cb?.(currentTime);
          }
        }
      };`
    });
    await b.resize(1440, 900);
    await b.open();
    await b.chooseOptions({ style, mode });
    await b.press('KeyM');
    const initial = await b.rect('#board');
    await b.press('Space');
    await b.evaluate(`window.observed = []; {
      const cue = game.cue;
      game.cue = (name, item) => { observed.push([name, item?.type]); cue(name, item); };
      Object.assign(game.ball, { x: 320, y: 405, vx: 0, vy: 0 });
      window.catchDrop = type => { game.spawn(game.x, PADDLE_Y, type); game.moveDrops(.001); updatePanel(); };
      catchDrop('wide'); catchDrop('pierce'); catchDrop('fireball');
      display.draw(game, 0, 0);
    }`);
    const snapshot = () => b.evaluate(`(() => {
      const list = (id, describe) => Object.fromEntries([...document.querySelectorAll(id + ' li:not([hidden])')]
        .map(row => [row.dataset.effect, [describe(row.lastChild), row.classList.contains('hazard')]]));
      const bars = bar => {
        if (bar.textContent || !bar.matches('.effect-bar')) throw Error('Expected a visual-only bar');
        return bar.classList.contains('charges') ? [...bar.children].map(i => i.classList.contains('filled')) :
          Number(bar.style.getPropertyValue('--remaining'));
      };
      return { falling: list('#falling-list', node => node.textContent), active: list('#active-list', bars),
        drops: game.drops.map(d => d.type),
        timers: {...game.timers}, charges: game.explosiveCharges, lives: game.lives,
        count: Number(document.querySelector('#falling-count').textContent), events: observed.slice(), hidden: rallyStatus.hidden };
    })()`);
    const replacedPierce = await snapshot();
    assert.deepEqual(replacedPierce.active, { wide: [1, false], fireball: [1, false] });
    await b.resize(800, 600);
    await capture('matched-baseline-replacement');
    await b.resize(1440, 900);
    await b.evaluate(`catchDrop('shield'); catchDrop('courier'); catchDrop('explosive');
      for (const [x, y, type] of [[410,300,'shrink'],[110,180,'shrink'],[140,240,'accelerate'],
        [165,170,'discharge'],[190,270,'fireball'],[245,320,'shield'],[390,180,'life'],
        [520,205,'pierce'],[480,410,'slow'],[545,215,'wide']]) game.spawn(x,y,type);
      step(2);`);
    const busy = await snapshot();
    assert.equal(busy.count, busy.drops.length);
    assert.equal(Object.keys(busy.falling).length, 9);
    assert.deepEqual(busy.falling.shrink, ['x2', true]);
    assert.deepEqual(Object.keys(busy.active).sort(), ['courier', 'explosive', 'shield', 'wide']);
    assert.deepEqual(busy.active.explosive, [[true, true], false]);
    assert.ok(busy.falling.pierce && busy.falling.fireball && busy.falling.wide);
    assert.equal(busy.active.wide[0], busy.timers.wide / 12);
    assert.ok(busy.active.wide[0] < 1);
    assert.deepEqual(await b.rect('#board'), initial);
    const hudIcon = await b.evaluate('document.querySelector("#falling-list [data-effect=shrink] canvas").toDataURL()');
    const identity = await b.evaluate(`(() => {
      const drop = game.drops[0];
      const origin = [drop.x - 20, Math.round(drop.y) - 14];
      const pixels = display.ctx.getImageData(...origin, 40, 28).data;
      const sample = document.createElement('canvas'); sample.width = 40; sample.height = 28;
      const ctx = sample.getContext('2d');
      display.art.drawPickup(ctx, drop.type, drop.x - origin[0], drop.y - origin[1]);
      const expected = ctx.getImageData(0,0,40,28).data;
      return pixels.reduce((sum,p,i) => sum + (p !== expected[i]), 0);
    })()`);
    assert.ok(identity < 220, `Live artwork differs from its same-position sprite (${identity} channel bytes)`);
    await capture('1440x900-busy');
    await b.resize(800, 600);
    await capture('800x600-busy');
    await b.resize(390, 760);
    const compact = await b.rect('#board');
    const geometry = await b.evaluate(`({
      court: arena.getBoundingClientRect().bottom, hud: rallyStatus.getBoundingClientRect().top,
      entries: [...document.querySelectorAll('#rally-status ul')].map(list => [list.clientHeight, list.scrollHeight]),
      overflow: document.documentElement.scrollWidth > innerWidth
    })`);
    assert.ok(!geometry.overflow && geometry.hud > geometry.court && geometry.entries.every(([h, scroll]) => h && scroll >= h));
    await capture('390x760-busy');
    const fallingList = await b.rect('#falling-list');
    await b.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: fallingList.x + 10,
      y: fallingList.y + 10, deltaX: 0, deltaY: 520 });
    await until(b, 'document.querySelector("#falling-list").scrollTop > 0');
    assert.deepEqual(await b.rect('#board'), compact);
    await capture('390x760-scrolled');

    // Force contact and miss positions; the real engine still processes the drops/timers.
    await b.evaluate(`game.drops.push({ x: game.x, y: 578, type: 'life' });
      game.drops.push({ x: 30, y: SIZE + DROP_H, type: 'discharge' });
      game.drops.push({ x: game.x, y: 578, type: 'shrink' }); step(2);`);
    const contacts = await snapshot();
    assert.equal(contacts.lives, busy.lives + 1);
    assert.deepEqual(contacts.events.slice(-2), [['hazard', 'shrink'], ['catch', 'life']]);
    assert.equal(contacts.count, busy.count);
    assert.equal(contacts.active.shrink[1], true);
    assert.ok(contacts.active.shrink[0] > .99);
    assert.ok(!contacts.active.wide && !contacts.active.life && !contacts.active.discharge);
    await b.evaluate(`{
      const targets = [];
      for (const brick of game.bricks) {
        if (brick.type === 'ordinary' && !brick.power && !brick.fuse &&
          targets.every(b => Math.abs(b.x - brick.x) > 60 || Math.abs(b.y - brick.y) > 40)) targets.push(brick);
        if (targets.length === 4) break;
      }
      if (targets.length !== 4) throw Error('Expected four isolated impact targets');
      game.bricks = targets;
      window.hitFixtureBrick = () => {
        const brick = game.bricks[0];
        Object.assign(game.ball, { x: brick.x + BRICK_W/2, y: brick.y + BRICK_H + RADIUS - .5, vx: 0, vy: -30 });
        game.hitBricks();
        Object.assign(game.ball, { x: 320, y: 470, vx: 0, vy: 0 });
      };
      hitFixtureBrick();
      step();
    }`);
    const firstImpact = await snapshot();
    assert.deepEqual(firstImpact.active.explosive, [[true, false], false]);
    await capture('one-charge');
    await b.press('KeyP');
    const paused = await snapshot();
    await b.evaluate('step(100)');
    assert.deepEqual(await snapshot(), paused);
    assert.equal(paused.hidden, false);
    await capture('paused-bars');
    await b.press('KeyP');
    await b.evaluate(`catchDrop('explosive');`);
    const refill = await snapshot();
    assert.deepEqual(refill.active.explosive, [[true, true], false]);
    await b.evaluate(`hitFixtureBrick(); hitFixtureBrick(); game.timers.shrink = .05; step(6);`);
    const spent = await snapshot();
    assert.ok(!spent.active.explosive && !spent.active.shrink && !spent.active.wide &&
      !spent.active.fireball && !spent.active.pierce && spent.active.blast, JSON.stringify(spent));
    assert.deepEqual(await b.rect('#board'), compact);
    await capture('390x760-after');
    await b.press('KeyP');
    assert.equal((await snapshot()).hidden, false);
    await b.click('#help-open');
    await b.evaluate('step()');
    const illustrated = await b.evaluate(`(() => {
      const ctx = guideScenes.get('shrink').getContext('2d');
      const icon = document.createElement('canvas'); icon.width = 40; icon.height = 28;
      icon.getContext('2d').putImageData(ctx.getImageData(5,7,40,28),0,0);
      return icon.toDataURL();
    })()`);
    assert.equal(illustrated, hudIcon, 'Guide and falling row must use identical pickup art');
    await b.evaluate(`guideScenes.get('shrink').scrollIntoView({block:'center'}); step();`);
    await capture('390x760-help-hazards');
    await b.evaluate(`guideScenes.get('readouts').scrollIntoView({block:'center'}); step();`);
    await capture('390x760-help-bars');
    const coverage = await b.evaluate(`Object.fromEntries([...guideScenes].map(([id, canvas]) => [
      id, canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data.some((value, i) => i % 4 === 3 && value > 0)]))`);
    assert.ok(Object.values(coverage).every(Boolean));
    await b.resize(1440, 900);
    await b.evaluate(`guideScenes.get('horizontal').scrollIntoView({block:'center'}); step(4);`);
    const movement = () => b.evaluate(`guideScenes.get('horizontal').toDataURL()`);
    const first = await movement();
    await capture('help-motion-start');
    await b.evaluate('step(24)');
    assert.equal((await movement()) !== first, !reduced);
    await capture('help-motion-end');
    await b.press('Escape');
    await b.click('#restart');
    await b.click('#confirm-restart');
    assert.ok(await b.evaluate(`game.phase === 'ready' && rallyStatus.hidden && !game.drops.length &&
      !document.querySelectorAll('#rally-status li:not([hidden])').length`));
    checked(b);
    records.busy.push({ style, mode, reduced, geometry, replacedPierce, busy, contacts, firstImpact, paused, refill, spent,
      coverage, liveToHudDifferentChannels: identity });
  });

  const profile = mkdtempSync(join(process.cwd(), '.playtest-player-'));
  const rankState = b => b.evaluate('readRankings(localScores)');
  const scores = b => b.evaluate(`{ const list = document.querySelector('#ranking-list');
    var rows = [...list.children].map(n => [n.firstChild.textContent, n.lastChild.textContent]); } rows`);
  async function loseCampaign(b) {
    const board = await b.rect('#board');
    for (let i = 0; i < 3; i++) {
      await b.moveMouse(board.x + board.width / 2, board.y + board.height * .8);
      await until(b, 'game.phase === "ready" && Math.abs(game.x - SIZE / 2) < 1');
      await b.press('Space');
      await b.moveMouse(board.x + 1, board.y + board.height * .8);
      await until(b, i === 2 ? 'game.finished' : 'game.phase === "ready" && game.reason === "miss"');
    }
  }
  try {
    await withChrome(async b => {
      await b.resize(1440, 900);
      await b.open();
      await b.click('#options-open');
      await b.click('#player-name');
      const before = await b.evaluate('JSON.stringify(game)');
      for (const code of ['KeyP', 'KeyM', 'Space', 'KeyX', 'KeyC', 'KeyL', 'Digit2', 'ArrowLeft', 'ArrowRight']) {
        await b.press(code);
      }
      await b.send('Input.insertText', { text: 'Fixture Ace' });
      assert.deepEqual(await b.evaluate('[JSON.stringify(game), sound.enabled, playerName.value.includes("Fixture Ace")]'),
        [before, true, true]);
      await b.evaluate('playerName.select()');
      await b.send('Input.insertText', { text: 'Fixture <Ace>' });
      assert.deepEqual(await b.evaluate('[currentUser.textContent, currentUser.childElementCount]'), ['Fixture <Ace>', 0]);
      await shot(b, 'user-name-entry');
      await b.click('#options-dialog [autofocus]');
      await loseCampaign(b);
      assert.match(await b.evaluate('scoreResult.textContent'), /Score saved locally/);
      assert.equal(await b.evaluate('currentUser.textContent'), 'Fixture <Ace>');
      const earned = await b.evaluate('game.score');
      await b.click('#scores-open');
      assert.deepEqual(await scores(b), [['Fixture <Ace>', earned.toLocaleString()]]);
      await shot(b, 'scores-before-reopen');
      await b.press('Escape');
      await b.press('Escape');
      await b.evaluate('updatePanel()');
      assert.equal((await rankState(b)).rankings.relaxed.length, 1);
      await b.click('#action');
      await b.chooseOptions({ style: 'modern' });
      await b.click('#options-open');
      await b.click('#player-name');
      await b.evaluate('playerName.select()');
      await b.press('Backspace');
      assert.deepEqual(await b.evaluate('[playerName.value, currentUser.textContent]'), ['', 'Anonymous']);
      await b.click('#options-dialog [autofocus]');
      await loseCampaign(b);
      await b.click('#scores-open');
      assert.deepEqual((await scores(b)).map(([name]) => name).sort(), ['Anonymous', 'Fixture <Ace>']);
      await b.press('Escape');
      await b.click('#action');
      await b.chooseOptions({ mode: 'arcade' });
      await b.click('#options-open');
      await b.click('#player-name');
      await b.send('Input.insertText', { text: 'Renamed' });
      await b.click('#options-dialog [autofocus]');
      await loseCampaign(b);
      const saved = (await rankState(b)).rankings;
      assert.deepEqual(saved.arcade.map(row => row.name), ['Renamed']);
      assert.equal(saved.relaxed.length, 2);
      records.scores.push({ beforeClose: saved, launch: 'Trusted input, actual campaign losses; no game state injected' });
      checked(b);
    }, { profile });
    await withChrome(async b => {
      await b.open();
      assert.deepEqual(await b.evaluate('[playerName.value, currentUser.textContent]'), ['Renamed', 'Renamed']);
      records.reopenedOptions = await b.evaluate('[document.body.dataset.look, game.mode]');
      assert.deepEqual(records.reopenedOptions, ['modern', 'arcade']);
      await b.click('#scores-open');
      const reopened = (await rankState(b)).rankings;
      assert.deepEqual(reopened, records.scores[0].beforeClose);
      assert.equal(await b.evaluate('scoreMode.value'), 'arcade');
      assert.deepEqual((await scores(b)).map(([name]) => name), ['Renamed']);
      await shot(b, 'scores-after-reopen-arcade');
      await b.click('#ranking-mode');
      await b.press('ArrowUp');
      await b.press('Enter');
      assert.deepEqual((await scores(b)).map(([name]) => name).sort(), ['Anonymous', 'Fixture <Ace>']);
      await shot(b, 'scores-after-reopen-relaxed');
      await b.click('#scores-dialog [autofocus]');
      if (entry === 'develop') {
        await b.press('Digit1');
        await b.evaluate(`game.finish('loss', game.rallyEnd()); updatePanel()`);
        assert.match(await b.evaluate('scoreResult.textContent'), /previews do not enter/);
        await b.click('#action');
        await pickLab(b, 'wide');
        await b.evaluate(`game.finish('loss', game.rallyEnd()); updatePanel()`);
        assert.equal(await b.evaluate('scoreResult.textContent'), '');
        records.scores.push({ reopened, excludedPreview: 'Digit1', excludedLab: 'wide' });
      } else {
        assert.equal(await b.evaluate('document.querySelector("#lab-toggle, #lab-panel")'), null);
        records.scores.push({ reopened });
      }
      assert.deepEqual((await rankState(b)).rankings, reopened);
      checked(b);
    }, { profile });
    records.reopens = [];
    for (const [style, mode] of [['retro', 'relaxed'], ['realistic', 'relaxed'], ['tech-noir', 'arcade']]) {
      await withChrome(async b => {
        await b.open();
        await b.chooseOptions({ style, mode });
        assert.deepEqual(await b.evaluate(`JSON.parse(localStorage.getItem('brickwave.options.v1'))`), { style, mode });
        await b.press('Space');
        await until(b, 'game.phase === "playing" && game.score > 0');
        checked(b);
      }, { profile });
      await withChrome(async b => {
        await b.open();
        const fresh = await b.evaluate(`[document.body.dataset.look, game.mode, playerName.value, currentUser.textContent,
          game.phase, game.level, game.lives, game.score, game.ball.vy, document.pointerLockElement]`);
        assert.deepEqual(fresh, [style, mode, 'Renamed', 'Renamed', 'ready', 0, 3, 0, 0, null]);
        const choice = await b.evaluate(`({
          saved: JSON.parse(localStorage.getItem('brickwave.options.v1')),
          selected: [...document.querySelectorAll('[data-style][aria-pressed=true]')].map(n => n.textContent),
          label: document.querySelector('#options-current').textContent
        })`);
        assert.deepEqual(choice, { saved: { style, mode }, selected: [labels[style]],
          label: `${labels[style]} / ${mode === 'arcade' ? 'Arcade' : 'Relaxed'}` });
        assert.ok(await b.evaluate(`display.art === styles['${style}'].art && display.motion === styles['${style}'].motion &&
          sound.cues === styles['${style}'].cues`));
        await b.click('#scores-open');
        const rows = await scores(b);
        const saved = records.scores[0].beforeClose;
        assert.deepEqual((await rankState(b)).rankings, saved);
        assert.deepEqual(rows, saved[mode].map(r => [r.name || 'Anonymous', r.score.toLocaleString()]));
        records.reopens.push({ fresh, choice, rows });
        checked(b);
      }, { profile });
    }
    // A different file: URL may or may not share storage, depending on the browser.
    if (!process.env.BRICKWAVE_GAME_DIR) await withChrome(async b => {
      const other = entry === 'core' ? 'develop' : 'core';
      await b.open(join(import.meta.dirname, '..', '..', 'app', other, 'index.html'));
      records.otherFile = { entry: other, preferences: await b.evaluate('[document.body.dataset.look, game.mode, playerName.value]'),
        scores: await rankState(b) };
      assert.deepEqual(await b.evaluate('[navigator.onLine, game.phase, game.score]'), [false, 'ready', 0]);
      checked(b);
    }, { profile });
  } finally {
    rmSync(profile, { recursive: true, maxRetries: 6, retryDelay: 150 });
  }

  for (const [kind, pattern] of [
    ['unavailable', /storage is unavailable/], ['invalid', /data is invalid/], ['write', /Could not save/]
  ]) await withChrome(async b => {
    const injection = {
      unavailable: `Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Denied', 'SecurityError'); } });`,
      invalid: `localStorage.setItem('brickwave.scores.v1', 'bad data');`,
      write: `Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); };`
    };
    await b.send('Page.addScriptToEvaluateOnNewDocument', { source: injection[kind] });
    await b.open();
    await b.click('#options-open');
    await b.click('[data-mode="arcade"]');
    const optionsStatus = await b.evaluate('optionsStorageStatus.textContent');
    assert.equal(await b.evaluate('game.mode'), 'arcade');
    if (kind === 'invalid') assert.equal(optionsStatus, '');
    else assert.match(optionsStatus, /only apply while this file is open/);
    await b.click('#player-name');
    await b.send('Input.insertText', { text: 'Temporary Name' });
    const [name, nameStatus] = await b.evaluate('[currentUser.textContent, nameStorageStatus.textContent]');
    assert.equal(name, 'Temporary Name');
    if (kind === 'invalid') assert.equal(nameStatus, '');
    else assert.match(nameStatus, /only apply while this file is open/);
    await b.click('#options-dialog [autofocus]');
    await b.press('Space');
    await until(b, 'game.phase === "playing" && game.ball.y < PADDLE_Y - 20');
    await b.evaluate(`game.finish('loss', game.rallyEnd()); updatePanel()`);
    const result = await b.evaluate('scoreResult.textContent');
    assert.match(result, pattern);
    await shot(b, `score-failure-${kind}`);
    if (kind !== 'unavailable') assert.equal(await b.evaluate('localStorage.getItem(SCORE_KEY)'), kind === 'invalid' ? 'bad data' : null);
    await b.click('#action');
    await b.press('Space');
    assert.equal(await phase(b), 'playing');
    records.failures.push({ kind, result, nameStatus, optionsStatus, restarted: true });
    checked(b);
  });
  console.log('Player menus, saved options on refresh/reopen, illustrated guide, staged readouts, real scores and simulated storage failures passed.');
} finally {
  save('player', records);
}
