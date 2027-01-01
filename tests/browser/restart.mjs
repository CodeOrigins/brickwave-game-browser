import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { entry, looks, withChrome } from './chrome.mjs';
import { landing } from './pilot.mjs';

const [directory, style = 'retro', mode = 'arcade'] = process.argv.slice(2);
assert.ok(directory && looks.includes(style) && ['relaxed', 'arcade'].includes(mode),
  `Usage: node tests\\browser\\restart.mjs output-directory [${looks.join('|')}] [relaxed|arcade]`);
mkdirSync(directory, { recursive: true });

function snapshot() {
  return {
    phase: game.phase, reason: game.reason, mode: game.mode, style: document.body.dataset.look, board: game.level + 1,
    start: game.startLevel + 1, score: game.score, lives: game.lives, x: game.x, width: game.width,
    ball: game.ball, bricks: game.bricks.length, drops: game.drops.length, timers: game.timers,
    balls: game.balls.length, shots: game.shots.length, portal: game.portal, escaped: game.escaped,
    sparks: display.sparks.length, trail: display.trails.get(game.ball)?.length, sound: sound.enabled,
    keys: [...keys], target, switching, usingMouse, capture, lock: document.pointerLockElement?.id ?? null,
    focused: document.hasFocus(), dialog: restartDialog.open, restart: !restartButton.hidden,
    active: document.activeElement.id
  };
}

await withChrome(async ({ open, resize, evaluate, product, requests, errors, press, key, click, moveBy, screenshot, chooseOptions }) => {
  await resize(800, 600);
  await open();
  const record = { entry, product, requests, errors, samples: [], passed: false };
  const origin = await evaluate('performance.timeOrigin');
  await evaluate(`window.trusted = true;
    window.blurs = 0;
    addEventListener('blur', () => window.blurs++);
    for (const type of ['click', 'keydown', 'keyup', 'pointermove']) {
      addEventListener(type, e => { window.trusted &&= e.isTrusted; }, true);
    }`);

  async function sample(label, match = () => true) {
    const end = Date.now() + 5000;
    let s;
    do {
      await wait(20);
      s = await evaluate(`(${snapshot})()`);
      if (match(s)) break;
    } while (Date.now() < end);
    record.samples.push({ label, ...s });
    assert.ok(s.focused && s.style === style && match(s), label);
    return s;
  }

  async function tabTo(id) {
    for (let i = 0; i < 10; i++) {
      await press('Tab');
      if (await evaluate('document.activeElement.id') === id) return;
    }
    assert.fail(`Tab did not reach ${id}`);
  }

  async function checkReset(label) {
    await wait(120);
    const s = await sample(label);
    assert.deepEqual([s.phase, s.reason, s.board, s.start, s.score, s.lives, s.mode, s.sound],
      ['ready', 'start', 1, 1, 0, 3, mode, false]);
    assert.deepEqual([s.x, s.width, s.ball], [320, 112, { x: 320, y: 570, vx: 0, vy: 0 }]);
    assert.deepEqual([s.balls, s.drops, s.shots, s.portal, s.escaped, s.sparks, s.trail], [1, 0, 0, null, false, 0, 1]);
    assert.deepEqual(s.timers, await evaluate('Object.fromEntries(Object.keys(POWER_TIME).map(k => [k, 0]))'));
    assert.deepEqual([s.keys, s.target, s.switching, s.usingMouse, s.capture, s.lock, s.dialog, s.restart],
      [[], null, false, false, 'free', null, false, false]);
    assert.deepEqual(await evaluate('game.bricks'), await evaluate('makeBricks(0)'));
    assert.equal(await evaluate('performance.timeOrigin'), origin);
  }

  try {
    assert.deepEqual(await evaluate('[location.protocol,navigator.onLine]'), ['file:', false]);
    await chooseOptions({ style, mode });
    await click('#action');
    await sample('captured, scored', s => s.lock === 'arena' && s.score > 0);
    await press('KeyM');
    await press('KeyP');
    const paused = await sample('P releases', s => s.phase === 'paused' && !s.lock && s.restart);
    await click('#restart');
    await sample('restart is not immediate', s => s.dialog && s.phase === 'paused');
    writeFileSync(join(directory, 'confirmation.png'), await screenshot());
    await press('Escape');
    const cancelled = await sample('Esc cancels', s => !s.dialog && s.phase === 'paused');
    assert.deepEqual(cancelled.ball, paused.ball);
    await click('#action');
    const resumed = await sample('resume recaptures', s => s.phase === 'playing' && s.lock === 'arena');
    assert.deepEqual([resumed.score, resumed.bricks, resumed.lives], [paused.score, paused.bricks, paused.lives]);
    await press('Escape');
    await sample('Esc releases', s => !s.lock && s.restart);
    await click('#restart');
    await click('#confirm-restart');
    await checkReset('mouse restart');

    await press('Digit3');
    await press('Space');
    await key('ArrowRight', 'keyDown');
    const keyboardBoard = entry === 'develop' ? 3 : 1;
    await sample(`keyboard, board ${keyboardBoard}`, s => !s.lock && s.board === keyboardBoard && s.x > 550 && s.score > 0);
    await press('KeyP');
    await tabTo('restart');
    await press('Space');
    await sample('keyboard confirmation', s => s.dialog && s.phase === 'paused');
    await tabTo('confirm-restart');
    await press('Space');
    await key('ArrowRight', 'keyDown', { autoRepeat: true });
    await checkReset('keyboard restart with key still held');
    await key('ArrowRight', 'keyUp');

    await click('#action');
    const inbound = await sample('fresh serve', s => s.lock === 'arena' && s.ball.vy > 0 && s.ball.y > 275);
    await moveBy(landing(inbound.ball) < 320 ? 1200 : -1200);
    const miss = await sample('waiting after miss', s => s.reason === 'miss' && s.lock === 'arena' && s.lives === 2);
    await press('KeyP');
    const waiting = await sample('release between serves', s => s.phase === 'ready' && !s.lock && s.restart);
    assert.deepEqual(waiting.ball, miss.ball);
    writeFileSync(join(directory, 'waiting.png'), await screenshot());
    await click('#restart');
    await click('#confirm-restart');
    await checkReset('waiting restart');

    await press('Digit2');
    if (entry === 'develop') {
      await sample('unserved preview', s => s.board === 2 && s.restart);
      await click('#restart');
      await sample('mouse confirmation under abilities', s => s.dialog && s.phase === 'ready' && s.board === 2);
      await press('Escape');
      await sample('cancel preview confirmation', s => !s.dialog && s.phase === 'ready' && s.board === 2);
      if (await evaluate('document.activeElement.id') !== 'restart') await tabTo('restart');
      await press('Space');
      await tabTo('confirm-restart');
      await press('Space');
      await checkReset('preview restart');
    } else await checkReset('number key ignored');
    await press('Space');
    await sample('new keyboard serve', s => s.phase === 'playing' && s.ball.y < 510 && !s.lock);
    record.trusted = await evaluate('window.trusted');
    record.blurs = await evaluate('window.blurs');
    assert.equal(record.blurs, 0);
    assert.ok(record.trusted && requests.every(url => url.startsWith('file:')));
    assert.equal(requests.filter(url => url === 'file:index.html').length, 1);
    assert.deepEqual(errors, []);
    record.passed = true;
    console.log('Restart, cancel, resume, new serves and retained preferences passed');
  } finally {
    writeFileSync(join(directory, 'restart.json'), JSON.stringify(record, null, 2) + '\n');
  }
});
