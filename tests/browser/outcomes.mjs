import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { entry, looks, withChrome } from './chrome.mjs';

const [directory, style] = process.argv.slice(2);
assert.ok(directory && looks.includes(style), `Usage: node tests\\browser\\outcomes.mjs output-directory ${looks.join('|')}`);
mkdirSync(directory, { recursive: true });

// Only the fixture and frame clock are staged. Hit detection, outcomes, painting and input are the game's.
function instrument(development) {
  let clock = 0, last, tile;
  game.random = () => .99;
  const log = window.probe = { events: [], resets: 0, trusted: true };
  const cue = game.cue;
  game.cue = (name, item) => {
    log.events.push({ name, clock, phase: game.phase, board: game.level + 1, score: game.score, lives: game.lives,
      from: item?.paddle && { x: item.paddle.x, width: item.paddle.width, level: item.level,
        brick: item.brick, side: item.portal?.side, remaining: item.bricks.length } });
    cue(name, item);
  };
  if (development) {
    preview.random = game.random;
    preview.cue = game.cue;
  }
  const reset = game.restart.bind(game);
  game.restart = level => {
    log.resets++;
    reset(level);
  };
  for (const type of ['click', 'keydown', 'keyup']) {
    addEventListener(type, e => { log.trusted &&= e.isTrusted; }, true);
  }
  window.tick = ms => {
    while (ms > 16) {
      render(clock += 16);
      ms -= 16;
    }
    render(clock += ms);
  };
  window.tickBeforePaint = ms => {
    const draw = display.draw;
    display.draw = () => {};
    try {
      tick(ms);
    } finally {
      display.draw = draw;
    }
  };
  window.stage = name => {
    last = tile = null;
    game.timers.wide = 3;
    game.x = name === 'loss' ? SIZE - game.width / 2 : game.width / 2;
    if (name === 'escape') {
      game.collect({ x: game.x, y: PADDLE_Y, type: 'portal' });
      game.x = SIZE - game.width / 2 - 1;
      display.reset();
    } else if (name === 'miss' || name === 'loss') {
      if (name === 'loss') game.lives = 1;
      Object.assign(game.ball, { x: 320, y: SIZE + RADIUS - 1, vx: 0, vy: game.speed });
    } else {
      if (name === 'win' && game.startLevel === 0) {
        game.timers.pierce = 2;
        tile = game.bricks.find(hasArmor);
        game.damage(tile); // Stage the last layer, not a one-hit kill through intact armor.
        display.reset();
      } else {
        tile = game.level === 1 ? game.bricks.find(b => b.power) : game.bricks.findLast(b => b.hp === 1);
      }
      game.bricks = [tile];
      Object.assign(game.ball, { x: tile.x + BRICK_W / 2, y: tile.y + BRICK_H + RADIUS + 1, vx: 0, vy: -game.speed });
    }
    updatePanel();
    tick(0);
    log.events = [];
    log.resets = 0;
    return display.motion.duration[name];
  };
  window.read = () => {
    const rgba = display.ctx.getImageData(0, 0, SIZE, SIZE).data;
    const alpha = (x, y) => rgba[4 * (Math.round(y) * SIZE + Math.round(x)) + 3];
    const span = [];
    for (let x = 0; x < SIZE; x++) if (alpha(x, PADDLE_Y + 8) > 230) span.push(x);
    let changed = 0, fragments = 0;
    const bounds = [SIZE, SIZE, 0, 0], changes = [];
    for (let i = 0; i < rgba.length; i += 4) {
      const y = Math.floor(i / (4 * SIZE));
      if (last && (Math.abs(last[i] - rgba[i]) > 3 || Math.abs(last[i + 1] - rgba[i + 1]) > 3 ||
        Math.abs(last[i + 2] - rgba[i + 2]) > 3 || Math.abs(last[i + 3] - rgba[i + 3]) > 3)) {
        const x = i / 4 % SIZE;
        changed++;
        bounds[0] = Math.min(x, bounds[0]);
        bounds[1] = Math.min(y, bounds[1]);
        bounds[2] = Math.max(x, bounds[2]);
        bounds[3] = Math.max(y, bounds[3]);
        if (changes.length < 3) changes.push([x, y, [...last.slice(i, i + 4)], [...rgba.slice(i, i + 4)]]);
      }
      if (rgba[i + 3] > 220 && y >= 500 && (y < PADDLE_Y - 2 || y >= PADDLE_Y + PADDLE_H + 4)) fragments++;
    }
    last = rgba;
    // Sample the solid face inside the possible capsule footprint, not a translucent facet.
    const offset = tile && ((tile.y + 6) * SIZE + tile.x + 37) * 4;
    return {
      clock, phase: game.phase, reason: game.reason, board: game.level + 1, lives: game.lives, score: game.score,
      x: game.x, width: game.width, ball: { ...game.ball }, bricks: game.bricks.length, escaped: game.escaped,
      opaqueTiles: game.bricks.filter(b => alpha(b.x + 24, b.y + 12) > 230).length,
      tile: tile && [...rgba.slice(offset, offset + 4)], armored: !!tile && hasArmor(tile),
      span: [span[0], span.at(-1), span.length],
      changed, bounds: changed ? bounds : null, changes, fragments, message: document.querySelector('#message').textContent,
      detail: document.querySelector('#detail').textContent, action: promptBox.hidden ? null : actionButton.textContent.trim(),
      scoreText: document.querySelector('#score').textContent, destination: document.querySelector('#name').textContent,
      focus: document.hasFocus(), lock: document.pointerLockElement?.id ?? null, style: document.body.dataset.look,
      active: document.activeElement?.id, resets: log.resets, events: log.events.map(e => e.name)
    };
  };
  tick(0);
}

const kinds = ['miss', 'loss', 'clear', 'win', 'escape'];
const terminal = kind => kind === 'loss' || kind === 'win';
const hit = kind => kind === 'clear' || kind === 'win';
const expected = kind => hit(kind) ? ['brick', kind] : [kind];

function checkResult(kind, before, end) {
  assert.ok(end.focus);
  assert.deepEqual(end.events, expected(kind));
  assert.equal(end.score, before.score + (hit(kind) ? 100 : 0) + (before.armored ? 50 : 0));
  assert.equal(Number(end.scoreText), end.score);
  assert.equal(end.board, before.board + (kind === 'clear' || kind === 'escape' ? 1 : 0));
  assert.equal(end.lives, before.lives - (kind === 'miss' || kind === 'loss' ? 1 : 0));
  assert.equal(end.escaped, before.escaped || kind === 'escape');
  assert.equal(end.lock, terminal(kind) ? null : before.lock);
  assert.equal(end.resets, 0);
  if (terminal(kind)) {
    assert.deepEqual([end.phase, end.action, end.span[2]], [kind === 'win' ? 'won' : 'lost', 'Play again', 0]);
    assert.ok(end.detail.includes(String(end.score)));
  } else {
    assert.deepEqual([end.phase, end.reason, end.action, end.ball.vy], ['ready', kind, 'Launch', 0]);
    assert.equal(end.opaqueTiles, end.bricks);
    assert.ok(end.span[0] < end.x && end.span[1] > end.x && Math.abs(end.span[2] - end.width) <= 4);
    if (kind === 'miss') assert.equal(end.bricks, before.bricks);
    else assert.ok(end.detail.includes(end.destination) && end.bricks > 1);
  }
}

function descentFrame() {
  const ctx = display.ctx;
  const marks = makeBricks(2).filter(b => b.descentHome !== undefined);
  const face = (brick, y) => ctx.getImageData(brick.x + 10, y + 12, 1, 1).data[3] > 230;
  return { ...read(), cause: game.missCause, outcome: display.outcome?.name,
    home: marks.map(b => face(b, b.y)),
    danger: marks.map(b => face(b, DESCENT_LINE - BRICK_H - BRICK_PITCH)),
    bottom: marks.map(b => face(b, DESCENT_LINE - BRICK_H)),
    actual: game.bricks.filter(b => b.descentHome !== undefined).map(b => b.y) };
}

const record = {
  entry, style, profiles: [], sequences: {}, skips: [], reduced: {}, recovery: {},
  method: 'Staged approaches, 16 ms max virtual frames, trusted CDP input. Game cues, not audio. Changed pixels: any RGBA component difference >3. Span: first, last and count at y=588, alpha >230.'
};

// Separate the interruption groups: Chrome throttles rapid repeated lock requests in one profile.
async function exercise({ product, resize, send, open, key, press, click, rect, evaluate, screenshot, requests, errors,
  chooseOptions, prepareBoard, stageBoard }, group) {
  const profile = { product, group, requests, errors };
  record.profiles.push(profile);
  const save = () => writeFileSync(join(directory, 'outcomes.json'), JSON.stringify(record, null, 2) + '\n');
  const read = (ms = 0) => evaluate(`(${ms} && tick(${ms}), read())`);
  const select = style => chooseOptions({ style });
  async function until(condition) {
    for (let i = 0; i < 100; i++) {
      if (await evaluate(condition)) return;
      await wait(20);
    }
    assert.fail(condition);
  }
  const lock = locked => until(`document.hasFocus() && document.pointerLockElement === ${locked ? 'arena' : 'null'}`);
  async function shot(label) {
    const { x, y, width, height } = await rect('#arena');
    const { data } = await send('Page.captureScreenshot', { format: 'png', clip: { x, y, width, height, scale: 1 } });
    writeFileSync(join(directory, label + '.png'), Buffer.from(data, 'base64'));
  }
  async function start(kind, locked, fresh = true) {
    if (fresh) {
      await evaluate('restart()');
      await lock(false);
      if (kind === 'win') await prepareBoard(3);
    }
    if (locked) await click(await evaluate('!!document.pointerLockElement') ? undefined : '#action');
    else await press('Space');
    await lock(locked);
    assert.equal(await evaluate('game.phase'), 'playing');
    const duration = await evaluate(`stage('${kind}')`);
    if (kind === 'escape') await key('ArrowRight', 'keyDown');
    return duration;
  }
  async function strike(kind, locked) {
    await evaluate('tick(16)');
    if (kind === 'escape') await key('ArrowRight', 'keyUp');
    await lock(locked && !terminal(kind));
  }
  async function sequence(kind, label, locked) {
    const duration = await start(kind, locked, false);
    const before = await read();
    const row = record.sequences[label] = { duration, before, frames: [] };
    await shot(`${label}-before`);
    await strike(kind, locked);
    row.cues = await evaluate('probe.events');
    let previous = 0;
    for (const fraction of [0, .2, .4, .6, .8, 1, 1.3]) {
      const ms = Math.round(fraction * duration);
      const frame = await read(ms - previous);
      previous = ms;
      row.frames.push({ ms, ...frame });
      if (fraction <= 1) await shot(`${label}-${ms}`);
    }
    const [first, early, middle] = row.frames;
    const settled = row.frames.at(-1);
    if (kind === 'escape') {
      assert.equal(row.cues[0].from.side, 1);
      assert.equal(row.cues[0].from.remaining, before.bricks);
      assert.ok(Math.abs(first.span[0] - before.span[0]) <= 1);
      assert.ok(first.span[0] < early.span[0] && early.span[0] < middle.span[0]);
      assert.ok(early.span[2] > middle.span[2] && middle.span[2] < before.width / 2);
      assert.equal(settled.message, 'Escaped!');
    } else assert.deepEqual(first.span, before.span);
    assert.ok(before.width === 164 && Math.abs(first.span[2] - before.width) <= 4);
    assert.deepEqual(first.tile, before.tile);
    assert.ok(early.changed > 50 && middle.changed > 50);
    if (kind === 'miss' || kind === 'loss') assert.ok(early.fragments > 60 && early.span[2] < before.width);
    if (kind === 'clear') assert.ok(first.opaqueTiles <= 1 && middle.opaqueTiles < settled.bricks);
    if (kind === 'win') assert.match(settled.detail, before.escaped ? /^Final board cleared/ : /^All three boards cleared/);
    for (const frame of row.frames) {
      assert.deepEqual([frame.phase, frame.board, frame.score, frame.lives, frame.action, frame.events],
        [settled.phase, settled.board, settled.score, settled.lives, settled.action, expected(kind)]);
    }
    assert.equal(settled.changed, 0);
    checkResult(kind, before, settled);
    save();
  }
  async function skip(kind, input, locked, fraction) {
    const duration = await start(kind, locked);
    const before = await read();
    if (fraction < 0) {
      await evaluate('tickBeforePaint(16)');
      if (kind === 'escape') await key('ArrowRight', 'keyUp');
    } else await strike(kind, locked);
    const at = await read(Math.round(Math.max(0, fraction) * duration));
    assert.deepEqual(at.events, expected(kind));
    if (input === 'Space') await press('Space');
    else await click(at.lock ? undefined : '#action');
    await lock(!terminal(kind) && (locked || input === 'click'));
    const immediate = await read();
    const first = await read(16);
    const late = await read(duration + 200);
    record.skips.push({ kind, input, locked, fraction, before, at, immediate, first, late });
    for (const state of [immediate, first, late]) {
      assert.ok(state.focus);
      assert.equal(state.lock, immediate.lock);
      assert.deepEqual(state.events.filter(e => kinds.includes(e) || e === 'launch'),
        terminal(kind) ? [kind] : [kind, 'launch']);
      if (terminal(kind)) {
        assert.deepEqual([state.phase, state.board, state.lives, state.score, state.resets, state.lock],
          ['ready', 1, 3, 0, 1, null]);
      } else {
        assert.deepEqual([state.phase, state.board, state.lives, state.resets], ['playing', at.board, at.lives, 0]);
      }
    }
    assert.equal(first.opaqueTiles, first.bricks);
    assert.ok(first.span[0] < first.x && first.x < first.span[1]);
    if (terminal(kind)) assert.equal(late.changed, 0);
    else assert.ok(first.ball.y < immediate.ball.y && first.ball.vy < 0);
    if (kind === 'win' && fraction >= 0) assert.match(at.detail, /^Final board cleared/);
  }
  async function descent(kind, interrupted) {
    const loss = kind === 'loss';
    await resize(...(loss ? [320, 620] : [800, 600]));
    await stageBoard(2);
    await press('Space');
    const initial = await evaluate(`(() => {
      const marks = game.bricks.filter(b => b.descentHome !== undefined);
      game.lives = ${loss ? 1 : 3};
      for (const b of marks) b.y = DESCENT_LINE - BRICK_H - BRICK_PITCH;
      Object.assign(game.ball, { x: game.x, y: PADDLE_Y - RADIUS - .5, vx: 0, vy: game.speed });
      probe.events = [];
      probe.resets = 0;
      tick(0);
      return marks.map(b => b.descentHome);
    })()`);
    const readScene = (ms = 0) => evaluate(`(${ms} && tick(${ms}), (${descentFrame})())`);
    const duration = await evaluate(`display.motion.duration.${kind}`);
    const label = `descent-${kind}${interrupted ? '-skip' : ''}`;
    const capture = async phase => writeFileSync(join(directory, `${label}-${phase}.png`), await screenshot());
    const before = await readScene();
    assert.ok(before.danger.every(Boolean) && before.home.every(value => !value));
    if (!interrupted) await capture('danger');
    await evaluate(interrupted ? 'tickBeforePaint(16)' : 'tick(16)');
    const hit = await readScene();
    assert.deepEqual([hit.lives, hit.phase, hit.cause, hit.outcome, hit.actual, hit.events],
      [loss ? 0 : 2, loss ? 'lost' : 'ready', 'descent', kind, initial, ['paddle', 'descend', kind]]);
    assert.match(loss ? hit.detail : hit.message, /limit/i);
    const frames = [hit];
    if (interrupted) {
      await press('Space');
      frames.push(await readScene(16), await readScene(duration + 200));
      for (const frame of frames.slice(1)) {
        assert.equal(frame.outcome, undefined);
        assert.deepEqual([frame.lives, frame.phase, frame.resets, frame.actual],
          loss ? [3, 'ready', 1, []] : [2, 'playing', 0, initial]);
        assert.deepEqual(frame.events.slice(0, 3), hit.events);
        assert.equal(frame.events.filter(e => e === kind).length, 1);
      }
    } else {
      assert.ok(hit.bottom.every(Boolean) && hit.home.every(value => !value), 'First paint must show the breach');
      await capture('first-paint');
      const early = await readScene(Math.round(duration * .16));
      const middle = await readScene(Math.round(duration * .30));
      const settled = await readScene(duration);
      frames.push(early, middle, settled);
      assert.ok(early.bottom.every(Boolean) && middle.home.every(Boolean) && settled.home.every(Boolean));
      assert.ok(settled.bottom.every(value => !value) && settled.outcome === undefined);
      for (const { phase, lives, events, actual } of frames) {
        assert.deepEqual([phase, lives, events, actual], [hit.phase, hit.lives, hit.events, initial]);
      }
      await capture('reset');
    }
    record.descent[label] = { before, frames };
  }
  try {
    await resize(800, 600);
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      window.requestAnimationFrame = f => { window.render = f; };
      // Use one canvas readback backend from the first frame to the last.
      const readbackContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, options) {
        return readbackContext.call(this, kind, kind === '2d' ? { ...options, willReadFrequently: true } : options);
      };
    ` });
    await open();
    await select(style);
    await evaluate(`(${instrument})(${entry === 'develop'})`);
    assert.deepEqual(await evaluate('[location.protocol,navigator.onLine,document.body.dataset.look]'), ['file:', false, style]);
    if (group === 'sequences') {
      await sequence('miss', 'miss', false);
      await sequence('clear', 'board2', true);
      await sequence('clear', 'board3', true);
      await sequence('win', 'win', true);
      await press('Space');
      await sequence('loss', 'loss', true);
      await click('#action');
      record.replay = await read(1500);
      assert.deepEqual([record.replay.phase, record.replay.score, record.replay.resets], ['ready', 0, 1]);
    }
    if (group === 'escape') {
      await sequence('escape', 'exit', true);
      await sequence('clear', 'after-exit', true);
      await sequence('win', 'escaped-win', true);
    }
    for (const kind of { sequences: ['miss', 'loss'], escape: ['escape'], recovery: ['clear', 'win'] }[group]) {
      await skip(kind, 'Space', false, -1); // Event emitted, no paint yet.
      await skip(kind, 'click', true, 0);
      await skip(kind, 'Space', true, .3);
      await skip(kind, 'click', false, .35);
    }
    profile.trusted = await evaluate('probe.trusted');
    assert.ok(profile.trusted && requests.every(url => url.startsWith('file:')));
    if (group !== 'recovery') return;

    await start('miss', false);
    await strike('miss', false);
    await read(105);
    await click('#restart');
    await click('#confirm-restart');
    const other = looks[(looks.indexOf(style) + 1) % looks.length];
    await select(other);
    const reset = await read(16);
    const afterSwitch = await read(1600);
    record.recovery.switch = { reset, afterSwitch };
    assert.deepEqual([afterSwitch.style, afterSwitch.phase, afterSwitch.board, afterSwitch.lives, afterSwitch.score,
      afterSwitch.resets, afterSwitch.changed], [other, 'ready', 1, 3, 0, 1, 0]);
    await select(style);
    await start('clear', true);
    await strike('clear', true);
    const beforeResize = await read(140);
    await resize(1440, 900);
    const resized = await read(140);
    assert.ok(resized.changed > 50 && resized.lock === 'arena');
    const { targetInfo } = await send('Target.getTargetInfo');
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    await send('Target.activateTarget', { targetId });
    await until('document.hidden && !document.hasFocus() && !document.pointerLockElement');
    const away = await read();
    await send('Target.activateTarget', { targetId: targetInfo.targetId });
    await send('Target.closeTarget', { targetId });
    await lock(false);
    const restored = await read(1500);
    record.recovery.focus = { beforeResize, resized, away, restored };
    assert.deepEqual([restored.changed, restored.board, restored.phase, restored.events], [0, 2, 'ready', ['brick', 'clear']]);

    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await until(`matchMedia('(prefers-reduced-motion: reduce)').matches`);
    for (const kind of kinds) {
      const duration = await start(kind, false);
      const before = await read();
      await strike(kind, false);
      const first = await read();
      const middle = await read(250);
      const late = await read(duration);
      record.reduced[kind] = { before, first, middle, late };
      checkResult(kind, before, first);
      assert.deepEqual([middle.changed, late.changed, late.events], [0, 0, expected(kind)]);
    }
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    await until(`!display.reduced.matches`);
    record.descent = {};
    for (const kind of ['miss', 'loss']) for (const interrupted of [false, true]) await descent(kind, interrupted);
    profile.trusted = await evaluate('probe.trusted');
    assert.ok(profile.trusted && requests.every(url => url.startsWith('file:')));
  } finally {
    save();
  }
}

for (const group of ['sequences', 'escape', 'recovery']) await withChrome(browser => exercise(browser, group));
console.log(style, Object.keys(record.sequences).length, 'sequences,', record.skips.length, 'interruptions, recovery and reduced motion checked');
for (const profile of record.profiles) assert.deepEqual(profile.errors, []);
