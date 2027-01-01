import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { entry, looks, withChrome } from './chrome.mjs';
import { landing } from './pilot.mjs';

const [directory, style = 'retro'] = process.argv.slice(2);
assert.ok(directory && looks.includes(style), `Usage: node tests\\browser\\mouse.mjs output-directory [${looks.join('|')}]`);
mkdirSync(directory, { recursive: true });

function observe() {
  const log = window.mouseLog = { phases: [game.phase], events: [] };
  new MutationObserver(() => {
    if (log.phases.at(-1) !== game.phase) log.phases.push(game.phase);
  }).observe(arena, { attributes: true, attributeFilter: ['data-phase'] });
  for (const type of ['mousemove', 'mouseup', 'click', 'keydown', 'keyup', 'pointerout',
    'pointerlockchange', 'pointerlockerror', 'blur', 'focus', 'visibilitychange']) {
    addEventListener(type, e => {
      if (type === 'pointerout' && e.relatedTarget) return;
      if ((type === 'blur' || type === 'focus') && e.target !== window) return;
      log.events.push({
        ms: Math.round(performance.now()), type, trusted: e.isTrusted, code: e.code,
        client: e.clientX === undefined ? undefined : [e.clientX, e.clientY],
        delta: type === 'mousemove' ? [e.movementX, e.movementY] : undefined,
        buttons: e.buttons, lock: document.pointerLockElement?.id ?? null, x: game.x
      });
    }, true);
  }
  return [location.protocol, navigator.onLine, innerWidth, innerHeight];
}

function snapshot() {
  return {
    ms: Math.round(performance.now()), phase: game.phase, lives: game.lives, x: game.x, ball: game.ball,
    capture, lock: document.pointerLockElement?.id ?? null, focus: document.hasFocus(), hidden: document.hidden
  };
}

function scenario(name, exercise, simulation = null) {
  test(name, () => withChrome(async browser => {
    const { product, resize, open, evaluate, send, requests, errors } = browser;
    if (simulation) {
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${simulate})('${simulation}')` });
    }
    await resize(800, 600);
    await open();
    await browser.chooseOptions({ style });
    const page = await evaluate(`(${observe})()`);
    const record = { entry, product, page, style, requests, errors, simulation, samples: [], passed: false };
    async function check(label, phase, locked, match = () => true) {
      const end = Date.now() + 5500;
      let s;
      do {
        await wait(20);
        s = await evaluate(`(${snapshot})()`);
        // Chrome can expose the element before dispatching the grant event to the game.
        if (s.phase === phase && s.lock === (locked ? 'arena' : null) &&
            (!locked || s.capture === 'locked') && match(s)) break;
      } while (Date.now() < end);
      record.samples.push({ label, ...s });
      assert.deepEqual([s.phase, s.lock], [phase, locked ? 'arena' : null], label);
      if (locked) assert.equal(s.capture, 'locked', label);
      assert.ok(match(s), label);
      return s;
    }
    try {
      assert.deepEqual(page, ['file:', false, 800, 600]);
      assert.equal(await evaluate('document.body.dataset.look'), style);
      await check('no automatic capture', 'ready', false);
      await exercise({ ...browser, check });
      assert.ok(requests.every(url => url.startsWith('file:')));
      assert.deepEqual(errors, []);
      const input = await evaluate('mouseLog.events.filter(e => /^(mouse|key|click)/.test(e.type))');
      assert.ok(input.length && input.every(e => e.trusted));
      record.passed = true;
    } finally {
      Object.assign(record, await evaluate('mouseLog'));
      writeFileSync(join(directory, `${name}.json`), JSON.stringify(record, null, 2) + '\n');
    }
  }));
}

async function miss({ check, moveBy }, lives) {
  const s = await check('descending', 'playing', true, s => s.ball.vy > 0 && s.ball.y > 275);
  await moveBy(landing(s.ball) < 320 ? 1200 : -1200);
  return check(`miss: ${lives} left`, lives ? 'ready' : 'lost', lives > 0, s => s.lives === lives);
}

scenario('limits', async browser => {
  const { check, rect, click, moveMouse, moveBy, key, press, evaluate, resize, screenshot } = browser;
  const scale = 640 / (await rect('#arena')).width;
  await click('#action');
  await check('mouse launch after button-up', 'playing', true);
  for (const [x, y, limit, dx] of [[1710, 1100, 584, -4], [-400, -400, 56, 4]]) {
    await moveMouse(x, y);
    await check(`beyond viewport: ${x},${y}`, 'playing', true, s => s.x === limit);
    await moveBy(dx, 20);
    await check(`first reverse: ${dx}`, 'playing', true, s => Math.abs(s.x - limit - dx * scale) < .01);
  }
  await key('ArrowRight', 'keyDown');
  await check('right held', 'playing', true, s => s.x > 125);
  await moveBy(-1200);
  await check('mouse does not fight held key', 'playing', true, s => s.x > 180);
  await key('ArrowRight', 'keyUp');
  const anchor = await check('key up', 'playing', true);
  await moveBy(6);
  await check('first delta after keyboard', 'playing', true, s => Math.abs(s.x - anchor.x - 6 * scale) < .01);
  await moveBy(1800, 1400);
  await check('flick in progress', 'playing', true, s => s.x > anchor.x + 45);
  await moveBy(-10);
  const turn = await evaluate(`mouseLog.events.findLast(e => e.type === 'mousemove').x`);
  assert.ok(turn < 584);
  await check('reverse before reaching limit', 'playing', true, s => Math.abs(s.x - turn + 10 * scale) < .01);
  await miss(browser, 2);
  writeFileSync(join(directory, 'locked-miss.png'), await screenshot());
  await resize(1200, 780);
  const resized = await rect('#arena');
  await moveBy(12);
  await check('resized waiting serve', 'ready', true, s => Math.abs(s.x - 320 - 12 * 640 / resized.width) < .01);
  await click();
  await check('click serves while locked', 'playing', true);
  await miss(browser, 1);
  await press('Space');
  await check('Space serves while locked', 'playing', true);
  await miss(browser, 0);
  await click('#action');
  await check('restart does not capture', 'ready', false, s => s.lives === 3);
  assert.deepEqual(await evaluate(`mouseLog.events.filter(e => e.type === 'pointerlockchange').map(e => e.lock)`), ['arena', null]);
});

scenario('release', async browser => {
  const { check, press, click, evaluate, moveBy } = browser;
  await press('Space');
  const start = await check('keyboard launch', 'playing', false, s => s.ball.y < 540);
  await click('#arena');
  const grabbed = await check('court click captures without serving again', 'playing', true);
  assert.ok(grabbed.ball.y < start.ball.y);
  await press('Escape');
  const paused = await check('Esc', 'paused', false);
  await press('Escape');
  await wait(100);
  assert.deepEqual((await check('Esc again', 'paused', false)).ball, paused.ball);
  await click('#action');
  await check('mouse resume', 'playing', true);
  await press('KeyP');
  const stopped = await check('P releases', 'paused', false);
  await press('Escape');
  assert.deepEqual((await check('Esc after P', 'paused', false)).ball, stopped.ball);
  await press('KeyP');
  await check('keyboard resume', 'playing', false);
  await click('#arena');
  await check('recapture', 'playing', true);
  await evaluate('document.exitPointerLock()');
  await check('unexpected native exit', 'paused', false);
  await click('#pause');
  await check('toolbar mouse resume', 'playing', true);
  assert.deepEqual(await evaluate('mouseLog.phases'), ['ready', 'playing', 'paused', 'playing', 'paused', 'playing', 'paused', 'playing']);
  await miss(browser, 2);
  await moveBy(-60);
  const waiting = await check('aim while waiting', 'ready', true, s => s.x < 230);
  await press('Escape');
  await wait(100);
  assert.deepEqual((await check('Esc between rallies', 'ready', false)).ball, waiting.ball);
  await click('#action');
  const next = await miss(browser, 1);
  await evaluate('document.exitPointerLock()');
  assert.deepEqual((await check('unexpected exit between rallies', 'ready', false)).ball, next.ball);
});

scenario('focus', async browser => {
  const { click, key, press, send, check } = browser;
  const { windowId } = await send('Browser.getWindowForTarget');
  await click('#action');
  await key('ArrowLeft', 'keyDown');
  await check('left held', 'playing', true, s => s.x < 260);
  await send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'minimized' } });
  const away = await check('minimize with key held', 'paused', false, s => !s.focus && s.hidden);
  await send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
  const back = await check('restore', 'paused', false, s => s.focus && !s.hidden);
  assert.deepEqual(back.ball, away.ball);
  await press('Space');
  await wait(100);
  assert.equal((await check('resume without keyup', 'playing', false)).x, away.x);
  await key('ArrowLeft', 'keyUp');
  await click('#arena');
  const ready = await miss(browser, 2);
  const { targetInfo } = await send('Target.getTargetInfo');
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  await send('Target.activateTarget', { targetId });
  await check('other tab between rallies', 'ready', false, s => !s.focus && s.hidden);
  await send('Target.activateTarget', { targetId: targetInfo.targetId });
  await send('Target.closeTarget', { targetId });
  await wait(100);
  assert.deepEqual((await check('return to serve', 'ready', false, s => s.focus)).ball, ready.ball);
  await click('#action');
  const next = await miss(browser, 1);
  await press('KeyP');
  assert.deepEqual((await check('P between rallies', 'ready', false)).ball, next.ball);
});

scenario('handoff', async ({ press, key, moveMouse, check, resize }) => {
  await press('Space');
  await key('ArrowLeft', 'keyDown');
  await check('left limit', 'playing', false, s => s.x === 56);
  await key('ArrowLeft', 'keyUp');
  await moveMouse(565, 300);
  await wait(85);
  assert.equal((await check('anchor at 565', 'playing', false)).x, 56);
  await moveMouse(595, 300);
  await check('next +30', 'playing', false, s => Math.abs(s.x - 103.06) < .01);
  await moveMouse(798, 300);
  await check('right edge of window', 'playing', false, s => s.x === 584);
  await moveMouse(765, 300);
  await resize(1440, 900);
  await moveMouse(1438, 300);
  await check('right edge after resize', 'playing', false, s => s.x === 584);
  await press('KeyP');
  await press('KeyP');
  await check('rapid P twice', 'playing', false);
  await key('ArrowRight', 'keyDown');
  await key('ArrowRight', 'keyUp');
  await moveMouse(420, 300);
  await moveMouse(2, 300);
  await check('opposite handoff', 'playing', false, s => s.x === 56);
});

for (const [name, anchor, inward, edge] of [
  ['left-edge', 0, 25, 0], ['right-edge', 799, 774, 799], ['shrink', 735, 688, 699]
]) {
  scenario(`handoff-${name}`, async ({ press, key, moveMouse, check, resize }) => {
    await press('Space');
    const arrow = edge === 0 ? 'ArrowRight' : 'ArrowLeft';
    await key(arrow, 'keyDown');
    await check('steer away', 'playing', false, s => Math.abs(s.x - 320) > 100);
    await key(arrow, 'keyUp');
    const released = await check('key released', 'playing', false);
    await moveMouse(anchor, 300);
    await moveMouse(anchor, 310);
    await wait(70);
    const anchored = await check('vertical movement at anchor', 'playing', false);
    assert.ok(Math.abs(anchored.x - released.x) < .01);
    await moveMouse(inward, 310);
    await check('inward motion', 'playing', false, s => edge === 0 ? s.x > anchored.x : s.x < anchored.x);
    if (name === 'shrink') await resize(700, 600);
    await moveMouse(edge, 310);
    await check('return to window edge', 'playing', false, s => s.focus && s.x === (edge === 0 ? 56 : 584));
  });
}

// Only the following cases substitute the request API. No browser permissions are changed.
function simulate(kind) {
  window.attempts = 0;
  const request = Element.prototype.requestPointerLock;
  if (kind === 'unsupported') {
    delete Element.prototype.requestPointerLock;
    return;
  }
  Element.prototype.requestPointerLock = function () {
    window.attempts++;
    if (kind === 'late') {
      return new Promise((resolve, reject) => {
        window.finish = () => request.call(this).then(resolve, reject);
      });
    }
    if (kind === 'event-only') {
      setTimeout(() => document.dispatchEvent(new Event('pointerlockerror')));
      return;
    }
    return Promise.reject(new DOMException('Simulated refusal', 'NotAllowedError'));
  };
}

for (const kind of ['unsupported', 'denied', 'event-only']) {
  scenario(kind, async ({ check, press, click, moveMouse, evaluate, key, screenshot }) => {
    await click('#action');
    await check('mouse launch', 'playing', false);
    await moveMouse(300, 300);
    await check('absolute steering', 'playing', false, s => s.x < 170);
    await moveMouse(790, 360);
    await check('off court, inside page', 'playing', false, s => s.x === 584);
    if (kind === 'denied') writeFileSync(join(directory, 'fallback.png'), await screenshot());
    await moveMouse(820, 360);
    const paused = await check('window exit without blur', 'paused', false, s => s.focus);
    await moveMouse(400, 300);
    assert.deepEqual((await check('return', 'paused', false)).ball, paused.ball);
    await click('#action');
    await click('#arena');
    await key('ArrowLeft', 'keyDown');
    await check('keyboard takes over', 'playing', false, s => s.x < 290);
    await moveMouse(900, 360);
    await check('exit while using keys', 'playing', false);
    await key('ArrowLeft', 'keyUp');
    await press('KeyP');
    assert.equal(await evaluate('attempts'), kind === 'unsupported' ? 0 : 1);
  }, kind);
}

scenario('late', async ({ click, press, check, evaluate }) => {
  await click('#action');
  await check('request outstanding', 'playing', false);
  await press('KeyP');
  const paused = await check('pause before grant', 'paused', false);
  await evaluate('finish()');
  await wait(100);
  assert.deepEqual((await check('late grant released', 'paused', false)).ball, paused.ball);
  await press('Space');
  await check('keyboard resume', 'playing', false);
  assert.deepEqual(await evaluate(`mouseLog.events.filter(e => e.type === 'pointerlockchange').map(e => e.lock)`), ['arena', null]);
}, 'late');
