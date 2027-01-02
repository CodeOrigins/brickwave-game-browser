import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { entry, looks, withChrome } from './chrome.mjs';
import { landing, targetFor } from './pilot.mjs';

const argv = process.argv.slice(2);
// Parallel package tours share the machine, which delays wall-clock audio; serial controls runs keep that check.
const wallClockQuiet = !argv.includes('--skip-wall-clock-quiet');
const [task, mode, directory, style = 'retro'] = argv.filter(arg => arg !== '--skip-wall-clock-quiet');
assert.ok(['controls', 'tour'].includes(task) && ['arcade', 'relaxed'].includes(mode) &&
  directory && looks.includes(style),
  `Usage: node tests\\browser\\playtest.mjs controls|tour relaxed|arcade output-directory [${looks.join('|')}] [--skip-wall-clock-quiet]`);
mkdirSync(directory, { recursive: true });
const viewport = mode === 'relaxed' ? [1440, 900] : [800, 600];
const record = { entry, task, mode, style, viewport, wallClockQuiet,
  launch: 'fresh Chrome profile, network offline before file: navigation' };
const save = (suffix, data) => writeFileSync(join(directory, `${mode}-${suffix}`), data);

// Observe trusted input, cue calls and the live master signal. Never change the clock or game state.
function observe() {
  const audio = { peak: 0, quietFrames: 0, quietPeak: 0, wallQuietPeak: 0 };
  const effects = { slow: { frames: 0, sum: 0 }, normal: { frames: 0, sum: 0 }, through: 0 };
  const timing = { frames: [], busyFrames: [], lockedMoveToPaddle: [] };
  const log = window.playLog = { events: [], draws: [], offers: [], input: [], locks: [], audio, effects, timing, motion: [], returns: 0 };
  const strip = window.contactStrip = document.createElement('canvas');
  strip.width = 144 * 6;
  strip.height = 144;
  const film = strip.getContext('2d');
  film.fillStyle = '#091427';
  film.fillRect(0, 0, strip.width, strip.height);
  const time = () => Math.round(performance.now());
  document.addEventListener('pointerlockchange', () => {
    log.locks.push({ ms: time(), element: document.pointerLockElement?.id ?? null, phase: game.phase, board: game.level + 1 });
  });
  for (const event of ['keydown', 'keyup', 'pointermove', 'pointerdown']) {
    addEventListener(event, e => {
      log.input.push([time(), e.type, e.code || [e.clientX, e.clientY], e.isTrusted]);
    });
  }
  let tap, previous, crop, pendingMove;
  addEventListener('mousemove', () => {
    if (document.pointerLockElement === arena && game.phase === 'playing' &&
        target !== null && Math.abs(target - game.x) > 1 && !pendingMove) {
      pendingMove = { ms: performance.now(), x: game.x };
    }
  });
  const samples = new Float32Array(1024);
  const random = game.random;
  game.random = () => {
    const draw = random();
    log.draws.push([time(), draw]);
    return draw;
  };
  const spawn = game.spawn.bind(game);
  game.spawn = (x, y, type) => {
    const before = game.drops.length;
    spawn(x, y, type);
    if (game.drops.length > before) log.offers.push({ ms: time(), board: game.level + 1, x, y, type });
  };
  const cue = game.cue;
  game.cue = (name, item) => {
    cue(name, item);
    if (!tap && sound.master) {
      tap = sound.context.createAnalyser();
      tap.fftSize = samples.length;
      sound.master.connect(tap);
    }
    const event = { ms: time(), clock: sound.context?.currentTime, name, board: game.level + 1, score: game.score };
    if (name === 'clear') {
      event.phase = game.phase;
      event.lives = game.lives;
    }
    if (name === 'paddle') {
      log.returns++;
      event.contact = +(item.x - game.x).toFixed(2);
      event.degrees = +(Math.atan2(item.vx, -item.vy) * 180 / Math.PI).toFixed(2);
      log.lastReturn = event;
    }
    if (name === 'catch' || name === 'open' || name === 'hazard' || name === 'deliver') {
      event.power = item.type;
      event.width = game.width;
      event.points = item.points;
    }
    if (name === 'brick') {
      event.brick = [item.type, item.x, item.y];
      event.cell = [item.row, item.col];
    }
    if (name === 'descend') event.formation = game.bricks.filter(b => b.descentHome !== undefined).map(b => [b.x, b.y]);
    if (item?.cause) event.cause = item.cause;
    if (item?.obstacle) event.obstacle = [item.obstacle.x, item.obstacle.y, item.x, item.y];
    if (name === 'warp') {
      event.entry = [item.entry.x, item.entry.y];
      event.exit = [item.exit.x, item.exit.y];
      event.ball = [item.x, item.y];
    }
    if (name === 'armor') event.bricksLeft = game.bricks.length;
    if (name === 'brick' && !crop) crop = { x: Math.round(game.ball.x) - 72, y: Math.round(game.ball.y) - 40 };
    if (name === 'brick' && game.timers.pierce && previous &&
      Math.abs(item.x + 24 - game.ball.x) <= 32 && Math.abs(item.y + 12 - game.ball.y) <= 20 &&
      previous.vx === game.ball.vx && previous.vy === game.ball.vy) effects.through++;
    log.events.push(event);
  };
  function listen(stamp) {
    if (game.phase === 'playing') {
      const { x, y, vx, vy } = game.ball;
      const elapsed = stamp - previous?.stamp;
      if (elapsed > 0) {
        timing.frames.push(+elapsed.toFixed(2));
        if (display.sparks.length >= 5 || game.drops.length) timing.busyFrames.push(+elapsed.toFixed(2));
      }
      if (pendingMove && pendingMove.x !== game.x) {
        timing.lockedMoveToPaddle.push(+(performance.now() - pendingMove.ms).toFixed(2));
        pendingMove = undefined;
      }
      if (crop && log.motion.length < 6 && (!log.motion.length || stamp - log.motion.at(-1).ms >= 30)) {
        film.drawImage(display.ctx.canvas, crop.x, crop.y, 144, 144, 144 * log.motion.length, 0, 144, 144);
        log.motion.push({ ms: stamp, x, y, sparks: display.sparks.length });
      }
      if (elapsed > 0 && elapsed < 100 && previous.events === log.events.length &&
        previous.ball === game.ball && !game.ball.held && !game.ball.boost && !game.ball.impactBoost && !game.timers.accelerate &&
        previous.rate === game.rate(game.ball)) {
        const speed = Math.hypot(x - previous.x, y - previous.y) * 1000 / elapsed;
        const bucket = game.timers.slow ? effects.slow : effects.normal;
        bucket.frames++;
        bucket.sum += speed / game.speed;
      }
      previous = { stamp, x, y, vx, vy, ball: game.ball, rate: game.rate(game.ball), events: log.events.length };
    } else {
      previous = undefined;
      pendingMove = undefined;
    }
    if (tap) {
      tap.getFloatTimeDomainData(samples);
      let peak = 0;
      for (const value of samples) peak = Math.max(peak, Math.abs(value));
      audio.peak = Math.max(audio.peak, peak);
      if (game.phase === 'playing' && time() - log.events.at(-1).ms > 600) {
        audio.wallQuietPeak = Math.max(audio.wallQuietPeak, peak);
        if (sound.context.currentTime - log.events.at(-1).clock > .6) {
          audio.quietFrames++;
          audio.quietPeak = Math.max(audio.quietPeak, peak);
        }
      }
    }
    requestAnimationFrame(listen);
  }
  listen();
}

function snapshot() {
  return {
    phase: game.phase, mode: game.mode, reason: game.reason, board: game.level + 1,
    style: document.body.dataset.look, selected: document.querySelector('[data-style][aria-pressed=true]').dataset.style,
    focus: document.hasFocus(), choicesEnabled: [...choices].every(b => !b.disabled),
    lock: document.pointerLockElement?.id ?? null, goal: target ?? game.x,
    lives: game.lives, score: game.score, width: game.width, x: game.x,
    speed: game.speed, ball: game.ball, balls: game.balls, drops: game.drops, timers: game.timers,
    reload: game.reload, portal: game.portal, shots: game.shots.length, escaped: game.escaped,
    bricks: game.bricks, sparks: display.sparks.length, shards: game.shards, courier: game.courier,
    shouldOpen: !game.sideOpen && game.abilities.sideStep === ABILITY_RETURNS.sideStep && !game.shiftBlocked(),
    returns: playLog.returns, lastReturn: playLog.lastReturn
  };
}

function checkReset(s) {
  assert.deepEqual([s.phase, s.reason, s.board, s.score, s.lives, s.mode, s.width, s.bricks.length, s.drops.length,
    s.lock, s.choicesEnabled], ['ready', 'start', 1, 0, 3, mode, 112, 41, 0, null, true]);
  assert.ok(Object.values(s.timers).every(v => v === 0));
  assert.deepEqual([s.shots, s.portal, s.escaped, s.balls], [0, null, false, [s.ball]]);
  return { phase: s.phase, board: s.board, lives: s.lives, score: s.score, bricks: s.bricks.length, style: s.style, mode: s.mode };
}

function summary(samples) {
  if (!samples.length) return null;
  const times = samples.toSorted((a, b) => a - b);
  return { n: times.length, median: times[Math.floor(times.length / 2)],
    p95: times[Math.ceil(times.length * .95) - 1], max: times.at(-1) };
}

await withChrome(async ({ open, product, resize, evaluate, screenshot, requests, resources, errors, rect, key, press, moveMouse, moveBy, click,
  chooseOptions }) => {
  await resize(...viewport);
  await open();
  await evaluate('document.fonts.ready.then(() => true)');
  record.browser = product;
  record.requests = requests;
  record.resources = resources;
  record.errors = errors;
  record.page = await evaluate(`[location.protocol, navigator.onLine, document.fonts.check('16px Wave')]`);
  assert.deepEqual(record.page, ['file:', false, true]);
  assert.ok(requests.every(url => url.startsWith('file:')));
  assert.deepEqual(errors, []);
  await evaluate(`(${observe})()`);
  const state = async () => {
    const s = await evaluate(`(${snapshot})()`);
    assert.ok(s.focus && s.style === style && s.selected === style && s.mode === mode);
    assert.equal(s.choicesEnabled, s.phase === 'ready' && s.reason === 'start');
    return s;
  };
  const capture = async label => save(`${label}.png`, await screenshot());
  const field = await rect('#board');
  assert.equal(field.width, field.height);
  async function until(predicate, label, limit = 8000) {
    const end = Date.now() + limit;
    do {
      const s = await state();
      if (predicate(s)) return s;
      await wait(10);
    } while (Date.now() < end);
    throw new Error(`Timeout: ${label}`);
  }
  const move = u => moveMouse(field.left + u * field.width / 640, field.top + field.height * .76);

  async function previewStyles() {
    await press('Digit3');
    const samples = record.styles = [];
    async function preview(expected, input) {
      const s = await evaluate(`({
        style: document.body.dataset.look, mode: game.mode,
        pressed: [...document.querySelectorAll('[data-style][aria-pressed=true]')].map(b => b.dataset.style),
        board: game.level + 1, phase: game.phase, score: game.score, atRest: game.ball.vy === 0,
        lock: document.pointerLockElement?.id ?? null, focus: document.hasFocus(),
        tile: [...display.ctx.getImageData(game.bricks[0].x + 24, game.bricks[0].y + 12, 1, 1).data],
        font: getComputedStyle(document.querySelector('h1')).fontFamily
      })`);
      samples.push({ input, ...s });
      assert.deepEqual([s.style, s.pressed, s.mode, s.board, s.phase, s.score, s.atRest, s.lock, s.focus],
        [expected, [expected], mode, entry === 'develop' ? 3 : 1, 'ready', 0, true, null, true]);
      assert.deepEqual(await rect('#board'), field);
      return s;
    }
    await click('#options-open');
    await click('[data-style="retro"]');
    const original = await preview('retro', 'mouse');
    await press('Tab');
    await press('Space');
    const modern = await preview('modern', 'Tab, Space');
    assert.notDeepEqual(modern.tile, original.tile);
    assert.notEqual(modern.font, original.font);
    await press('Tab', { shift: true });
    await press('Space');
    assert.deepEqual(await preview('retro', 'Shift+Tab, Space'), original);
    await click('[data-style="modern"]');
    assert.deepEqual(await preview('modern', 'mouse'), modern);
    for (const look of looks.slice(2)) {
      await press('Tab');
      await press('Space');
      const keyboard = await preview(look, 'Tab, Space');
      assert.notDeepEqual(keyboard.tile, modern.tile);
      await click(`[data-style="${look}"]`);
      assert.deepEqual(await preview(look, 'mouse'), keyboard);
    }
    await click('[data-style="retro"]');
    assert.deepEqual(await preview('retro', 'mouse'), original);
    await click('#options-dialog [autofocus]');
    if (entry === 'develop') {
      await click('#restart');
      await click('#confirm-restart');
    }
  }

  async function controls() {
    await capture('launch');
    const shots = record.shots = [];
    for (const [i, start] of [320, 120, 200].entries()) {
      await move(start);
      await until(s => Math.abs(s.x - start) < 1, 'place serve');
      await press('Space');
      const descent = await until(s => s.ball.vy > 0 && s.ball.y > 275, 'first descent');
      const x = landing(descent.ball);
      let correctionMs;
      if (i === 0) {
        await key('ArrowRight', 'keyDown');
        await until(s => s.x >= 583, 'right limit');
        await key('ArrowRight', 'keyUp');
      } else {
        await move(x);
        if (i === 2) {
          const late = await until(s => (572 - s.ball.y) / s.ball.vy < .16, 'late correction');
          correctionMs = Math.round((572 - late.ball.y) / late.ball.vy * 1000);
          await move(x - 50);
        }
      }
      const shot = await until(s => s.returns === i + 1, 'paddle return');
      shots.push({ ...shot.lastReturn, correctionMs });
      if (i === 0) {
        const first = await evaluate('playLog.events.find(e => e.name === "brick")');
        record.firstDescentMs = shot.lastReturn.ms - first.ms;
        record.speed = shot.speed;
        await key('ArrowLeft', 'keyDown');
        await until(s => s.x < 350, 'left motion');
        await key('ArrowLeft', 'keyUp');
        const from = (await state()).x;
        await move(60);
        await wait(85);
        const anchored = (await state()).x;
        await move(130);
        await wait(90);
        const pointer = (await state()).x;
        await key('ArrowLeft', 'keyDown');
        await until(s => s.x < pointer - 35, 'back to keys');
        await key('ArrowLeft', 'keyUp');
        const keyboard = (await state()).x;
        record.handoff = { from, anchored, pointer, keyboard };
        assert.ok(Math.abs(from - anchored) < 1 && Math.abs(pointer - from - 70) < 1);
        await press('KeyP');
        const paused = await state();
        await wait(140);
        assert.equal(paused.phase, 'paused');
        assert.deepEqual((await state()).ball, paused.ball);
        await press('KeyM');
        assert.equal(await evaluate('sound.master.gain.value'), 0);
        await press('KeyM');
        assert.equal(await evaluate('sound.master.gain.value'), 1);
        await press('KeyP');
        await move(770);
        await until(s => s.x > 583, 'outside court');
        await move(320);
        record.reenteredAt = (await until(s => Math.abs(s.x - 320) < 1, 're-enter center', 600)).x;
      }
      const incoming = await until(s => s.ball.vy > 0 && s.ball.y > 275, 'deliberate miss');
      await move(landing(incoming.ball) < 320 ? 575 : 65);
      const missed = await until(s => s.phase !== 'playing', 'lose life');
      assert.equal(missed.lives, 2 - i);
    }
    assert.ok(shots[0].degrees < -50 && Math.abs(shots[1].degrees) < 3 && shots[2].degrees > 50);
    const lost = await state();
    assert.equal(lost.phase, 'lost');
    record.loss = { lives: lost.lives, score: lost.score };
    await capture('loss');
    await click('#action');
    record.restart = checkReset(await state());

    record.boardKeys = [];
    for (const key of [2, 1, 3]) {
      await press(`Digit${key}`);
      const board = entry === 'develop' ? key : 1;
      const s = await state();
      assert.deepEqual([s.board, s.phase, s.ball.vy, s.mode, s.score, s.lives],
        [board, 'ready', 0, mode, 0, 3]);
      assert.deepEqual(s.bricks, await evaluate(`makeBricks(${board - 1})`));
      const name = await evaluate('document.querySelector("#name").textContent');
      assert.equal(name, ['First Light', 'Crosswinds', 'Nightfall'][board - 1]);
      record.boardKeys.push({ key, name });
    }
    await capture(entry === 'develop' ? 'preview' : 'unchanged');
    await press('Space');
    await press('Digit1');
    const launched = await state();
    assert.equal(launched.board, entry === 'develop' ? 3 : 1);
    assert.equal(launched.phase, 'playing');
  }

  async function tour() {
    // Controls cover a cold serve. Exercise unmute before this rally so the wall-clock
    // silence check measures cue tails, not the time it takes to open the device.
    await press('KeyM');
    assert.equal(await evaluate('sound.enabled'), false);
    const unmute = Date.now();
    await press('KeyM');
    const ready = 'sound.enabled && sound.context?.state === "running" && sound.context.currentTime > 0';
    for (let i = 0; i < 120 && !await evaluate(ready); i++) await wait(10);
    assert.ok(await evaluate(ready), 'Audio clock did not start after unmute');
    record.unmuteMs = Date.now() - unmute;
    checkReset(await state());

    const boards = record.boards = [];
    const captures = record.captures = [];
    let expected = 0;
    let dropSaved = false;
    let burstSaved = false;
    const start = Date.now();
    while (boards.length < 3) {
      const initial = await state();
      const targets = initial.bricks.filter(b => b.hp);
      const base = targets.reduce((sum, b) => sum + 100 + 50 * (b.hp - 1), 0);
      assert.equal(initial.board, boards.length + 1);
      if (mode === 'relaxed' && initial.board > 1) await capture(`board-${initial.board}`);
      if (initial.phase === 'ready') await click(initial.lock ? undefined : '#action');
      await until(s => s.phase === 'playing' && s.lock === 'arena', 'locked launch');
      let s;
      do {
        assert.ok(Date.now() - start < 510000, 'tour exceeded 510 seconds');
        await wait(24);
        s = await state();
        if (s.phase === 'lost') throw new Error('Pilot lost the game');
        if (s.phase === 'ready' && s.reason === 'miss') {
          assert.equal(s.lock, 'arena');
          await press('Space');
          continue;
        }
        if (s.phase !== 'playing' || s.board !== initial.board) break;
        if (s.shouldOpen) await press('KeyC');
        else if (s.timers.laser && !s.reload && !s.balls.some(b => b.held)) await press('Space');
        const next = targetFor(s);
        if (next !== null) {
          const origin = (s.goal - s.x) * (next - s.goal) < 0 ? s.x : s.goal;
          const dx = Math.round((next - origin) * field.width / 640);
          if (dx) await moveBy(dx);
        }
        let label;
        if (!dropSaved && s.drops.length && s.sparks >= 5 && s.ball.y < 270) {
          label = 'drop';
          dropSaved = true;
        } else if (!burstSaved && s.timers.pierce > 0 && s.sparks >= 9 && s.ball.y < 270) {
          label = 'burst';
          burstSaved = true;
        }
        if (label) {
          await capture(label);
          captures.push({ label, board: s.board, score: s.score, sparks: s.sparks, drops: s.drops.length, ball: s.ball, timers: s.timers });
        }
      } while (true);
      if (s.phase === 'won') s = await until(s => !s.lock, 'victory release');
      else assert.equal(s.lock, 'arena');
      // A Laser key can land just after the clear and legitimately serve before our next poll.
      let fastServe;
      if (s.phase === 'playing') {
        const [clear, launch] = await evaluate(`playLog.events.filter(e => e.board === ${s.board}).slice(0, 2)`);
        assert.deepEqual([s.board, s.reason, clear.name, clear.phase, clear.score, clear.lives, launch.name],
          [initial.board + 1, 'clear', 'clear', 'ready', s.score, s.lives, 'launch']);
        fastServe = { clear, launch };
      }
      const events = await evaluate(`playLog.events.filter(e => e.board === ${initial.board})`);
      const caught = events.filter(e => e.name === 'catch' || e.name === 'open').map(e => e.power);
      const hits = events.filter(e => e.name === 'brick');
      const broken = new Set(hits.map(e => e.cell.join())).size;
      expected += base + caught.length * 100 + events.filter(e => e.name === 'deliver').reduce((sum, e) => sum + e.points, 0);
      boards.push({ board: initial.board, bricks: initial.bricks.length, targets: targets.length, broken,
        rebroken: hits.length - broken, armor: targets.filter(b => b.hp > 1).length,
        hazards: events.filter(e => e.name === 'hazard').map(e => e.power),
        caught, base, cumulative: s.score, lives: s.lives, phase: s.phase, reason: s.reason, lock: s.lock, fastServe });
      assert.ok(!s.escaped);
      assert.equal(broken, targets.length);
      assert.equal(s.score, expected);
      assert.equal(fastServe ? fastServe.clear.phase : s.phase, boards.length === 3 ? 'won' : 'ready');
      if (!fastServe) await wait(650);
    }
    record.seconds = Math.round((Date.now() - start) / 1000);
    assert.match(await evaluate('document.querySelector("#detail").textContent'), /^All three boards cleared/);
    await capture('victory');
    await press('Space');
    record.restart = checkReset(await state());
  }

  try {
    record.defaultStyle = await evaluate('document.body.dataset.look');
    assert.equal(record.defaultStyle, 'retro');
    await chooseOptions({ mode });
    if (task === 'controls') await previewStyles();
    await chooseOptions({ style });
    assert.ok(await evaluate('game === campaign'));
    checkReset(await state());
    if (task === 'controls') await controls();
    else await tour();
    assert.deepEqual(errors, []);
    assert.ok(requests.every(url => url.startsWith('file:')));
    const backgrounds = { retro: ['dusk', 'lake'], modern: ['current', 'undertow'],
      realistic: ['walnut', 'lacquer'], 'tech-noir': ['workshop', 'glass'] };
    for (const image of backgrounds[style]) assert.ok(requests.includes(`file:${image}.png`));
    assert.ok(resources.every(r => r.finished && r.status === 200), 'Unfinished or failed local load');
    assert.equal(requests.filter(r => r === 'file:index.html').length, 1);
    record.audioState = await evaluate('sound.context.state');
    assert.equal(record.audioState, 'running');
    const { audio, input, draws, offers, events, effects, locks, timing, motion } = await evaluate('playLog');
    record.random = { count: draws.length, distinct: new Set(draws.map(([, draw]) => draw)).size };
    assert.ok(record.random.distinct > 1 && draws.every(([, d]) => d >= 0 && d < 1));
    record.offered = [...new Set(offers.map(d => d.type))];
    assert.ok(!offers.some(d => d.board === 3 && d.type === 'portal'));
    record.timingMs = Object.fromEntries(Object.entries(timing).map(([key, times]) => [key, summary(times)]));
    assert.ok(record.timingMs.busyFrames && (task !== 'tour' || record.timingMs.lockedMoveToPaddle));
    assert.equal(motion.length, 6);
    record.motion = motion;
    const strip = await evaluate('contactStrip.toDataURL().split(",")[1]');
    save(`${task}-motion.png`, Buffer.from(strip, 'base64'));
    record.locks = locks;
    assert.deepEqual(locks.map(l => l.element), task === 'tour' ? ['arena', null] : []);
    record.audio = audio;
    assert.ok(audio.peak > .01 && audio.quietFrames > 0 && audio.quietPeak < .001);
    if (wallClockQuiet) assert.ok(audio.wallQuietPeak < .001, `Wall-clock quiet peak ${audio.wallQuietPeak}`);
    assert.ok(input.length && input.every(e => e[3]));
    record.inputCount = input.length;
    record.cues = {};
    for (const e of events) record.cues[e.name] = (record.cues[e.name] || 0) + 1;
    for (const e of events.filter(e => e.name === 'warp')) {
      assert.deepEqual(e.ball, [e.exit[0] + 24, e.exit[1] + 33]);
    }
    if (task === 'tour') {
      record.effects = {
        wide: events.find(e => e.power === 'wide' && e.name === 'catch')?.width ?? null,
        normalRatio: effects.normal.sum / effects.normal.frames,
        slowRatio: effects.slow.frames ? effects.slow.sum / effects.slow.frames : null,
        piercingHitsWithoutReversal: effects.through
      };
      // Unseeded tours verify progression, not the availability of a particular contact.
      if (record.effects.wide !== null) assert.equal(record.effects.wide, 164);
      assert.ok(Math.abs(record.effects.normalRatio - 1) < .01);
      if (record.effects.slowRatio !== null) assert.ok(Math.abs(record.effects.slowRatio - .72) < .01);
    }
    record.passed = true;
    console.log(mode, task, record.firstDescentMs ?? record.seconds, record.cues, 'reset OK');
  } finally {
    save(`${task}-trace.json`, JSON.stringify(await evaluate('playLog')));
    save(`${task}.json`, JSON.stringify(record, null, 2) + '\n');
  }
});
