import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { entry, looks, withChrome, ballSample, checkBall } from './chrome.mjs';

const [directory, style] = process.argv.slice(2);
assert.ok(directory && looks.includes(style), `Usage: node tests\\browser\\encounters.mjs output-directory ${looks.join('|')}`);
mkdirSync(directory, { recursive: true });

// The fixtures set up approaches. Only the game moves, collides, rolls and resolves.
function instrument(development, ballSample) {
  let now = 0;
  const cue = game.cue;
  window.eventsSeen = [];
  window.trusted = true;
  for (const name of ['click', 'keydown', 'keyup', 'mousemove']) {
    addEventListener(name, e => { window.trusted &&= e.isTrusted; }, true);
  }
  game.cue = (name, item) => {
    const event = { now, name, type: item?.type, side: item?.portal?.side, score: game.score, lives: game.lives };
    if (name === 'warp') {
      event.entry = [item.entry.x, item.entry.y];
      event.exit = [item.exit.x, item.exit.y];
      event.ball = [item.x, item.y];
    }
    if (item?.motion) event.impact = [item.x, item.y];
    eventsSeen.push(event);
    cue(name, item);
  };
  game.random = () => .98;
  if (development) {
    preview.random = game.random;
    preview.cue = game.cue;
  }
  window.tick = ms => {
    while (ms > 16) {
      render(now += 16);
      ms -= 16;
    }
    render(now += ms);
  };
  // Outside the face and its antialias pixel, allow only the exact translucent
  // cast at the current position. A wider exclusion box would hide faint rails.
  window.exposedPixels = () => {
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = Math.ceil(Math.max(...game.bricks.map(b => b.y))) + BRICK_H + 10;
    const ctx = canvas.getContext('2d');
    const cast = surface(SIZE, canvas.height);
    ctx.drawImage(display.ctx.canvas, 0, 0);
    for (const brick of game.bricks) {
      display.art.drawBrickShadow(cast, brick);
      const { x, y, shutter } = brick;
      const seam = shutter ? SHUTTER_SEAM : 0;
      const left = Math.floor(x - seam) - 1;
      ctx.clearRect(left, Math.floor(y) - 1, Math.ceil(x + BRICK_W + seam) + 1 - left,
        Math.ceil(y) - Math.floor(y) + BRICK_H + 2);
    }
    const { data } = ctx.getImageData(0, 0, SIZE, canvas.height);
    const pixels = new Uint32Array(data.buffer);
    const expected = new Uint32Array(cast.getImageData(0, 0, SIZE, canvas.height).data.buffer);
    let count = 0;
    for (let i = 0; i < pixels.length; i++) {
      if (pixels[i] && (pixels[i] !== expected[i] || data[4 * i + 3] >= 128)) count++;
    }
    return count;
  };
  window.sample = ms => {
    tick(ms);
    const { phase, reason, score, lives, level, x, width, balls, timers, portal, courier, shots, drops, ghosts,
      abilities, sideOpen, explosiveCharges } = game;
    const board = display.ctx;
    const opaque = (left, top, w, h) => {
      const { data } = board.getImageData(left, top, w, h);
      let count = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] > 180) count++;
      return count;
    };
    return {
      now, phase, reason, score, lives, level, x, width, balls, timers, portal, courier, shots, drops, ghosts,
      abilities, sideOpen, explosiveCharges,
      counters: [...abilityButtons].filter(b => !b.hidden).map(b => [b.querySelector('b').textContent, b.disabled]),
      movers: game.bricks.filter(b => b.motion).map(({ type, x, y, vx, vy }) => ({
        type, x, y, vx, vy, face: opaque(x + 8, y + 4, 32, 16)
      })),
      flashes: display.flashes.filter(f => f.name === 'warp').map(f => [f.x, f.y]),
      events: eventsSeen.splice(0), focus: document.hasFocus(), lock: document.pointerLockElement?.id ?? null, capture, target,
      sparks: display.sparks.length, speed: game.speed,
      ballPixels: balls.map(ballSample),
      flipArrow: board.getImageData(game.ball.x + 32, game.ball.y, 1, 1).data[3],
      ghostPixels: ghosts.map(g => opaque(g.x - 14, g.y - 14, 28, 28)),
      formerGhost: window.approach && opaque(approach.x - 14, approach.y - 14, 28, 28),
      doors: [opaque(0, 548, 20, 75), opaque(620, 548, 20, 75)],
      countdowns: [opaque(6, 513, 116, 24), opaque(518, 513, 116, 24)],
      hearts: document.querySelectorAll('#lives i:not(.spent)').length,
      fallingLabels: [...document.querySelectorAll('#falling-list li:not([hidden])')].map(p => p.dataset.effect),
      activeLabels: [...document.querySelectorAll('#active-list li:not([hidden])')].map(p => p.dataset.effect),
      prompt: promptBox.hidden ? null : document.querySelector('#message').textContent,
      court: arena.getBoundingClientRect().toJSON(),
      layout: [document.documentElement.scrollWidth, document.documentElement.scrollHeight]
    };
  };
  tick(0);
}

function approachDoor(type) {
  const brick = type === 'portal' ? game.bricks.findLast(b => b.type === 'mystery') : game.bricks.find(b => b.power === type);
  game.bricks = [game.bricks.at(-1), brick];
  game.x = brick.x + BRICK_W / 2;
  Object.assign(game.ball, { x: game.x, y: brick.y + BRICK_H + RADIUS + 1, vx: 0, vy: -game.speed });
  game.random = () => .845;
}

function crowd() {
  for (const type of ['life', 'life', 'wide', 'magnet', 'laser', 'pierce', 'shield', 'slow', 'fireball', 'multiball']) {
    game.spawn(game.x, PADDLE_Y, type);
    game.moveDrops(.001);
  }
  tick(350);
  for (const [i, type] of [...Object.keys(WEIGHTS), 'courier', 'explosive'].entries()) {
    game.spawn(62 + (i % 7) * 86, 362 + Math.floor(i / 7) * 69, type);
  }
  game.balls.forEach((b, i) => Object.assign(b, { x: 180 + i * 140, y: 508, boost: i === 2 ? 1 : 0 }));
}

const record = {
  entry, style, method: 'Fresh offline Chrome, trusted controls; staged approaches, controlled random draws and virtual frames <=16 ms. Not a live tour.',
  profiles: [], scenes: {}
};
const save = () => writeFileSync(join(directory, 'encounters.json'), JSON.stringify(record, null, 2) + '\n');
const names = s => s.events.map(e => e.name);

async function exercise(browser, group) {
  const { send, open, resize, press, key, click, moveBy, evaluate, screenshot, errors, requests, product } = browser;
  const profile = { group, product, errors, requests };
  record.profiles.push(profile);
  const size = group === 'wide' ? [1440, 900] : [800, 600];
  await resize(...size);
  await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.requestAnimationFrame = f => { window.render = f; };' });
  await open();
  await browser.chooseOptions({ style });
  await evaluate(`(${instrument})(${entry === 'develop'}, ${ballSample})`);
  assert.deepEqual(await evaluate('[document.body.dataset.look, navigator.onLine, location.protocol]'), [style, false, 'file:']);
  async function capture(label, ms = 0, image = true) {
    const data = await evaluate(`sample(${ms})`);
    record.scenes[label] = data;
    if (image) writeFileSync(join(directory, label + '.png'), await screenshot());
    assert.ok(data.focus && data.lives === data.hearts, label);
    return data;
  }
  async function lock(locked) {
    for (let i = 0; i < 80; i++) {
      if (await evaluate(`document.hasFocus() && document.pointerLockElement === ${locked ? 'arena' : 'null'} &&
          capture === '${locked ? 'locked' : 'free'}'`)) return;
      await wait(20);
    }
    assert.fail(`Expected actual lock: ${locked}`);
  }
  async function clearPath(label, ms = 0, image = true) {
    const s = await capture(label, ms, image);
    s.exposed = await evaluate('exposedPixels()');
    assert.equal(s.exposed, 0, label);
    assert.ok(s.movers.length && s.movers.every(b => b.face > 400), label);
    return s;
  }
  async function launch(board, mouse = false, preview) {
    await evaluate('restart(); eventsSeen.length = 0; window.approach = null');
    await lock(false);
    await browser.prepareBoard(board);
    if (preview) await clearPath(preview);
    if (mouse) await click('#action');
    else await press('Space');
    await lock(mouse);
    assert.equal(await evaluate('game.phase'), 'playing');
  }
  async function abilities(mouse) {
    const label = mouse ? 'mouse' : 'keyboard';
    const action = (code, button) => mouse ? click(undefined, button) : press(code);
    await launch(2, mouse);
    await evaluate(`game.ghosts = []; game.bricks = game.bricks.filter(b => b.row <= game.boards[game.level].sideStepRow);
      Object.assign(game.ball, { x: 320, y: 330, vx: 75, vy: -game.speed })`);
    const ready = await capture(`${label}-flip-ready`, 0, false);
    assert.deepEqual(ready.counters, [['Ready', false], ['0/2', true]]);
    await action('KeyX', 'right');
    const spent = await capture(`${label}-flip-spent`);
    assert.deepEqual(names(spent), ['flip']);
    assert.deepEqual(spent.balls[0], { ...ready.balls[0], vx: -75 });
    assert.deepEqual(spent.counters, [['0/3', true], ['0/2', true]]);
    assert.ok(ready.flipArrow > 240 && spent.flipArrow > 30 && spent.flipArrow < 120);
    await action('KeyX', 'right');
    assert.deepEqual(names(await capture(`${label}-flip-unavailable`, 0, false)), []);
    for (let i = 1; i <= 3; i++) {
      await evaluate('Object.assign(game.ball, { x: 320, y: 571, vx: 0, vy: game.speed })');
      const returned = await capture(`${label}-charge-${i}`, 16, false);
      assert.deepEqual(names(returned), ['paddle']);
      assert.deepEqual([returned.abilities.switchback, returned.abilities.sideStep], [i, Math.min(i, 2)]);
      assert.equal(returned.score, 0);
    }
    await evaluate('Object.assign(game.ball, { x: 30, y: 149, vx: -60, vy: game.speed })');
    await action('KeyC', 'middle');
    const wait = await capture(`${label}-shift-blocked`);
    assert.deepEqual([wait.sideOpen, wait.abilities.sideStep, wait.counters[1]], [false, 2, ['Wait', true]]);
    await evaluate('Object.assign(game.ball, { x: 320, y: 440, vx: -75, vy: game.speed })');
    const low = await capture(`${label}-flip-lower`, 0, false);
    assert.ok(low.flipArrow > 240 && low.balls[0].y > ready.balls[0].y);
    await action('KeyX', 'right');
    if (mouse) await action('KeyC', 'middle');
    else await click('[data-ability="sideStep"]');
    const shifted = await capture(`${label}-shift-open`);
    assert.deepEqual(names(shifted), ['flip', 'slide']);
    assert.deepEqual(shifted.balls[0], { ...low.balls[0], vx: 75 });
    assert.deepEqual([shifted.sideOpen, shifted.score, shifted.abilities.sideStep, shifted.abilities.switchback], [true, 0, 0, 0]);
  }
  try {
    if (group === 'wide' || group === 'compact') {
      await launch(2, false, `${group}-cross-preview`);
      const cross = await clearPath(`${group}-cross-start`);
      assert.deepEqual(cross.movers.map(b => b.type), ['indestructible', 'mystery']);
      await clearPath(`${group}-cross-travel`, 400, false);
      await evaluate(`(() => {
        const b = game.bricks.find(b => b.type === 'indestructible' && b.motion);
        Object.assign(game.ball, { x: b.x - 8.5, y: b.y + 18, vx: 0, vy: -game.speed });
      })()`);
      const approach = await capture(`${group}-wall-approach`);
      const deflect = await capture(`${group}-wall-hit`, 20);
      assert.ok(approach.movers[0].x < cross.movers[0].x - 20 && approach.movers[1].x > cross.movers[1].x + 25);
      assert.deepEqual(names(deflect), ['wall']);
      assert.ok(deflect.balls[0].vx < 0 && deflect.score === 0 && deflect.sparks > 0);
      await evaluate(`(() => {
        const b = game.bricks.find(b => b.type === 'mystery');
        Object.assign(game.ball, { x: b.x + 24, y: b.y + 33, vx: 0, vy: -game.speed });
      })()`);
      const broken = await capture(`${group}-moving-drop`, 32);
      assert.deepEqual(names(broken), ['brick']);
      assert.deepEqual([broken.score, broken.movers.length, broken.drops.map(d => d.type)], [100, 1, ['discharge']]);
      assert.equal(broken.drops[0].x, broken.events[0].impact[0] + 24);

      for (const limit of [false, true]) for (const side of [0, 1]) {
        const prefix = `${group}-${limit ? 'limit' : 'gate'}-${side}`;
        await launch(3, false, !side && !limit && `${group}-night-preview`);
        const home = await clearPath(`${prefix}-start`, 0, !side && !limit);
        if (limit) await evaluate('Object.assign(game.ball, {x:320, y:450, vx:0, vy:0})');
        await clearPath(`${prefix}-travel`, limit ? (side ? 1248 : 998) : 500, false);
        await evaluate(`(() => {
          const b = game.bricks.filter(b => b.type === 'teleporter')[${side}];
          Object.assign(game.ball, { x: b.x + 24, y: b.y + 34, vx: 0, vy: -game.speed });
        })()`);
        const before = await capture(`${prefix}-approach`);
        const hit = await capture(`${prefix}-warp`, 16);
        const flight = await capture(`${prefix}-flight`, 90);
        const after = await capture(`${prefix}-away`, 210);
        const [charge, left, right] = before.movers;
        if (limit) {
          const receiver = side ? 1 : 2;
          assert.ok(Math.abs(before.movers[receiver].y - (side ? 174 : 246)) < .1);
          assert.equal(after.movers[receiver].vy, -before.movers[receiver].vy);
        } else assert.ok(charge.x > home.movers[0].x + 35 && right.y - left.y > 31);
        assert.deepEqual([...names(hit), ...names(flight), ...names(after)], ['warp']);
        const { entry, exit, ball } = hit.events[0];
        assert.equal(entry[0], side ? right.x : left.x);
        assert.equal(exit[0], side ? left.x : right.x);
        assert.deepEqual(ball, [exit[0] + 24, exit[1] + 33]);
        assert.deepEqual(hit.flashes, [entry, exit].map(([x, y]) => [x + 24, y + 12]));
        assert.deepEqual(flight.flashes, hit.flashes);
        assert.deepEqual(after.flashes, []);
        assert.deepEqual([after.x, after.score, after.lives, after.level, after.portal], [home.x, 0, 3, 2, null]);
        assert.ok(flight.balls[0].y > ball[1] + .08 * home.speed && after.balls[0].y > flight.balls[0].y + .2 * home.speed);
        checkBall(style, flight.ballPixels[0]);
      }

      for (const type of ['drifter', 'carrier']) {
        await launch(3);
        const prefix = `${group}-${type}`;
        const start = await capture(`${prefix}-start`, 0, type === 'drifter');
        await evaluate(`tick(320); (() => {
          const g = game.ghosts.find(g => g.type === '${type}');
          window.approach = { x: g.x, y: g.y };
          Object.assign(game.ball, { x: g.x, y: g.y + 29, vx: 0, vy: -game.speed });
        })()`);
        const before = await capture(`${prefix}-approach`);
        const contact = await capture(`${prefix}-hit`, 20);
        const after = await capture(`${prefix}-boost`, 100);
        const gone = await capture(`${prefix}-gone`, 225);
        const i = start.ghosts.findIndex(g => g.type === type);
        assert.ok(Math.abs(start.ghosts[i].x - before.ghosts[i].x) > 20 && before.ghostPixels[i] > 400);
        assert.deepEqual(names(contact), [type]);
        assert.ok(contact.sparks > 0 && before.balls[0].vy < 0 && contact.balls[0].vy > 0);
        assert.equal(contact.ghosts.length, 1);
        assert.equal(gone.ghosts.length, 1);
        assert.ok(gone.formerGhost < 50, `${type}: ${gone.formerGhost} opaque pixels remain`);
        assert.equal(contact.drops.length, type === 'carrier' ? 1 : 0);
        if (type === 'carrier') assert.equal(contact.drops[0].type, 'life');
        after.measured = Math.hypot(after.balls[0].x - contact.balls[0].x, after.balls[0].y - contact.balls[0].y) * 10;
        assert.ok(Math.abs(after.measured - before.speed * 1.25) < .1);
        checkBall(style, after.ballPixels[0]);
      }
      await launch(3);
      for (const hp of [3, 2, 1]) {
        if (hp < 3) await evaluate(`(() => {
          const b = game.bricks.find(b => b.type === 'reinforced');
          Object.assign(game.ball, { x: b.x + 24, y: b.y + 33, vx: 0, vy: -game.speed });
          tick(12);
          Object.assign(game.ball, { x: 320, y: 440, vx: 0, vy: 0 });
        })()`);
        const s = await capture(`${group}-layer-${hp}`, 350);
        assert.equal(s.score, (3 - hp) * 50);
        s.face = await evaluate(`Array.from(display.ctx.getImageData(302, 96, 36, 1).data)`);
        if (hp < 3) assert.notDeepEqual(s.face, record.scenes[`${group}-layer-${hp + 1}`].face);
      }
      await launch(2);
      await evaluate(`(${crowd})()`);
      await press('Space');
      const early = await capture(`${group}-crowd`, 32);
      const late = await capture(`${group}-crowd-later`, 115);
      assert.deepEqual(early.fallingLabels.toSorted(), [...new Set(early.drops.map(drop => drop.type))].toSorted());
      assert.deepEqual(early.activeLabels.toSorted(),
        ['ghost', 'laser', 'multiball', 'shield']);
      assert.deepEqual([early.fallingLabels.length, early.shots.length, early.balls.length, early.hearts], [16, 2, 3, 5]);
      assert.deepEqual(early.layout, size);
      assert.ok(late.shots[0].y < early.shots[0].y && late.drops[0].y > early.drops[0].y);
      for (const sample of late.ballPixels) checkBall(style, sample);
      if (group === 'compact') {
        await resize(320, 620);
        const narrow = await capture('narrow-crowd');
        assert.deepEqual(narrow.layout, [320, 620]);
        assert.ok(narrow.court.bottom <= 620);
      }
    } else {
      const mouse = group === 'mouse';
      const side = mouse ? 1 : -1;
      const type = mouse ? 'portal' : 'courier';
      for (const enter of [false, true]) {
        const label = `${group}-${enter ? 'enter' : 'pass'}`;
        await launch(1, mouse);
        await evaluate(`(${approachDoor})('${type}')`);
        const broken = await capture(`${label}-drop`, 30);
        assert.deepEqual(broken.drops.map(d => d.type), [type]);
        await evaluate('Object.assign(game.ball, { x: 320, y: 270, vx: 0, vy: 0 })');
        const open = await capture(`${label}-open`, type === 'portal' ? 3500 : 2600);
        assert.deepEqual([open[type].side, open.phase, open.score, open.lives], [side, 'playing', 200, 3]);
        assert.ok(names(open).includes(mouse ? 'open' : 'catch') &&
          open.doors[Number(mouse)] > 180 && open.countdowns[Number(mouse)] > 2000);
        if (!enter) {
          if (mouse) await moveBy(-40);
          else await key('ArrowRight', 'keyDown');
          const wrong = await capture(`${label}-wrong`, 90);
          if (!mouse) await key('ArrowRight', 'keyUp');
          assert.ok(wrong[type] && !wrong[type].armed);
          await press('KeyP');
          await lock(false);
          const paused = await capture(`${label}-paused`, 3000, false);
          assert.deepEqual([paused.phase, paused.timers, paused.balls], ['paused', wrong.timers, wrong.balls]);
          await press('Space');
          const warning = await capture(`${label}-warning`, Math.round(wrong.timers[type] * 1000) - 550);
          const closed = await capture(`${label}-closed`, 600);
          assert.ok(warning[type].warning && names(closed).includes(mouse ? 'close' : 'parcel-late'));
          if (mouse) assert.ok(names(warning).includes('warning'));
          assert.ok(warning.countdowns[Number(mouse)] > 2000);
          assert.deepEqual([closed.phase, closed[type], closed.level, closed.score, closed.lives], ['playing', null, 0, 200, 3]);
          assert.ok(closed.doors[Number(mouse)] < 20);
        } else {
          await evaluate('game.ball.vy = game.speed');
          if (mouse) await moveBy(300);
          else await key('ArrowLeft', 'keyDown');
          const exit = await capture(`${label}-exit`, mouse ? 75 : 275);
          if (!mouse) await key('ArrowLeft', 'keyUp');
          if (mouse) {
            assert.deepEqual([names(exit), exit.phase, exit.reason, exit.level, exit.score, exit.lives, exit.lock],
              [['escape'], 'ready', 'escape', 1, 200, 3, 'arena']);
            assert.equal(exit.events[0].side, side);
            assert.ok(exit.doors[1] > 180 && exit.countdowns[1] < 50,
              'Keep the door, not its live countdown, behind the next launch instructions');
            await capture(`${label}-out`, 230);
            await click();
            const late = await capture(`${label}-skip`, 1100);
            assert.deepEqual([late.phase, late.level, late.lives, late.lock], ['playing', 1, 3, exit.lock]);
            assert.deepEqual(names(late).filter(e => ['escape', 'clear', 'launch', 'miss'].includes(e)), ['launch']);
          } else {
            assert.deepEqual([names(exit), exit.phase, exit.courier, exit.level, exit.score, exit.lives, exit.x],
              [['deliver'], 'playing', null, 0, 600, 3, 56]);
            await key('ArrowRight', 'keyDown');
            await capture(`${label}-return-aim`, 406, false);
            await key('ArrowRight', 'keyUp');
            const saved = await capture(`${label}-return`, 265);
            assert.deepEqual([names(saved), saved.phase, saved.lives, saved.score], [['paddle'], 'playing', 3, 600]);
          }
        }
      }
      await launch(1, mouse);
      await evaluate(`game.spawn(game.x, PADDLE_Y, 'magnet');
        Object.assign(game.ball, { x: game.x, y: 571, vx: 0, vy: game.speed })`);
      const held = await capture(`${group}-held`, 32);
      assert.ok(held.balls[0].held && names(held).includes('hold'));
      if (mouse) await moveBy(-45);
      else await key('ArrowRight', 'keyDown');
      const aimed = await capture(`${group}-aim`, 100);
      if (mouse) await click();
      else {
        await key('ArrowRight', 'keyUp');
        await press('Space');
      }
      const released = await capture(`${group}-release`, 90);
      assert.deepEqual([names(released), released.lock, released.shots.length], [['paddle'], held.lock, 0]);
      assert.ok(!released.balls[0].held && released.balls[0].y < 571 && released.balls[0].vx * side < 0);
      assert.equal(released.balls[0].vx, aimed.balls[0].vx);
      await evaluate(`game.spawn(game.x, PADDLE_Y, 'laser')`);
      const laser = await capture(`${group}-laser`, 16);
      assert.ok(laser.timers.laser && !laser.timers.magnet);
      if (mouse) await click();
      else await press('Space');
      const fired = await capture(`${group}-fire`, 90);
      assert.deepEqual([names(fired), fired.lock, fired.shots.length], [['laser'], held.lock, 2]);
      await press('KeyP');
      await lock(false);
      const paused = await capture(`${group}-pause`, 2000, false);
      assert.deepEqual([paused.phase, paused.shots, paused.timers], ['paused', fired.shots, fired.timers]);
      await abilities(mouse);
    }
    profile.trusted = await evaluate('trusted');
    assert.ok(profile.trusted && requests.every(u => u.startsWith('file:')));
    assert.deepEqual(errors, []);
    console.log(style, group, 'encounters passed');
  } finally {
    save();
  }
}

for (const group of ['wide', 'compact', 'keyboard', 'mouse']) {
  test(`${style} ${group}: staged encounters`, () => withChrome(browser => exercise(browser, group)));
}

// Separate real-time routes: control only the draw stream before serving.
for (const mode of ['relaxed', 'arcade']) test(`${style} ${mode}: real-time escape`, () => withChrome(async ({ open, resize, press, click, moveBy, rect, evaluate, chooseOptions,
  screenshot, product, requests, errors }) => {
  const run = {
    method: 'Real-time with trusted captured input and controlled draws only. Not an unseeded campaign.',
    style, mode, product, requests, errors, samples: []
  };
  async function until(label, condition) {
    const end = Date.now() + 6000;
    let s;
    do {
      s = await evaluate(`({
        ms: performance.now(), phase: game.phase, reason: game.reason, level: game.level,
        score: game.score, lives: game.lives, x: game.x, ball: game.ball, portal: game.portal,
        returns: route.events.filter(e => e.name === 'paddle').length,
        locked: capture === 'locked' && document.pointerLockElement === arena, focus: document.hasFocus()
      })`);
      if (condition(s)) break;
      await wait(10);
    } while (Date.now() < end);
    run.samples.push({ label, ...s });
    assert.ok(condition(s) && s.locked && s.focus, label);
    return s;
  }
  try {
    await resize(800, 600);
    await open();
    await chooseOptions({ style, mode });
    run.page = await evaluate('[location.protocol, navigator.onLine, document.body.dataset.look, game.mode]');
    assert.deepEqual(run.page, ['file:', false, style, mode]);
    await evaluate(`(() => {
      const draws = [.05, .845];
      window.route = { events: [], draws: [], input: [] };
      game.random = () => {
        const draw = draws.shift() ?? .75;
        route.draws.push(draw);
        return draw;
      };
      const cue = game.cue;
      game.cue = (name, item) => {
        route.events.push({ ms: performance.now(), name, type: item?.type, score: game.score, skipped: item?.bricks?.length });
        cue(name, item);
      };
      for (const type of ['click', 'keydown', 'mousemove']) addEventListener(type, e => {
        route.input.push({ ms: performance.now(), type, trusted: e.isTrusted, dx: e.movementX, key: e.code });
      }, true);
    })()`);
    const scale = (await rect('#arena')).width / 640;
    await click('#action');
    const launch = await until('serve', s => s.phase === 'playing' && s.locked);
    await moveBy(Math.round((490 - launch.x) * scale));
    const returned = await until('first return', s => s.returns === 1);
    await moveBy(Math.round((428 - returned.x) * scale));
    const collected = await until('collected', s => s.portal?.side === 1);
    await moveBy(400);
    const entered = await until('entered', s => s.reason === 'escape');
    assert.deepEqual([entered.level, entered.score, entered.lives, entered.phase], [1, collected.score, 3, 'ready']);
    await wait(1100);
    const settled = await until('waiting', s => s.phase === 'ready' && s.ball.vy === 0);
    assert.deepEqual([settled.level, settled.score, settled.lives], [1, entered.score, 3]);
    writeFileSync(join(directory, `${mode}-realtime-waiting.png`), await screenshot());
    await press('Space');
    await until('served next board', s => s.phase === 'playing' && s.level === 1 && s.ball.y < 565);
    run.route = await evaluate('route');
    assert.ok(run.route.input.length && run.route.input.every(e => e.trusted));
    assert.deepEqual(run.route.events.filter(e => e.name === 'escape').map(e => e.skipped > 0), [true]);
    assert.ok(requests.every(u => u.startsWith('file:')));
    assert.deepEqual(errors, []);
    run.passed = true;
  } finally {
    run.route ??= await evaluate('window.route');
    writeFileSync(join(directory, `${mode}-realtime.json`), JSON.stringify(run, null, 2) + '\n');
  }
  console.log(style, mode, 'real-time controlled drop, exit and next serve passed');
}));
