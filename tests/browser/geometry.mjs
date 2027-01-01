import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { entry, withChrome, looks } from './chrome.mjs';

const [directory, baseline] = process.argv.slice(2);
assert.ok(directory, 'Usage: node tests\\browser\\geometry.mjs new-evidence-directory [baseline-directory]');
mkdirSync(directory, { recursive: true });

function boxes(selector) {
  const result = {};
  for (const [i, node] of document.querySelectorAll(selector).entries()) {
    if (!node.getClientRects().length) continue;
    const { x, y, width, height } = node.getBoundingClientRect();
    result[node.id || `${node.tagName}:${i}`] = [x, y, width, height];
  }
  return result;
}

// Render on transparency so that neither a dark background nor a bloom is
// mistaken for the solid contact surface. Measure every row, not a centre pixel.
function contacts() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const { art } = display;
  const masks = {}, errors = [];
  function sample(label, x, y, w, h, paint, circle = false) {
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.save();
    paint();
    ctx.restore();
    const pad = 12, stride = w + 2 * pad;
    const data = ctx.getImageData(x - pad, y - pad, stride, h + 2 * pad).data;
    const rows = [];
    for (let dy = -pad; dy < h + pad; dy++) {
      const ink = [];
      for (let dx = -pad; dx < w + pad; dx++) {
        if (data[4 * ((dy + pad) * stride + dx + pad) + 3] >= 128) ink.push(dx);
      }
      if (ink.length) rows.push([dy, ink[0], ink.at(-1), ink.length]);
    }
    const extent = [Math.min(...rows.map(r => r[1])), rows[0]?.[0],
      Math.max(...rows.map(r => r[2])) + 1, rows.at(-1)?.[0] + 1];
    if (extent.join() !== [0, 0, w, h].join() || rows.some(([, l, r, count]) =>
      count !== r - l + 1 || (!circle && count !== w))) errors.push(`${label}: ${extent} vs 0,0,${w},${h}`);
    masks[label] = { box: [x, y, w, h], extent, rows };
  }
  const x = 280, y = 320;
  const ghostRadius = PHYSICS.GHOST_RADIUS;
  for (const kind of ['ball', 'fireball', 'explosive', 'pierce']) {
    sample(kind === 'ball' ? kind : `ball-${kind}`, x - RADIUS, y - RADIUS, 2 * RADIUS, 2 * RADIUS,
      () => art.drawBall(ctx, { x, y }, [], POWER_COLORS[kind] ?? ballGlow({})), true);
  }
  for (const type of ['drifter', 'carrier']) {
    sample(type, x - ghostRadius, y - ghostRadius, 2 * ghostRadius, 2 * ghostRadius,
      () => art.drawGhost(ctx, { x, y, vx: 90, type }, .46), true);
  }
  for (const type of Object.keys(POWER_COLORS)) {
    sample(type, x - DROP_W / 2, y - DROP_H / 2, DROP_W, DROP_H, () => art.drawPickup(ctx, type, x, y));
  }
  sample('shard', x - SHARD_RADIUS, y - SHARD_RADIUS, 2 * SHARD_RADIUS, 2 * SHARD_RADIUS,
    () => display.drawShard(ctx, { x, y }), true);
  const seen = new Set();
  for (const level of [0, 1, 2]) for (const b of makeBricks(level)) {
    const type = b.shutter ? 'shutter' : b.type;
    if (seen.has(type)) continue;
    seen.add(type);
    const seam = b.shutter ? Math.round(SHUTTER_SEAM) : 0;
    const draw = burn => display.drawBricks({ level, bricks: [{ ...b, x, y, burn }], ghosts: [] }, ctx);
    sample(`brick-${type}`, x - seam, y, BRICK_W + 2 * seam, BRICK_H, () => draw());
    if (b.hp) sample(`burn-${type}`, x, y, BRICK_W, BRICK_H, () => draw({ left: 1.1, final: true }));
  }
  const trials = [];
  for (const type of ['normal', 'wide', 'shrink']) {
    const test = new Game(() => {}, () => .99);
    test.action();
    if (type !== 'normal') test.collect({ type, x, y });
    test.x = x;
    sample(`paddle-${type}`, x - test.width / 2, PADDLE_Y, test.width, PADDLE_H, () => art.drawPaddle(ctx, test));
    for (const gap of [1, 0]) {
      const right = test.x + test.width / 2;
      Object.assign(test.ball, { x: right + RADIUS + gap, y: PADDLE_Y - RADIUS, vx: 0, vy: test.speed });
      const returned = test.hitPaddle(test.ball);
      test.drops = [{ type: 'slow', x: right + DROP_W / 2 + gap, y: PADDLE_Y - DROP_H / 2 }];
      test.moveDrops(0);
      trials.push([type, gap, right, returned, !test.drops.length]);
      if (returned !== !gap || !test.drops.length !== !gap) errors.push(`${type}: paddle contact at gap ${gap}`);
    }
  }
  for (const gap of [1, 0]) {
    const events = [];
    const test = new Game(name => events.push(name), () => .99);
    test.action();
    const b = test.bricks[0];
    Object.assign(test.ball, { x: b.x + BRICK_W + RADIUS + gap, y: b.y + 12, vx: -test.speed, vy: 0 });
    test.hitBricks();
    test.ghosts = [{ x, y, type: 'drifter', vx: 90 }];
    Object.assign(test.ball, { x: x + ghostRadius + RADIUS + gap, y, vx: -test.speed, vy: 0 });
    test.moveBall(test.ball, 0);
    trials.push(['brick+ghost', gap, events]);
    if (events.includes('brick') !== !gap || events.includes('drifter') !== !gap) errors.push(`contact at gap ${gap}`);
  }
  return { masks, trials, errors };
}

const report = { entry, sizes: {}, differences: [] };
const same = (key, a, b) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) report.differences.push(key);
};
for (const [width, height] of [[1440, 900], [800, 600], [320, 620]]) {
  await withChrome(async b => {
    const size = `${width}x${height}`;
    const cases = report.sizes[size] = {};
    await b.resize(width, height);
    await b.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.requestAnimationFrame = () => 0' });
    await b.open();
    const available = await b.evaluate(`[...choices].filter(n => n.dataset.style).map(n => n.dataset.style)`);
    same(`${size}: choices`, available, looks);
    const measure = selector => b.evaluate(`(${boxes})(${JSON.stringify(selector)})`);
    // The closed Lab's new button must not renumber the existing desktop fixture keys.
    const ui = 'main,header,h1,.player-tools,.player-current,main button:not(#lab-touch),main aside,.stats,.stats>div,main h2,#score,#lives i,.number,#level,.total,#name,#cabinet,#arena,#board,#prompt,#detail,.hint,#abilities,#rally-status,#rally-status :is(section,li,canvas,.effect-bar),#score-result,footer,#lab-toggle';
    for (const style of available) {
      const row = cases[style] = {};
      // Each terminal fixture saves a rank. Give each style the same starting list.
      await b.evaluate('localStorage.setItem(SCORE_KEY, JSON.stringify(emptyRankings()))');
      await b.chooseOptions({ style, mode: 'relaxed' });
      assert.deepEqual(await b.evaluate(`document.fonts.ready.then(() => [document.body.dataset.look, navigator.onLine])`), [style, false]);
      row.scale = await b.evaluate('[devicePixelRatio, visualViewport.scale, innerWidth, innerHeight]');
      row.launch = await measure(ui);
      for (const id of ['options', 'help', 'scores']) {
        await b.click(`#${id}-open`);
        row[id] = await measure('dialog[open],dialog[open] :is(button,fieldset,input,select,h2,canvas,article)');
        await b.press('Escape');
      }
      const board = await b.rect('#board');
      row.pointer = [];
      for (const part of [.05, .43, .95]) {
        const px = Math.round(board.left + board.width * part);
        await b.moveMouse(px, Math.round(board.top + .7 * board.height));
        const [actual, expected] = await b.evaluate(`[target, (${px} - ${board.left}) * SIZE / ${board.width}]`);
        assert.ok(Math.abs(actual - expected) < .001 && actual !== null);
        row.pointer.push([px, actual]);
      }
      await b.stageBoard(1);
      row.preview = await measure(ui);
      await b.evaluate(`game.action(); game.collect({ type: 'wide', x: 270, y: PADDLE_Y });
        game.drops.push({ type: 'pierce', x: 281, y: 415 }); updatePanel(); display.draw(game, 0, 0)`);
      row.rally = await measure(ui);
      await b.press('KeyP');
      row.pause = await measure(ui);
      await b.click('#restart');
      row.restart = await measure('dialog[open],dialog[open] button');
      await b.click('#confirm-restart');
      for (const reason of ['miss', 'descent', 'clear', 'escape', 'loss', 'win']) {
        await b.evaluate(`campaign.restart(${['descent', 'win'].includes(reason) ? 2 : 0});
          campaign.finish('${reason === 'descent' ? 'miss' : reason}', campaign.rallyEnd());
          ${reason === 'descent' ? "campaign.missCause = 'descent';" : ''}
          updatePanel()`);
        row[reason] = await measure(ui);
        await b.evaluate('restart()');
      }
      await b.chooseOptions({ mode: 'arcade' });
      await b.click('#options-open');
      await b.click('#player-name');
      await b.send('Input.insertText', { text: 'Geometry Player Longname' });
      await b.click('#options-dialog [autofocus]');
      row.arcade = await measure(ui);
      await b.click('#options-open');
      await b.evaluate('playerName.select()');
      await b.press('Backspace');
      await b.click('#options-dialog [autofocus]');
      const { errors, ...paint } = await b.evaluate(`(${contacts})()`);
      row.paint = paint;
      report.differences.push(...errors.map(error => `${size}/${style}: ${error}`));
      for (const [key, values] of Object.entries(row)) {
        const reference = cases.retro[key];
        for (const k of new Set([...Object.keys(reference), ...Object.keys(values)])) {
          same(`${size}/${style}/${key}/${k}`, values[k], reference[k]);
        }
      }
    }
    assert.deepEqual(b.errors, []);
  });
}
writeFileSync(join(directory, 'geometry.json'), JSON.stringify(report, null, 2) + '\n');
if (baseline) {
  const before = JSON.parse(readFileSync(join(baseline, 'geometry.json'), 'utf8'));
  assert.deepEqual(report, before, 'Desktop geometry, painted masks or baseline findings changed');
  console.log(entry, 'exact baseline match, including', report.differences.length, 'reference findings');
} else {
  assert.equal(report.differences.length, 0, report.differences.slice(0, 6).join('; '));
  console.log(entry, 'matched solid masks, contacts, pointer mapping and UI at', Object.keys(report.sizes).join(', '));
}
