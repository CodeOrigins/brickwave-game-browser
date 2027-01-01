import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { entry, looks, withChrome } from './chrome.mjs';

const [directory] = process.argv.slice(2);
assert.ok(directory, 'Usage: node tests\\browser\\materials.mjs new-evidence-directory');
mkdirSync(directory, { recursive: true });

// Put incoming balls just short of contact. Only the game resolves hits,
// chooses neighbours and advances burns. Copy real frame pixels, not a second rendering.
function impacts() {
  let clock = 0;
  const events = [], rows = [];
  const cue = game.cue;
  game.cue = (name, item) => {
    events.push({ name, clock, score: game.score, hp: item?.hp, hits: item?.hits?.map(b => [b.x, b.y]) });
    cue(name, item);
  };
  game.random = () => .99;
  const film = document.createElement('canvas');
  const width = 184, height = 88;
  film.width = 130 + 5 * (width + 2);
  film.height = 32 + 9 * (height + 2);
  const ctx = film.getContext('2d');
  ctx.fillStyle = '#0a1019';
  ctx.fillRect(0, 0, film.width, film.height);
  ctx.font = 'bold 15px system-ui';
  ctx.fillStyle = '#f4cc84';
  ctx.fillText(document.querySelector('[data-style][aria-pressed=true]').textContent.toUpperCase(), 8, 21);
  ['Before', 'Contact', '+48 ms', '+112 ms', '+308 ms'].forEach((label, i) => {
    ctx.fillText(label, 140 + i * (width + 2), 21);
  });
  const advance = ms => {
    while (ms > 16) {
      frame(clock += 16);
      ms -= 16;
    }
    frame(clock += ms);
  };
  const ordinary = game.bricks.find(b => b.hp === 1 && !b.power && !b.fuse);
  const armor = game.bricks.find(hasArmor);
  const anchor = game.bricks.findLast(b => b.hp === 1);
  const blast = game.bricks.find(b => b.type === 'explosive');
  const target = { x: 296, y: 352 };
  const place = (b, adjacent = false) => {
    const tile = { ...b, ...target };
    game.bricks = [anchor, tile];
    if (adjacent) for (const x of [242, 350]) game.bricks.push({ ...ordinary, x, y: target.y });
    return tile;
  };
  const approach = () => {
    display.reset();
    Object.assign(game.ball, { x: 320, y: target.y + BRICK_H + RADIUS + 1, vx: 0, vy: -game.speed });
  };
  const collect = type => game.collect({ type, x: game.x, y: PADDLE_Y });
  function sample(label, paddle = false) {
    const y = paddle ? PADDLE_Y : target.y;
    const top = 32 + rows.length * (height + 2);
    ctx.fillStyle = '#daeaf4';
    ctx.fillText(label, 8, top + height / 2);
    events.length = 0;
    const frames = [], changes = [];
    let previous;
    for (const dt of [0, 4, 48, 64, 196]) {
      advance(dt);
      const crop = [228, y - 32, width, height];
      const pixels = display.ctx.getImageData(...crop).data;
      if (previous) {
        let changed = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          if (Math.abs(pixels[i + 3] - previous[i + 3]) > 10 || Math.abs(pixels[i] - previous[i]) > 10) changed++;
        }
        changes.push(changed);
      }
      previous = pixels;
      const left = 130 + frames.length * (width + 2);
      ctx.fillStyle = '#1c2932';
      ctx.fillRect(left, top, width, height);
      ctx.drawImage(display.ctx.canvas, ...crop, left, top, width, height);
      frames.push({ clock, ball: { ...game.ball }, score: game.score, charges: game.explosiveCharges,
        faces: game.bricks.slice(1).map(b => [b.x, b.hp, b.burn?.final, b.burn?.left]), events: events.splice(0) });
    }
    rows.push({ label, frames, changes });
  }
  frame(0);
  Object.assign(game.ball, { x: game.x + 13, y: PADDLE_Y - RADIUS - 1, vx: 0, vy: game.speed });
  sample('Return', true);
  place(armor);
  approach();
  sample('First hit');
  approach();
  sample('Break');
  place(armor);
  collect('fireball');
  approach();
  sample('Ignite');
  Object.assign(game.ball, { x: 320, y: 482, vx: 0, vy: 0 });
  advance(2000 - 308 - 4);
  sample('Burn +2 s');
  advance(3000 - 308 - 4);
  sample('Burn +5 s');
  game.endEffect('fireball');
  place(blast, true);
  approach();
  sample('Brick blast');
  place(armor, true);
  collect('explosive');
  approach();
  sample('Ball blast');
  place(ordinary);
  collect('pierce');
  approach();
  sample('Pierce');
  return { rows, png: film.toDataURL().split(',')[1] };
}

let reference;
for (const style of looks) await withChrome(async b => {
  await b.resize(1440, 900);
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.requestAnimationFrame = () => 0' });
  await b.open();
  await b.chooseOptions({ style, mode: 'relaxed' });
  await b.press('KeyM');
  await b.press('Space');
  assert.deepEqual(await b.evaluate('[navigator.onLine, game.phase, sound.enabled]'), [false, 'playing', false]);
  const { rows, png } = await b.evaluate(`(${impacts})()`);
  writeFileSync(join(directory, `${style}.png`), Buffer.from(png, 'base64'));
  writeFileSync(join(directory, `${style}.json`), JSON.stringify({
    entry, style, browser: b.product, rows, errors: b.errors, muted: true
  }, null, 2) + '\n');
  assert.deepEqual(b.errors, []);
  assert.ok(rows.every(row => row.changes.every(n => n > 0)), 'Expected changing contact frames');
  const trace = rows.map(({ frames }) => frames);
  const names = trace.map(frames => frames.flatMap(f => f.events.map(e => e.name)));
  assert.deepEqual(names, [['paddle'], ['armor'], ['brick'], ['fire-burst'], ['armor'], ['brick'],
    ['brick', 'blast', 'brick', 'brick'], ['armor', 'impact-blast', 'brick', 'brick'], ['brick']]);
  assert.ok(trace[0][1].ball.vy < 0 && trace[1][1].ball.vy > 0 && trace[8][1].ball.vy < 0);
  assert.deepEqual(trace.slice(1, 6).map(frames => frames[1].faces.map(b => b[1])), [[1], [], [2], [1], []]);
  assert.equal(trace[7][1].charges, 1);
  assert.equal(trace[7][1].events[1].hits.length, 3);
  for (const [i, ms] of [[4, 2000], [5, 5000]]) assert.equal(trace[i][1].clock - trace[3][1].clock, ms);
  reference ??= trace;
  assert.deepEqual(trace, reference, `${style} state or events diverged`);
  console.log(entry, style, rows.length, 'five-frame material sequences');
});
