import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { entry, looks, withChrome } from './chrome.mjs';
import { center, emulate, mobileMetrics, tap, touch, touchPoint } from './touch-input.mjs';

const [directory, scope] = process.argv.slice(2);
assert.ok(directory && [undefined, 'package'].includes(scope),
  'Usage: node tests\\browser\\touch.mjs new-evidence-directory [package]');
mkdirSync(directory);
const report = { entry, scope: scope ?? 'source', profiles: {}, cases: {} };

async function snapshot(b) {
  return b.evaluate(`document.fonts.ready.then(() => ({
    protocol: location.protocol, online: navigator.onLine,
    viewport: [innerWidth, innerHeight], screen: screen.orientation.type, touches: navigator.maxTouchPoints,
    agent: navigator.userAgent, mobileHint: navigator.userAgentData?.mobile,
    coarse: matchMedia('(any-pointer: coarse)').matches, fine: matchMedia('(any-pointer: fine)').matches,
    phase: game.phase, x: game.x, target, lock: !!document.pointerLockElement,
    mode: document.body.dataset.input ?? null, prompt: document.querySelector('#prompt').innerText,
    court: document.querySelector('#arena').getBoundingClientRect().toJSON(),
    strip: document.querySelector('#touch-steer')?.getBoundingClientRect().toJSON() ?? null
  }))`);
}

async function until(b, expression, message) {
  for (let i = 0; i < 100; i++) {
    if (await b.evaluate(expression)) return;
    await wait(20);
  }
  throw new Error(message ?? `Not reached: ${expression}`);
}

const saveFrame = async (b, name) => writeFileSync(join(directory, `${name}.png`), await b.screenshot());
const playState = b => b.evaluate(`({
  phase: game.phase, level: game.level, reason: game.reason, mode: game.mode, lives: game.lives,
  score: game.score, x: game.x, width: game.width, target, lock: !!document.pointerLockElement,
  held: !!game.ball.held, ball: {...game.ball}, slots: {...game.abilities},
  side: game.sideOpen, gates: game.bricks.filter(b => b.slide).map(b => b.x)
})`);
const resetState = state => [state.level, state.phase, state.score, state.lives];
async function pointAt(b, selector, id = 1, fx = .5, fy = .5) {
  const r = await b.rect(selector);
  return touchPoint(id, { x: r.x + r.width * fx, y: r.y + r.height * fy });
}
async function choose(b, style, mode) {
  await tap(b, '#options-open');
  await tap(b, `[data-style="${style}"]`);
  await tap(b, `[data-mode="${mode}"]`);
  await tap(b, '#options-dialog [autofocus]');
  assert.deepEqual(await b.evaluate(`[
    document.body.dataset.look, game.mode, display.art === styles[${JSON.stringify(style)}].art,
    display.motion === styles[${JSON.stringify(style)}].motion, sound.cues === styles[${JSON.stringify(style)}].cues
  ]`), [style, mode, true, true, true]);
}

// Match CSS, the live canvas presentation and input bounds without resizing a phone into desktop mode.
async function layout(b) {
  return b.evaluate(`document.fonts.ready.then(() => {
    const selectors = ['#board', '#cabinet', '#touch-steer', '#touch-action', '#touch-pause', '#touch-restart',
      '#touch-switchback', '#touch-side-step', '#rally-status', '#options-open', '#help-open', '#scores-open', '#sound',
      '.stats', '#score', '#lives', '.number', '#rally-status section:first-child', '#rally-status section:last-child'];
    const boxes = selectors.map(s => {
      const node = document.querySelector(s);
      const {x, y, width, height} = node.getBoundingClientRect();
      return [s, x, y, width, height];
    });
    const paddle = game.phase === 'ready' ?
      display.ctx.getImageData(game.x - game.width / 2, PADDLE_Y, game.width, PADDLE_H).data : null;
    return { boxes, page: [innerWidth, innerHeight, document.documentElement.scrollWidth,
      document.documentElement.scrollHeight, scrollX, scrollY, visualViewport.scale],
      paddlePaint: paddle && Array.from({ length: PADDLE_H }, (_, row) =>
        Array.from({ length: game.width }, (_, x) => Number(paddle[4 * (row * game.width + x) + 3] >= 128)).join('')) };
  })`);
}
function checkLayout({ boxes, page }) {
  const [width, height, contentWidth, contentHeight, x, y, scale] = page;
  assert.deepEqual([contentWidth, contentHeight, x, y, scale], [width, height, 0, 0, 1]);
  const [, , top, side, tall] = boxes[0];
  assert.equal(side, tall);
  for (const [selector, left, y, w, h] of boxes.slice(2).filter(([, , , w]) => w)) {
    assert.ok(left >= 8 && left + w <= width - 8 && y >= 0 && y + h <= height - 14, `${selector} at ${width}x${height}`);
    if (selector.startsWith('#touch-')) assert.ok(h >= 44 && w >= 44 && y >= top + tall, `${selector}: target or court overlap`);
  }
  const [, cabinet, slider, launch, pause, restart, switchback, step, panels] = boxes;
  const [falling, active] = boxes.slice(-2);
  const bottom = ([, , y, , h]) => y + h;
  const right = ([, x, , w]) => x + w;
  assert.equal(switchback[2], step[2]);
  assert.equal(falling[2], active[2]);
  assert.equal(falling[4], active[4]);
  assert.equal(launch[2], pause[2]);
  assert.equal(launch[2], restart[2]);
  assert.ok(bottom(cabinet) < switchback[2] && bottom(switchback) < panels[2] &&
    bottom(panels) < launch[2] && bottom(launch) < slider[2], 'Board, abilities, panels, actions, then steering');
  assert.ok(right(falling) < active[1] && falling[1] === slider[1] && right(active) === right(slider));
  assert.ok(panels[4] >= 52 && bottom(panels) === bottom(falling), 'Panel row must fill available height');
  assert.equal(bottom(slider), height - 16, 'Steering should sit at the bottom safe margin');
}

function fixedLayout(frame) {
  return [...frame.boxes.slice(0, 9), ...frame.boxes.slice(-2)];
}

async function steerTo(b, want) {
  const from = await playState(b);
  const start = await pointAt(b, '#touch-steer', 1, want > from.x ? .07 : .93);
  const strip = await b.rect('#touch-steer');
  const half = from.width / 2;
  const margin = want === half ? -3 : want === 640 - half ? 3 : 0;
  const dx = (want + margin - from.x) * (strip.width - 2) / 640;
  await touch(b, 'touchStart', start);
  await touch(b, 'touchMove', { ...start, x: start.x + dx });
  await until(b, margin ? `game.atEdge(${Math.sign(margin)})` : `Math.abs(game.x - ${want}) < 2`);
  await touch(b, 'touchEnd');
}

async function moveCases(b) {
  const row = {};
  const original = await playState(b);
  const court = await pointAt(b, '#board', 1, .13, .88);
  await touch(b, 'touchStart', court);
  const moved = await pointAt(b, '#board', 1, .2, .88);
  await touch(b, 'touchMove', moved);
  await wait(180);
  await touch(b, 'touchEnd');
  assert.deepEqual(await playState(b), original, 'Court touch must not steer or serve');
  const start = await pointAt(b, '#touch-steer', 1, .15);
  await touch(b, 'touchStart', start);
  assert.equal((await playState(b)).x, original.x);
  const right = { ...start, x: start.x + 95 };
  await touch(b, 'touchMove', right);
  await until(b, `game.x > ${original.x + 100}`);
  const before = (await playState(b)).x;
  await touch(b, 'touchMove', { ...right, x: right.x - 63 });
  await until(b, `game.x < ${before - 30}`, 'Reversal must start from the visible paddle');
  await touch(b, 'touchEnd');
  const lifted = await playState(b);
  const repositioned = await pointAt(b, '#touch-steer', 1, .8);
  await touch(b, 'touchStart', repositioned);
  await touch(b, 'touchEnd');
  assert.deepEqual(await playState(b), lifted);
  for (const sign of [-1, 1]) {
    const half = lifted.width / 2;
    await steerTo(b, sign < 0 ? half : 640 - half);
    assert.equal(await b.evaluate(`game.atEdge(${sign})`), true);
  }
  await steerTo(b, 320);
  const action = await pointAt(b, '#touch-action');
  await touch(b, 'touchStart', start);
  await touch(b, 'touchMove', action);
  await touch(b, 'touchEnd');
  assert.equal((await playState(b)).phase, 'ready', 'Crossing Launch from the strip must not serve');
  await touch(b, 'touchStart', action);
  await touch(b, 'touchMove', start);
  await touch(b, 'touchMove', action);
  await touch(b, 'touchEnd');
  assert.equal((await playState(b)).phase, 'ready', 'Drag starting on Launch must not activate it');
  await steerTo(b, 320);
  await wait(100);
  row.reversal = [before, lifted.x];
  row.final = await playState(b);
  return row;
}

async function inputRecovery(b) {
  const row = {};
  await tap(b, '#touch-action');
  assert.deepEqual(await b.evaluate('[game.phase, !!document.pointerLockElement]'), ['playing', false]);
  const start = await pointAt(b, '#touch-steer', 1, .4);
  const cancelTap = await pointAt(b, '#touch-pause', 2);
  await touch(b, 'touchStart', start, cancelTap);
  await touch(b, 'touchMove', { ...start, x: start.x + 30 }, cancelTap);
  await touch(b, 'touchCancel');
  // Chrome can acknowledge touchCancel before delivering the DOM pointercancel events.
  await until(b, 'steering === null && target === null && touchTaps.size === 0',
    'Touch cancellation left queued input');
  row.canceled = await playState(b);
  assert.deepEqual([row.canceled.phase, row.canceled.target], ['playing', null]);
  await touch(b, 'touchStart', start);
  await touch(b, 'touchMove', { ...start, x: start.x + 45 });
  const pointerId = await b.evaluate('steering.id');
  await b.evaluate(`steeringStrip.releasePointerCapture(${pointerId})`);
  await touch(b, 'touchMove', { ...start, x: start.x + 55 });
  await until(b, 'steering === null && target === null', 'Lost capture left queued input');
  await touch(b, 'touchEnd');
  await touch(b, 'touchStart', start, cancelTap);
  await b.evaluate(`window.dispatchEvent(new Event('blur'))`);
  await touch(b, 'touchEnd');
  await b.evaluate(`window.dispatchEvent(new Event('focus'))`);
  row.returned = await playState(b);
  assert.deepEqual([row.returned.phase, row.returned.target, row.returned.lock], ['paused', null, false]);
  assert.equal(await b.evaluate('steering === null && !touchTaps.size'), true);
  await wait(120);
  assert.deepEqual((await playState(b)).ball, row.returned.ball);
  await tap(b, '#touch-pause');
  await touch(b, 'touchStart', start);
  // Fixture for the hidden-document branch, distinct from the trusted touch input.
  await b.evaluate(`Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'))`);
  await touch(b, 'touchEnd');
  await b.evaluate(`delete document.hidden; document.dispatchEvent(new Event('visibilitychange'))`);
  assert.deepEqual(await b.evaluate('[game.phase, target, steering, touchTaps.size]'), ['paused', null, null, 0]);
  await tap(b, '#touch-pause');
  await touch(b, 'touchStart', start);
  await b.evaluate(`window.dispatchEvent(new PageTransitionEvent('pagehide'))`);
  await touch(b, 'touchEnd');
  assert.deepEqual(await b.evaluate('[game.phase, target, steering, touchTaps.size]'), ['paused', null, null, 0]);
  await tap(b, '#help-open');
  assert.match(await b.evaluate(`document.querySelector('[data-example="aim"]').textContent`), /bottom strip/);
  assert.match(await b.evaluate(`document.querySelector('[data-example="action"]').textContent`), /Switchback or Side Step/);
  const scrollStart = await pointAt(b, '#guide-scroll', 1, .67, .75);
  await touch(b, 'touchStart', scrollStart);
  await touch(b, 'touchMove', { ...scrollStart, y: scrollStart.y - 160 });
  await touch(b, 'touchEnd');
  await until(b, 'guideScroll.scrollTop > 30', 'Illustrated Help did not scroll on touch');
  row.helpScroll = await b.evaluate('guideScroll.scrollTop');
  await saveFrame(b, 'phone-help');
  await tap(b, '#guide-nav button');
  await tap(b, '#help-dialog [autofocus]');
  assert.equal((await playState(b)).phase, 'paused');
  await tap(b, '#touch-pause');
  assert.equal((await playState(b)).phase, 'playing');
  await tap(b, '#touch-pause');
  await tap(b, '#touch-restart');
  await tap(b, '#restart-dialog [autofocus]');
  assert.equal((await playState(b)).phase, 'paused');
  return row;
}

async function nameAndKeyboard(b) {
  await tap(b, '#options-open');
  await tap(b, '#player-name');
  const before = await playState(b);
  const { width, height } = await b.rect('body');
  await mobileMetrics(b, width, 305, { screenHeight: height });
  await b.send('Input.insertText', { text: 'Thumb Test' });
  for (const key of ['ArrowLeft', 'KeyX', 'KeyC', 'KeyP', 'KeyM', 'Space']) await b.press(key);
  assert.equal(await b.evaluate('document.activeElement.id'), 'player-name');
  assert.equal(await b.evaluate('touchMode'), true, 'OSK-style viewport or keys inside name changed modes');
  assert.deepEqual(await playState(b), before);
  assert.equal(await b.evaluate('sound.enabled'), true);
  await mobileMetrics(b, 390, 720);
  await b.evaluate(`playerName.select()`);
  await b.send('Input.insertText', { text: 'Thumb Test' });
  await tap(b, '#options-dialog [autofocus]');
  assert.equal(await b.evaluate('userName'), 'Thumb Test');
}

async function scoreAndReopen(b) {
  const state = await playState(b);
  assert.equal(state.phase, 'paused');
  const fixed = fixedLayout(await layout(b));
  await tap(b, '#touch-pause');
  const misses = [];
  // Live ball expiry; only the starting approach is set so this does not wait on three rallies.
  for (let i = 0; i < 3; i++) {
    await b.evaluate(`Object.assign(game.ball, { y: SIZE + RADIUS - 1, vx: 0, vy: game.speed })`);
    await until(b, 'game.phase !== "playing"');
    misses.push(await playState(b));
    assert.deepEqual(fixedLayout(await layout(b)), fixed, 'Loss or score result moved a row');
    if (i < 2) await tap(b, '#touch-action');
  }
  assert.deepEqual(misses.map(s => [s.phase, s.lives]), [['ready', 2], ['ready', 1], ['lost', 0]]);
  await tap(b, '#scores-open');
  assert.equal(await b.evaluate('document.querySelector("#ranking-list bdi")?.textContent'), 'Thumb Test');
  assert.equal(await b.evaluate('scoreMode.value'), state.mode);
  await saveFrame(b, 'phone-scores');
  await tap(b, '#scores-dialog [autofocus]');
  await tap(b, '#touch-action');
  assert.deepEqual(resetState(await playState(b)), [0, 'ready', 0, 3]);
  await tap(b, '#touch-action');
  await b.open();
  await tap(b, '#accept-touch');
  assert.deepEqual(await b.evaluate('[document.body.dataset.look, game.mode, userName, game.phase, game.score, game.lives]'),
    ['modern', 'arcade', 'Thumb Test', 'ready', 0, 3]);
  await tap(b, '#scores-open');
  assert.equal(await b.evaluate('document.querySelector("#ranking-list bdi")?.textContent'), 'Thumb Test');
  await tap(b, '#scores-dialog [autofocus]');
  return misses.map(s => [s.phase, s.lives, s.score]);
}

async function stageCrosswinds(b) {
  await b.evaluate(`campaign.restart(); showGame(campaign);
    campaign.cue = ((emit) => (cue, item) => { window.touchCues.push(cue); emit(cue, item); })(present);
    game.action(); game.finish('clear', game.rallyEnd(game.bricks.find(brick => brick.hp))); updatePanel()`);
  assert.deepEqual(resetState(await playState(b)).slice(0, 2), [1, 'ready']);
}

async function fieldReturn(b) {
  await b.evaluate(`Object.assign(game.ball, { x: game.x, y: PADDLE_Y - RADIUS - 2, vx: 0, vy: game.speed })`);
  await until(b, 'game.ball.vy < 0', 'Paddle return fixture did not make real contact');
}

async function crosswinds(b) {
  await stageCrosswinds(b);
  await tap(b, '#touch-action');
  const getAbility = name => b.evaluate(`[
    document.querySelector('#touch-${name} b').textContent, document.querySelector('#touch-${name}').disabled
  ]`);
  assert.deepEqual(await getAbility('switchback'), ['Ready', false]);
  assert.deepEqual(await getAbility('side-step'), ['0/2', true]);
  await saveFrame(b, `crosswinds-${(await playState(b)).mode}`);
  const flight = await playState(b);
  const flip = '#touch-switchback';
  const aim = await pointAt(b, '#touch-steer', 1, .35);
  const count = name => b.evaluate(`touchCues.filter(name => name === ${JSON.stringify(name)}).length`);
  const beforeFlip = await count('flip');
  await tapInParallel(b, await pointAt(b, flip, 2), aim);
  const afterFlip = await playState(b);
  assert.equal(await count('flip'), beforeFlip + 1);
  assert.ok(flight.ball.vx * afterFlip.ball.vx < 0);
  assert.deepEqual(await getAbility('switchback'), ['0/3', true]);
  for (let i = 0; i < 3; i++) await fieldReturn(b);
  await b.evaluate(`Object.assign(game.ball, { x: game.x, y: 400, vx: 100, vy: -game.speed })`);
  await until(b, '!document.querySelector("#touch-switchback").disabled');
  await tap(b, flip);
  assert.equal(await count('flip'), 2, 'Switchback must also work as a one-thumb tap');
  assert.deepEqual(await getAbility('side-step'), ['Open', false]);
  await b.evaluate(`(() => {
    const gate = game.bricks.find(brick => brick.slide);
    Object.assign(game.ball, { x: gate.x + BRICK_W / 2, y: gate.y + BRICK_H + RADIUS, vx: 0, vy: 0 });
  })()`);
  await until(b, 'game.shiftBlocked() && document.querySelector("#touch-side-step").disabled');
  assert.deepEqual(await getAbility('side-step'), ['Wait', true]);
  await b.evaluate(`Object.assign(game.ball, { x: game.x, y: 400, vx: 100, vy: -game.speed })`);
  await until(b, '!document.querySelector("#touch-side-step").disabled');
  const beforeOpen = await playState(b);
  await tap(b, '#touch-side-step');
  const afterOpen = await playState(b);
  assert.equal(afterOpen.side, true);
  assert.notDeepEqual(afterOpen.gates, beforeOpen.gates);
  assert.deepEqual(await getAbility('side-step'), ['0/2', true]);
  await fieldReturn(b);
  await fieldReturn(b);
  assert.deepEqual(await getAbility('side-step'), ['Close', false]);
  await tap(b, '#touch-side-step');
  assert.deepEqual((await playState(b)).gates, beforeOpen.gates);
  assert.equal(await count('slide'), 2);

  await b.evaluate(`game.collect({ type: 'magnet', x: game.x, y: PADDLE_Y })`);
  await b.evaluate(`Object.assign(game.ball, { x: game.x, y: PADDLE_Y - RADIUS - 2, vx: 0, vy: game.speed })`);
  await until(b, '!!game.ball.held');
  await tap(b, '#touch-action');
  assert.equal((await playState(b)).held, false);
  await b.evaluate(`game.collect({ type: 'laser', x: game.x, y: PADDLE_Y })`);
  await tap(b, '#touch-action');
  assert.equal(await count('laser'), 1);
  assert.equal(await b.evaluate('game.shots.length'), 2);
  await tap(b, '#touch-pause');
  await tap(b, '#touch-restart');
  await tap(b, '#confirm-restart');
  assert.deepEqual(resetState(await playState(b)), [0, 'ready', 0, 3]);
  return { flipped: [flight.ball.vx, afterFlip.ball.vx], gates: [beforeOpen.gates, afterOpen.gates],
    cues: await b.evaluate('touchCues.slice()') };
}

async function tapInParallel(b, flipPoint, aimPoint) {
  // In CDP touchEnd requires an empty points array. Release the second contact through
  // an explicit browser PointerEvent fixture while real CDP touch keeps steering active.
  await touch(b, 'touchStart', aimPoint, flipPoint);
  await touch(b, 'touchMove', { ...aimPoint, x: aimPoint.x + 22 }, flipPoint);
  const state = await b.evaluate(`(() => {
    const button = document.querySelector('#touch-switchback');
    const id = [...touchTaps].find(([, tap]) => tap.button === button)?.[0];
    if (id === undefined || steering === null) return null;
    button.dispatchEvent(new PointerEvent('pointerup', {
      pointerId: id, pointerType: 'touch', bubbles: true,
      clientX: ${flipPoint.x}, clientY: ${flipPoint.y}
    }));
    return [steering?.id, target];
  })()`);
  assert.ok(state?.[0] && state[1] !== null, `Two contacts did not coexist: ${state}`);
  await touch(b, 'touchEnd');
}

async function waitForOfflineResources(b) {
  for (let i = 0; i < 100 && b.resources.some(r => !r.finished) && !b.errors.length; i++) await wait(20);
  assert.deepEqual(b.errors, []);
  assert.ok(b.resources.length > 0);
  for (const r of b.resources) assert.ok(r.protocol === 'file:' && r.finished && r.status === 200, `Invalid local load: ${r.path}`);
  return [...new Set(b.resources.map(r => r.path))].sort();
}

async function profileChecks() {
  for (const [name, width, height, handheld, touchCapable, landscape] of [
    ['desktop', 1440, 900, false, false, false],
    ['narrow-desktop', 390, 720, false, false, false],
    ['touchscreen-laptop', 390, 720, false, true, false],
    ['landscape-phone', 720, 390, true, true, true],
    ['compact-phone', 320, 568, true, true, false],
    ['shorter-portrait', 390, 500, true, true, false],
    ['tall-portrait', 390, 844, true, true, false]
  ]) {
    await withChrome(async b => {
      await emulate(b, width, height, { handheld, touch: touchCapable, landscape });
      await b.open();
      const initial = await snapshot(b);
      const offered = ['compact-phone', 'shorter-portrait', 'tall-portrait'].includes(name);
      assert.equal(await b.evaluate('touchOffer.open'), offered, name);
      assert.deepEqual([initial.protocol, initial.online, initial.mode, initial.touches],
        ['file:', false, null, touchCapable ? 5 : 0]);
      assert.deepEqual([initial.strip.width, initial.strip.height], [0, 0]);
      const row = report.profiles[name] = { initial, offered };
      if (offered) {
        await tap(b, '#accept-touch');
        row.compact = await layout(b);
        checkLayout(row.compact);
        await saveFrame(b, name);
        if (name === 'tall-portrait') {
          assert.ok(row.compact.boxes[8][4] > 100, 'Tall viewport remainder goes to the panels');
          await tap(b, '#touch-action');
          await tap(b, '#touch-pause');
          await b.evaluate(`for (const type of Object.keys(POWER_COLORS)) game.spawn(320, 400, type); updatePowers()`);
          assert.deepEqual(fixedLayout(await layout(b)), fixedLayout(row.compact), 'Busy readout moved a row');
          const start = await pointAt(b, '#falling-list', 1, .5, .85);
          await touch(b, 'touchStart', start);
          await touch(b, 'touchMove', { ...start, y: start.y - 60 });
          await touch(b, 'touchEnd');
          await until(b, 'document.querySelector("#falling-list").scrollTop > 10');
          assert.deepEqual(fixedLayout(await layout(b)), fixedLayout(row.compact), 'Scrolling a panel moved controls');
          await saveFrame(b, 'tall-portrait-busy');
        }
      } else if (name === 'narrow-desktop') {
        await b.click('#help-open');
        assert.match(await b.evaluate(`document.querySelector('[data-example="aim"]').textContent`), /Move the mouse/);
        await b.press('Escape');
        await b.click('#action');
        await until(b, 'game.phase === "playing" && document.pointerLockElement === arena');
        await b.press('KeyP');
        await until(b, 'game.phase === "paused" && !document.pointerLockElement');
        row.pause = await playState(b);
      } else if (name === 'touchscreen-laptop') {
        await tap(b, '#options-open');
        await tap(b, '#options-dialog [autofocus]');
        assert.equal(await b.evaluate('touchMode || touchOffer.open'), false);
      }
      await waitForOfflineResources(b);
    });
  }

  for (const name of ['phone-declined', 'phone-plus-keyboard', 'phone-plus-mouse', 'phone-rotation']) {
    await withChrome(async b => {
      if (name === 'phone-plus-mouse') {
        // Chrome's mobile emulation cannot advertise a second pointer. Substitute only the media query
        // result, then separately send browser-generated mouse input with the query absent.
        await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `
          window.testFinePointer = new EventTarget();
          testFinePointer.matches = true;
          const original = window.matchMedia.bind(window);
          window.matchMedia = query => query === '(any-pointer: fine), (any-hover: hover)' ?
            testFinePointer : original(query);
        ` });
      }
      await emulate(b, 390, 720);
      await b.open();
      const row = report.profiles[name] = { initial: await snapshot(b), offered: await b.evaluate('touchOffer.open') };
      if (name === 'phone-declined') {
        await tap(b, '#decline-touch');
        row.declined = await snapshot(b);
        assert.deepEqual([row.declined.mode, row.declined.strip.height], [null, 0]);
        await tap(b, '#options-open');
        await tap(b, '#options-dialog [autofocus]');
        assert.equal(await b.evaluate('touchOffer.open'), false);
      } else if (name === 'phone-plus-keyboard') {
        assert.equal(row.offered, true, 'A keyboard before first use is not detectable');
        await tap(b, '#accept-touch');
        await tap(b, '#touch-action');
        await b.press('Space');
        row.firstKey = await snapshot(b);
        assert.deepEqual([row.firstKey.mode, row.firstKey.phase, row.firstKey.strip.height], [null, 'paused', 0]);
        await b.press('KeyP');
        assert.deepEqual(await b.evaluate('[game.phase, !!document.pointerLockElement]'), ['playing', false]);
      } else if (name === 'phone-plus-mouse') {
        assert.equal(row.offered, false, 'A reported fine pointer must veto the offer');
        await b.evaluate(`testFinePointer.matches = false; testFinePointer.dispatchEvent(new Event('change'))`);
        await tap(b, '#accept-touch');
        await tap(b, '#touch-action');
        await b.moveMouse(row.initial.viewport[0] / 2, 50);
        row.mouseMovement = await snapshot(b);
        assert.deepEqual([row.mouseMovement.mode, row.mouseMovement.phase, row.mouseMovement.strip.height], [null, 'paused', 0]);
        assert.equal(await b.evaluate('externalInputSeen'), true);
      } else {
        await tap(b, '#accept-touch');
        await tap(b, '#touch-action');
        const point = await pointAt(b, '#touch-steer', 1, .33);
        await touch(b, 'touchStart', point);
        await touch(b, 'touchMove', { ...point, x: point.x + 30 });
        await mobileMetrics(b, 720, 390, { landscape: true });
        await until(b, '!touchMode && game.phase === "paused" && target === null');
        await touch(b, 'touchEnd');
        row.rotated = await snapshot(b);
        assert.deepEqual([row.rotated.mode, row.rotated.strip.height], [null, 0]);
        await mobileMetrics(b, 390, 720);
        await until(b, 'touchMode');
        row.returned = await snapshot(b);
        assert.deepEqual([row.returned.mode, row.returned.phase, row.returned.target], ['touch', 'paused', null]);
      }
      await waitForOfflineResources(b);
    });
  }
}

try {
  await withChrome(async b => {
    report.browser = b.product;
    await emulate(b, 390, 720);
    await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      window.inputTrail = [];
      for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'click']) document.addEventListener(type, e => {
        inputTrail.push([type, e.target.id, e.pointerType, e.defaultPrevented, e.detail]);
        if (inputTrail.length > 24) inputTrail.shift();
      });
    })()` });
    await b.open();
    report.profiles.phone = { initial: await snapshot(b), offered: await b.evaluate('!!document.querySelector("#touch-offer[open]")') };
    writeFileSync(join(directory, 'phone-start.png'), await b.screenshot());
    if (!report.profiles.phone.offered) {
      const court = report.profiles.phone.initial.court;
      const point = x => touchPoint(1, { x: court.x + court.width * x, y: court.y + court.height * .88 });
      await touch(b, 'touchStart', point(.13));
      await touch(b, 'touchMove', point(.2));
      await wait(180);
      report.profiles.phone.courtDrag = await snapshot(b);
      writeFileSync(join(directory, 'phone-court-drag.png'), await b.screenshot());
      await touch(b, 'touchEnd');
      report.profiles.phone.courtRelease = await snapshot(b);
      throw new Error('Portrait touch candidate was not offered thumb controls');
    }
    await tap(b, '#accept-touch');
    const active = report.profiles.phone.active = await snapshot(b);
    assert.deepEqual([active.mode, active.phase, active.lock], ['touch', 'ready', false]);
    assert.ok(active.strip.top >= active.court.bottom);
    await saveFrame(b, 'phone-touch');
    try {
      await nameAndKeyboard(b);
      // Staged browser input follows an OSK viewport change, not a real system keyboard.
      await until(b, 'innerHeight === 720 && innerWidth === 390');
      report.movement = await moveCases(b);
      // A relative drag can finish a fraction of a pixel off center. Match the
      // game's exact starting position for the painted-edge comparisons.
      await b.evaluate('campaign.restart(); showGame(campaign)');
      let first;
      for (const style of looks) for (const mode of ['relaxed', 'arcade']) {
        await choose(b, style, mode);
        const row = report.cases[`${style}-${mode}`] = {};
        row.ready = await layout(b);
        checkLayout(row.ready);
        if (first) {
          assert.deepEqual(row.ready.boxes, first.boxes, `${style} ${mode}: shared touch layout`);
          assert.deepEqual(row.ready.page, first.page);
          assert.deepEqual(row.ready.paddlePaint, first.paddlePaint);
        } else first = row.ready;
        await tap(b, '#touch-action');
        const current = await playState(b);
        assert.deepEqual([current.phase, current.mode, current.lock], ['playing', mode, false]);
        row.serve = current.phase;
        row.rally = await layout(b);
        checkLayout(row.rally);
        assert.deepEqual(fixedLayout(row.rally), fixedLayout(row.ready));
        await tap(b, '#touch-pause');
        row.paused = await layout(b);
        checkLayout(row.paused);
        assert.deepEqual(fixedLayout(row.paused), fixedLayout(row.ready));
        if (style === 'retro' && mode === 'relaxed') {
          await tap(b, '#touch-pause');
          report.recovery = await inputRecovery(b);
        }
        if (style === 'modern' && mode === 'arcade') {
          report.misses = await scoreAndReopen(b);
        } else {
          await tap(b, '#touch-restart');
          await tap(b, '#confirm-restart');
        }
        if (mode === 'relaxed') await saveFrame(b, `phone-${style}-ready`);
      }
      for (const mode of ['relaxed', 'arcade']) {
        await choose(b, mode === 'relaxed' ? 'realistic' : 'tech-noir', mode);
        await b.evaluate('window.touchCues = []');
        report.cases[`crosswinds-${mode}`] = await crosswinds(b);
      }
      report.resources = await waitForOfflineResources(b);
    } catch (error) {
      report.interrupted = { state: await snapshot(b), input: await b.evaluate('window.inputTrail'), errors: b.errors };
      await saveFrame(b, 'touch-interrupted');
      throw error;
    }
  });
  if (!scope) await profileChecks();
  console.log(entry, 'offline portrait touch cases:', Object.keys(report.cases).length,
    'device profiles:', Object.keys(report.profiles).length);
} finally {
  writeFileSync(join(directory, 'touch.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
}
