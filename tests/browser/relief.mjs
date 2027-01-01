import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { entry, looks, withChrome } from './chrome.mjs';

const [directory, before] = process.argv.slice(2);
assert.ok(directory, 'Usage: node tests\\browser\\relief.mjs output-directory [before-directory]');
mkdirSync(directory, { recursive: true });
const baseline = before && JSON.parse(readFileSync(join(before, 'relief.json')));
const record = { entry, frames: {}, styles: {} };

// Isolate the actual painters over neutral grey. Compare the two lit and
// shaded diagonals and sample outside each contact, not the CSS backdrop.
function lighting() {
  // At the wall a probe outside the paddle would otherwise read transparent black.
  const pad = 12;
  const ctx = surface(SIZE + 2 * pad, SIZE);
  ctx.translate(pad, 0);
  const { art } = display;
  const samples = {};
  function sample(name, x, y, w, h, paint) {
    rect(ctx, '#a0a0a0', -pad, 0, ctx.canvas.width, SIZE);
    paint();
    const luminance = (u, v) => {
      const [r, g, b] = ctx.getImageData(u + pad, v, 1, 1).data;
      return Math.round(.21 * r + .72 * g + .07 * b);
    };
    const side = (dx, dy) => {
      const u = x + (dx > 0 ? w / 2 - 1 : dx < 0 ? -w / 2 : 0);
      const v = y + (dy > 0 ? h / 2 - 1 : dy < 0 ? -h / 2 : 0);
      return [-1, 0, 1, 3, 6, 10].map(d => luminance(u + d * dx, v + d * dy));
    };
    const r = Math.floor(h / 5);
    samples[name] = { top: side(0, -1), left: side(-1, 0), bottom: side(0, 1), right: side(1, 0),
      diagonal: [luminance(x - r, y - r), luminance(x + r, y + r)] };
  }
  const x = Math.round(game.x);
  sample('paddle', x, PADDLE_Y + PADDLE_H / 2, game.width, PADDLE_H,
    () => art.drawPaddle(ctx, { x, width: game.width, timers: game.timers }));
  const tile = game.bricks.find(b => b.motion) ?? game.bricks[0];
  const bx = Math.round(tile.x), by = Math.round(tile.y);
  sample('brick', bx + BRICK_W / 2, by + BRICK_H / 2, BRICK_W, BRICK_H,
    () => display.drawBricks({ level: game.level, bricks: [{ x: bx, y: by, hp: 1, row: 0, type: 'ordinary' }], ghosts: [] }, ctx));
  for (const item of [...game.ghosts, game.ball]) {
    const point = { ...item, x: Math.round(item.x), y: Math.round(item.y) };
    const d = 2 * (item === game.ball ? RADIUS : PHYSICS.GHOST_RADIUS);
    sample(item.type ?? 'ball', point.x, point.y, d, d, () => item === game.ball ?
      art.drawBall(ctx, point, [], ballGlow({})) : art.drawGhost(ctx, point, item.age));
  }
  return samples;
}

for (const style of looks) await withChrome(async b => {
  await b.send('Page.addScriptToEvaluateOnNewDocument', {
    source: 'window.requestAnimationFrame = f => { window.render = f; };'
  });
  await b.resize(1440, 900);
  await b.open();
  await b.chooseOptions({ style, mode: 'relaxed' });
  const look = record.styles[style] = await b.evaluate(`({
    label: document.querySelector('#options-current').textContent, saved: localStorage.getItem(OPTIONS_KEY)
  })`);
  if (before) assert.equal(look.saved, baseline.styles[style].saved);
  await b.stageBoard(2);
  await b.evaluate('document.fonts.ready.then(() => { window.render(0); })');
  await b.press('Space');
  await b.key('ArrowLeft', 'keyDown');
  for (const end of [320, 640]) {
    const state = await b.evaluate(`(() => {
      for (let t = ${end - 300}; t <= ${end}; t += 20) window.render(t);
      return { phase: game.phase, ...game.rallyEnd(), court: arena.getBoundingClientRect().toJSON() };
    })()`);
    assert.equal(state.phase, 'playing');
    assert.equal(state.ghosts.length, 2);
    assert.equal(state.balls.length, 1);
    assert.ok(Object.values(state.paddle.timers).every(t => !t));
    record.frames[end] ??= state;
    assert.deepEqual(state, record.frames[end]);
    if (before) assert.deepEqual(state, baseline.frames[end]);
    look[end] = await b.evaluate(`(${lighting})()`);
    writeFileSync(join(directory, `${style}-${end}.png`), await b.screenshot());
  }
  await b.key('ArrowLeft', 'keyUp');
  await b.resize(800, 600);
  writeFileSync(join(directory, `${style}-compact.png`), await b.screenshot());
  assert.deepEqual(b.errors, []);
  assert.ok(b.requests.every(url => url.startsWith('file:')));
});
writeFileSync(join(directory, 'relief.json'), JSON.stringify(record, null, 2) + '\n');
for (const style of ['realistic', 'tech-noir']) for (const t of [320, 640]) {
  for (const [name, { top, left, bottom, right, diagonal }] of Object.entries(record.styles[style][t])) {
    const id = `${style} ${t}ms ${name}`;
    for (const [lit, shade] of [[top, bottom], [left, right]]) {
      assert.ok(shade[2] < 150 && shade[3] < lit[3] && shade[3] < shade[4] && shade[4] <= shade[5],
        `${id}: expected an attached shadow fading down/right`);
      assert.ok(lit[1] > shade[1], `${id}: expected a brighter top/left rim`);
    }
    if (name === 'ball') assert.ok(diagonal[0] > diagonal[1], `${id}: sphere`);
  }
}
console.log(entry, 'matched Nightfall positions; bevels, sphere and fading shadows on both frames');
