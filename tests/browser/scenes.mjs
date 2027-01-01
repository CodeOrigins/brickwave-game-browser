import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { entry, looks, withChrome } from './chrome.mjs';

const [directory, style] = process.argv.slice(2);
assert.ok(directory && looks.includes(style), `Usage: node tests\\browser\\scenes.mjs output-directory ${looks.join('|')}`);
mkdirSync(directory, { recursive: true });

// Staged encounters for visual comparison, not a playthrough.
function busy() {
  game.random = () => .99; // Only the three placed pickups in this 005 comparison.
  game.lives = 2;
  function strike(brick) {
    Object.assign(game.ball, { x: brick.x + BRICK_W / 2, y: brick.y + BRICK_H + RADIUS, vy: -game.speed });
    game.hitBricks();
  }
  strike(game.bricks.find(b => b.hp === 2));
  for (const type of ['wide', 'slow', 'pierce']) strike(game.bricks.find(b => b.power === type));
  game.drops[0].y = 386;
  game.drops[1].y = 312;
  game.drops[2].y = PADDLE_Y - DROP_H / 2;
  game.moveDrops(1 / 120);
  game.timers.pierce = 5;
  game.x = 256;
  display.impact('launch');
  game.aim(24);
  Object.assign(game.ball, { x: 362, y: 252 });
  updatePanel();
  for (let i = 1; i <= 16; i++) window.render(i * 1000 / 60);
  return {
    phase: game.phase, ball: game.ball, x: game.x, width: game.width, drops: game.drops,
    score: game.score, lives: game.lives, timers: game.timers, bricks: game.bricks.length,
    armor: game.bricks.filter(b => b.hp === 2).length, sparks: display.sparks.length
  };
}

const browserErrors = [];
for (const [size, width, height] of [['wide', 1440, 900], ['compact', 800, 600], ['narrow', 320, 620]]) {
  await withChrome(async ({ open, product, resize, evaluate, click, press, send, screenshot, errors, requests, chooseOptions, prepareBoard }) => {
    await resize(width, height);
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: 'window.requestAnimationFrame = f => { window.render = f; };'
    });
    await open();
    await chooseOptions({ style });
    await evaluate('document.fonts.ready.then(() => { window.render(0); })');
    const save = (label, data) => writeFileSync(join(directory, `${size}-${label}`), data);
    const record = { entry, product, width, height, style, errors, requests,
      boardSetup: entry === 'develop' ? 'number-key preview' : 'engine fixture' };
    save('launch.png', await screenshot());
    record.layout = await evaluate(`({
      width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight,
      court: arena.getBoundingClientRect().toJSON(), launch: actionButton.getBoundingClientRect().toJSON()
    })`);
    assert.ok(record.layout.width <= width && record.layout.court.bottom <= height);
    await press('Space');
    record.busy = await evaluate(`(${busy})()`);
    assert.equal(record.busy.phase, 'playing');
    assert.ok(record.busy.drops.length && record.busy.sparks && record.busy.armor === 1);
    save('busy.png', await screenshot());
    await press('KeyP');
    assert.equal(await evaluate('game.phase'), 'paused');
    save('pause.png', await screenshot());
    await click('#restart');
    await click('#confirm-restart');
    record.reset = await evaluate(`(() => {
      window.render(300);
      return [game.phase, game.score, game.lives, game.level, game.drops.length,
        Object.values(game.timers), display.sparks.length, display.trails.get(game.ball)?.length, document.body.dataset.look];
    })()`);
    const timerCount = await evaluate('Object.keys(POWER_TIME).length');
    assert.deepEqual(record.reset, ['ready', 0, 3, 0, 0, Array(timerCount).fill(0), 0, 1, style]);
    const inspectHud = () => evaluate(`(() => {
      const restart = restartButton.getBoundingClientRect();
      const abilities = document.querySelector('#abilities').getBoundingClientRect();
      const field = arena.getBoundingClientRect();
      const firstFace = field.y + field.width * Math.min(...game.bricks.map(b => b.y)) / SIZE;
      return { restart: restart.toJSON(), abilities: abilities.toJSON(), firstFace };
    })()`);
    for (const board of [2, 3]) {
      await prepareBoard(board);
      const hud = record[`board${board}Preview`] = await inspectHud();
      assert.ok(hud.restart.width > 0 && hud.restart.right <= hud.abilities.left);
      assert.ok(hud.abilities.bottom <= hud.firstFace,
        `${style} at ${width}x${height}, board ${board}: ability counters extend below the first brick's top`);
      save(board === 2 ? 'crosswinds-preview.png' : 'nightfall-preview.png', await screenshot());
      await click('#restart');
      assert.ok(await evaluate('restartDialog.open'));
      await click('#confirm-restart');
      assert.deepEqual(await evaluate('[game.phase, game.level]'), ['ready', 0]);
    }
    assert.ok(requests.every(url => url.startsWith('file:')));
    save('scene.json', JSON.stringify(record, null, 2) + '\n');
    browserErrors.push(...errors);
    console.log(size, style, record.busy.sparks, 'sparks, reset OK');
  });
}
assert.deepEqual(browserErrors, []);
