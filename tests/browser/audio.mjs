import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { looks, withChrome } from './chrome.mjs';
import { pickLab } from './lab-ui.mjs';

const [directory, retro, modern, pinball, industrial] = process.argv.slice(2);
assert.ok(directory && retro && modern,
  'Usage: node tests\\browser\\audio.mjs output-directory retro-signals modern-signals [pinball-signals industrial-signals]');
const sources = { retro, modern, pinball: pinball ?? join(retro, '..', 'pinball'),
  industrial: industrial ?? join(retro, '..', 'industrial') };
mkdirSync(directory, { recursive: true });
const save = (file, data) => writeFileSync(join(directory, file), JSON.stringify(data, null, 2) + '\n');

function reference(dir, group = 'cues') {
  const { cues, rate, style } = JSON.parse(readFileSync(join(dir, group === 'cues' ? 'signals.json' : `${group}.json`)));
  assert.equal(sources[style], dir);
  const wav = readFileSync(join(dir, `${group}.wav`));
  return name => {
    const first = 44 + Math.round(cues[name].offsetMs * rate / 1000) * 2;
    return { rate, samples: Array.from({ length: rate / 10 }, (_, i) => wav.readInt16LE(first + 2 * i) / 32767) };
  };
}
const banksFor = group => Object.fromEntries(looks.map(style => [style, reference(sources[style], group)]));
const references = banksFor('cues');
const proposals = banksFor('lab');

// Compare 100 ms of actual output, allowing 0.25 ms of alignment uncertainty.
function correlations(samples, start, rate, ref) {
  const radius = Math.ceil(rate / 4000);
  const scores = [];
  for (let shift = -radius; shift <= radius; shift++) {
    let xy = 0, xx = 0, yy = 0;
    for (const [i, x] of ref.samples.entries()) {
      const y = samples[start + shift + Math.round(i * rate / ref.rate)] ?? 0;
      xy += x * y;
      xx += x * x;
      yy += y * y;
    }
    scores.push(yy ? xy / Math.sqrt(xx * yy) : 0);
  }
  return scores;
}

async function renderMix(events, rate, duration, lab) {
  const references = {};
  for (const [style, bank] of Object.entries(styles)) {
    const cues = lab ? LAB_CUES[style] : bank.cues;
    const context = new OfflineAudioContext(1, Math.round(rate * duration), rate);
    const notes = events.flatMap(({ name, clock }) =>
      cues[name].map(([offset, ...note]) => [offset + clock - events[0].clock, ...note]));
    playCue(context, context.destination, notes);
    references[style] = { rate, samples: Array.from((await context.startRendering()).getChannelData(0)) };
  }
  return references;
}

async function capture(evaluate, label, look, cue, banks = references) {
  const stack = Array.isArray(cue) ? cue : [cue];
  const { rate, elapsed, values, events } = await evaluate(`(async () => {
    const events = live.events.slice(-${stack.length});
    const { clock } = events[0];
    const ctx = sound.context;
    // Cold devices can report "running" before their clock starts advancing.
    const end = performance.now() + 1200;
    while (ctx.currentTime - clock < .25 && performance.now() < end) {
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    // A fixed window can include the preceding cue or lose the attack on a late read.
    const elapsed = ctx.currentTime - clock;
    return { rate: ctx.sampleRate, elapsed, values: readOutput(elapsed * 1000, true), events };
  })()`);
  assert.deepEqual(events.map(e => e.name), stack);
  assert.ok(elapsed >= .25 && values.length === Math.round(elapsed * rate), `${label}: incomplete audio window (${elapsed}s)`);
  const first = values.findIndex(v => Math.abs(v) > .002);
  const onsetMs = first < 0 ? null : +(elapsed * 1000 - (values.length - first) * 1000 / rate).toFixed(3);
  // Isolate the descent cue after the longest paddle voice has ended.
  const tail = label === 'descend' ? Math.round(.144 * rate) : 0;
  // Short glides and filtered noise depend on render blocks. At a different device
  // rate, synthesize those references directly rather than decimating live samples.
  const mixed = stack.length > 1 || stack[0] === 'armor' || stack[0] === 'fire-burst';
  const synthesize = looks.filter(key => mixed ||
    (key === 'pinball' || key === 'industrial') && rate !== banks[key](stack[0]).rate);
  const mixes = synthesize.length && await evaluate(
    `(${renderMix})(${JSON.stringify(events)}, ${rate}, ${tail ? .24 : .1}, ${banks === proposals})`);
  const scores = {}, correlation = {};
  for (const [key, ref] of Object.entries(banks)) {
    const expected = synthesize.includes(key) ? mixes[key] : ref(stack[0]);
    // Align like thresholds: the Retro armor attack crosses .002 half a millisecond into the note.
    const attack = expected.samples.findIndex(v => Math.abs(v) > .002);
    assert.ok(first >= 0 && attack >= 0, `${label}: missing attack`);
    const start = first - Math.round(attack * rate / expected.rate);
    scores[key] = correlations(values, start + tail, rate, { rate: expected.rate, samples: expected.samples.slice(tail) });
    correlation[key] = +Math.max(0, ...scores[key]).toFixed(4);
  }
  // Pick the best threshold-relative shift across all banks, blind to the selection.
  const best = Math.max(...Object.values(scores).flat());
  const index = Math.max(...Object.values(scores).map(bank => bank.indexOf(best)));
  const aligned = Object.fromEntries(looks.map(key => [key, +scores[key][index].toFixed(4)]));
  return { label, look, name: stack.join('+'), rate, synthesize, elapsed, onsetMs, peak: Math.max(...values.map(Math.abs)), correlation, aligned };
}

async function waitForAudio(evaluate, seconds) {
  const done = `sound.context.currentTime - live.events.at(-1).clock >= ${seconds}`;
  for (let i = 0; i < 120 && !await evaluate(done); i++) await wait(10);
  assert.ok(await evaluate(done), 'Previous cue still active on the device clock');
}

function checkBurst({ label, look, peak, correlation }) {
  assert.ok(peak > .01 && peak < 1, label);
  assert.ok(looks.every(key => key === look ? correlation[key] > .9 : correlation[key] < .6),
    `${label}: ${JSON.stringify(correlation)}`);
}

function observe() {
  const log = window.live = { trusted: true, frames: [], events: [] };
  let tap;
  const samples = new Float32Array(32768);
  window.readOutput = (ms, waveform = false) => {
    tap.getFloatTimeDomainData(samples);
    const values = samples.subarray(-Math.round(ms * sound.context.sampleRate / 1000));
    if (waveform) return Array.from(values);
    let peak = 0;
    for (const v of values) peak = Math.max(peak, Math.abs(v));
    return +peak.toFixed(6);
  };
  const play = sound.play.bind(sound);
  sound.play = name => {
    if (!tap && sound.master) {
      tap = sound.context.createAnalyser();
      tap.fftSize = samples.length;
      sound.master.connect(tap);
    }
    log.events.push({ name, at: performance.now(), clock: sound.context?.currentTime, board: game.level + 1, enabled: sound.enabled });
    play(name);
  };
  for (const type of ['keydown', 'click']) {
    addEventListener(type, e => {
      log.trusted &&= e.isTrusted;
      if (e.code !== 'Space' || log.input !== undefined) return;
      log.input = performance.now();
      function tick() {
        const elapsed = +(performance.now() - log.input).toFixed(2);
        // A delayed frame can span the whole launch cue. Don't count a later brick hit as launch.
        if (tap && log.firstOutput === undefined && log.events.length === 1) {
          const interval = elapsed - (log.frames.at(-1) ?? 0);
          if (readOutput(Math.max(100, interval)) > .002) log.firstOutput = elapsed;
        }
        log.frames.push(elapsed);
        if (log.frames.length < 30) requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    }, true);
  }
}

function state() {
  const first = game.bricks[0];
  return {
    style: document.body.dataset.look, mode: game.mode, board: game.level + 1, phase: game.phase,
    reason: game.reason, lives: game.lives, enabled: sound.enabled, pressed: soundButton.ariaPressed,
    audio: sound.context?.state ?? null, focus: document.hasFocus(), lock: document.pointerLockElement?.id ?? null,
    tile: first && [...display.ctx.getImageData(first.x + 24, first.y + 14, 1, 1).data]
  };
}

// Only shorten the approach to a collision. The next real frame decides the result and emits the cues.
function stage(outcome) {
  if (outcome === 'escape') {
    game.collect({ x: game.x, y: PADDLE_Y, type: 'portal' });
    game.x = SIZE - game.width / 2 - 1;
  } else if (outcome === 'miss' || outcome === 'lost') {
    if (outcome === 'lost') game.lives = 1;
    Object.assign(game.ball, { x: 20, y: SIZE + RADIUS + 1, vx: 0, vy: game.speed });
  } else {
    const brick = game.bricks.find(b => b.type === 'ordinary' && !b.power && !b.fuse);
    game.bricks = [brick];
    Object.assign(game.ball, { x: brick.x + 24, y: brick.y + BRICK_H + RADIUS - 1, vx: 0, vy: -game.speed });
  }
}

for (const mode of ['relaxed', 'arcade']) for (const style of looks) {
  test(`${mode} ${style}: selected output, transitions and cold serve`, () => withChrome(async browser => {
    const { open, resize, product, click, press, evaluate, requests, errors } = browser;
    const other = looks[(looks.indexOf(style) + (mode === 'relaxed' ? 1 : 2)) % looks.length];
    const record = { product, style, mode, requests, errors, states: [], bursts: [], quiet: {}, active: {} };
    const select = style => browser.chooseOptions({ style });
    async function sample(label, look, phase, board, enabled = true) {
      const s = await evaluate(`(${state})()`);
      record.states.push({ label, ...s });
      assert.deepEqual([s.style, s.mode, s.board, s.phase, s.enabled, s.pressed, s.focus, s.lock],
        [look, mode, board, phase, enabled, String(enabled), true, null], label);
      return s;
    }
    async function serve(label, look, board) {
      await sample(label, look, 'ready', board);
      await press('Space');
      await wait(275);
      await sample('served', look, 'playing', board);
      // Pause play, not Web Audio, before a cold device can let the first Arcade brick join the sample.
      if (label === 'first') await press('KeyP');
      record.bursts.push(await capture(evaluate, label, look, 'launch'));
    }
    async function finish(outcome, look, board) {
      await evaluate(`(${stage})('${outcome}')`);
      await wait(95);
      const phase = ['miss', 'clear'].includes(outcome) ? 'ready' : outcome;
      const s = await sample(outcome, look, phase, board);
      if (phase === 'ready') assert.equal(s.reason, outcome);
      record.active[`${outcome}-${board}`] = await evaluate('readOutput(115)');
    }
    async function quiet(label, ms = 470) {
      await wait(ms);
      record.quiet[label] = await evaluate(`readOutput(${ms - 50})`);
    }

    try {
      await resize(...(mode === 'relaxed' ? [1440, 900] : [800, 600]));
      await open();
      await evaluate(`(${observe})()`);
      assert.deepEqual(await evaluate('[location.protocol, navigator.onLine, !!sound.context]'), ['file:', false, false]);
      await browser.chooseOptions({ mode, style });
      await serve('first', style, 1);
      for (let i = 0; i < 60 && !await evaluate('live.frames.length === 30'); i++) await wait(15);
      await sample('cold pause', style, 'paused', 1);
      await click('#restart');
      await press('Escape');
      await sample('cancel', style, 'paused', 1);
      await press('KeyP');
      await finish('miss', style, 1);
      await wait(175);
      record.bursts.push(await capture(evaluate, 'resumed', style, 'miss'));
      await wait(160);
      await serve('after miss', style, 1);
      await finish('clear', style, 2);
      await wait(750);
      await serve('next board', style, 2);
      await finish('clear', style, 3);
      await click('#restart');
      await click('#confirm-restart');
      await quiet('restart');
      await serve('after restart', style, 1);
      await finish('lost', style, 1);
      await press('KeyM');
      await quiet('muted', 110);
      await sample('muted loss', style, 'lost', 1, false);
      await click('#sound');
      await quiet('unmuted');
      await click('#action');
      await sample('play again', style, 'ready', 1);
      await press('KeyM');
      await press('Digit3');
      await select(other);
      await sample('muted mouse', other, 'ready', 3, false);
      await click('#options-open');
      await click('[data-style="retro"]');
      const pixel = (await sample('anchor', 'retro', 'ready', 3, false)).tile;
      await press('Tab');
      await press('Space');
      assert.notDeepEqual((await sample('forward', 'modern', 'ready', 3, false)).tile, pixel);
      if (other === 'retro') {
        await press('Tab', { shift: true });
        await press('Space');
      } else {
        for (let i = 2; i <= looks.indexOf(other); i++) {
          await press('Tab');
          await press('Space');
          await sample('forward', looks[i], 'ready', 3, false);
        }
      }
      await sample('muted keyboard', other, 'ready', 3, false);
      await click('#options-dialog [autofocus]');
      await press('KeyM');
      await serve('keyboard after loss', other, 3);
      await finish('won', other, 3);
      await press('Space');
      await evaluate('new Promise(resolve => requestAnimationFrame(resolve))');
      await sample('quick replay', other, 'ready', 1);
      await select(style);
      await quiet('switched');
      await serve('mouse after win', style, 1);
      const live = record.live = await evaluate('live');
      assert.ok(live.trusted && live.frames.length === 30 && live.firstOutput > 0);
      assert.deepEqual(live.events.map(e => e.name), [
        'launch', 'miss', 'launch', 'brick', 'clear', 'launch', 'brick', 'clear',
        'launch', 'loss', 'launch', 'brick', 'win', 'launch'
      ]);
      assert.ok(requests.every(url => url.startsWith('file:')));
      assert.deepEqual(errors, []);
      assert.ok(Object.values(record.active).every(peak => peak > .01 && peak < 1));
      assert.ok(Object.values(record.quiet).every(peak => peak < .001), JSON.stringify(record.quiet));
      record.bursts.forEach(checkBurst);
      record.passed = true;
    } finally {
      save(`${style}-${mode}.json`, record);
    }
  }));
}

// Hold the game between frames, but let the live audio clock run past the skipped outcome.
async function afterSkip(name, serving) {
  const { context } = sound;
  const start = context.currentTime;
  const duration = display.motion.duration[name];
  const deadline = performance.now() + 3000;
  const quietFrom = serving ? 200 : 40; // Allow the new launch sound or the retiring channel's fade.
  let elapsed = 0, peak = 0, tail = 0;
  while (elapsed < duration + 200 && performance.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 100));
    elapsed = Math.round((context.currentTime - start) * 1000);
    if (elapsed > 0) peak = Math.max(peak, readOutput(elapsed));
    if (elapsed > quietFrom) tail = Math.max(tail, readOutput(elapsed - quietFrom));
  }
  return { duration, elapsed, peak, quietFrom, tail, phase: game.phase, board: game.level + 1,
    events: live.events.map(e => e.name), trusted: live.trusted };
}

function stageFeature(name) {
  const pick = type => game.collect({ x: game.x, y: PADDLE_Y, type });
  const approach = brick => Object.assign(game.ball,
    { x: brick.x + BRICK_W / 2, y: brick.y - RADIUS - 1, vx: 0, vy: game.speed });
  if (name === 'slide') {
    game.ball.x = game.x;
    game.hitPaddle(game.ball);
    game.hitPaddle(game.ball);
  } else if (name === 'fuse') {
    approach(game.bricks.find(b => b.fuse));
  } else if (name === 'descend') {
    Object.assign(game.ball, { x: game.x, y: PADDLE_Y - RADIUS - .5, vx: 0, vy: game.speed });
  } else if (name === 'deliver' || name === 'parcel-late') {
    pick('courier');
    game.x = 57;
    Object.assign(game.ball, { x: 320, y: name === 'deliver' ? 270 : 571, vx: 0, vy: game.speed });
  } else if (name === 'rebuild') {
    const brick = game.bricks.find(b => b.fullHp === 3);
    game.bricks = [brick];
    approach(brick);
    frame(clock += 16);
    Object.assign(game.shards[0], { x: game.x, y: PADDLE_Y - SHARD_RADIUS - 1, vx: 0 });
  } else if (name === 'impact-blast' || name === 'fire-burst') {
    pick(name === 'impact-blast' ? 'explosive' : 'fireball');
    const brick = game.bricks.find(b => b.type === 'reinforced');
    game.bricks = [brick, game.neighbours(brick).find(b => b.type === 'ordinary')];
    approach(brick);
  }
}

for (const style of looks) {
  test(`${style}: featured campaign cues match the selected live output`, () => withChrome(async browser => {
    const { send, open, click, press, key, evaluate, errors, requests } = browser;
    const bursts = [];
    await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.requestAnimationFrame = () => 0;' });
    await open();
    await browser.chooseOptions({ style });
    await evaluate(`(${observe})(); window.clock = 0; frame(clock)`);
    try {
      for (const [name, board, events] of [
        ['flip', 1, ['flip']], ['slide', 1, ['slide']], ['fuse', 0, ['brick', 'fuse']],
        ['deliver', 0, ['deliver']], ['parcel-late', 0, ['parcel-late']], ['rebuild', 2, ['rebuild']],
        ['impact-blast', 2, ['armor', 'impact-blast', 'brick']], ['fire-burst', 2, ['fire-burst']],
        ['descend', 2, ['paddle', 'descend']]
      ]) {
        await browser.stageBoard(board);
        await press('Space');
        await evaluate(`(${stageFeature})('${name}')`);
        await waitForAudio(evaluate, .48);
        await evaluate('live.events.length = 0');
        if (name === 'flip' || name === 'slide') await press(name === 'flip' ? 'KeyX' : 'KeyC');
        else {
          if (name === 'deliver') await key('ArrowLeft', 'keyDown');
          await evaluate('frame(clock += 16)');
          if (name === 'deliver') await key('ArrowLeft', 'keyUp');
        }
        assert.deepEqual(await evaluate('live.events.map(e => e.name)'), events, name);
        bursts.push(await capture(evaluate, name, style, events));
        checkBurst(bursts.at(-1));
        if (name === 'fire-burst') {
          await evaluate(`Object.assign(game.ball, { x: 320, y: 420, vx: 0, vy: 0 })`);
          for (const [seconds, frames] of [[2, 20], [5, 30]]) {
            await evaluate(`for (let i = 0; i < ${frames}; i++) frame(clock += 100)`);
            assert.deepEqual(await evaluate('live.events.map(e => e.name)'),
              seconds === 2 ? ['fire-burst', 'armor'] : ['fire-burst', 'armor', 'armor']);
            bursts.push(await capture(evaluate, `burn-${seconds}`, style, 'armor'));
            checkBurst(bursts.at(-1));
          }
        }
      }
      assert.ok(await evaluate('game === campaign && live.trusted && sound.cues === styles[document.body.dataset.look].cues'));
      assert.ok(requests.every(url => url.startsWith('file:')));
      assert.deepEqual(errors, []);
    } finally {
      save(`${style}-features.json`, { bursts, log: await evaluate('window.live'), errors, requests });
    }
  }));

  test(`${style}: live proposal voices and switched, reset, muted and exited tails`, () => withChrome(async browser => {
    const { send, open, click, press, key, evaluate, errors, requests } = browser;
    const bursts = [], quiet = {};
    await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.requestAnimationFrame = () => 0;' });
    await open();
    await browser.chooseOptions({ style });
    await pickLab(browser, 'relay');
    await evaluate(`(${observe})(); frame(0); window.ms = 0;
      window.move = n => { for (let i = 0; i < n; i++) frame(ms += 16); };
      window.driveUntil = (test, max) => {
        for (let i = 0; i < max && !test(); i++) move(1);
        return test();
      }`);
    const stepUntil = async (predicate, max = 240) =>
      assert.ok(await evaluate(`driveUntil(() => ${predicate}, ${max})`), predicate);
    const hold = async (code, count) => {
      await key(code, 'keyDown');
      await evaluate(`move(${count})`);
      await key(code, 'keyUp');
    };
    async function measure(name) {
      bursts.push(await capture(evaluate, name, style, name, proposals));
    }
    async function silence(label) {
      await wait(400);
      quiet[label] = await evaluate('readOutput(350)');
    }
    await press('Space');
    await hold('ArrowRight', 26);
    // A cold audio device can still be playing Launch after 450 ms of wall time.
    await waitForAudio(evaluate, .25);
    await press('Space');
    await measure('pin');
    await hold('ArrowLeft', 52);
    await wait(450);
    await stepUntil(`live.events.at(-1).name === 'relay'`);
    await measure('relay');

    await pickLab(browser, 'spotter');
    await press('Space');
    await hold('ArrowRight', 10);
    await wait(450);
    await stepUntil(`live.events.at(-1).name === 'lift'`);
    await measure('lift');
    await pickLab(browser, 'cash');
    await press('Space');
    await wait(450);
    await stepUntil('game.pot > 0 && game.ball.y <= 400');
    await wait(420);
    await press('Space');
    await measure('bank');

    await pickLab(browser, 'relay');
    await press('Space');
    await press('Space');
    await pickLab(browser, 'wide');
    await silence('switch');
    await press('Space');
    await press('KeyR');
    await silence('reset');
    await pickLab(browser, 'relay');
    await press('KeyM');
    await press('Space');
    await press('Space');
    await silence('muted');
    await press('KeyM');
    await pickLab(browser, 'relay');
    await press('Space');
    await press('Space');
    await press('KeyL');
    await silence('exit');
    const log = await evaluate('live');
    save(`${style}-proposals.json`, { bursts, quiet, log, errors, requests });
    assert.ok(log.trusted && requests.every(url => url.startsWith('file:')));
    assert.deepEqual(errors, []);
    assert.ok(log.events.some(e => e.name === 'pin' && !e.enabled));
    assert.ok(await evaluate(`game === campaign && sound.cues === styles[document.body.dataset.look].cues &&
      sound.cues.flip && sound.cues.slide && !sound.cues.pin && !sound.cues.relay && !sound.cues.lift && !sound.cues.bank`));
    assert.ok(Object.values(quiet).every(peak => peak < .001), JSON.stringify(quiet));
    bursts.forEach(checkBurst);
  }));

  test(`${style}: pre-paint skips retire scheduled notes`, () => withChrome(async browser => {
    const { send, open, click, press, key, evaluate, requests, errors } = browser;
    await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.requestAnimationFrame = () => 0;' });
    await open();
    await browser.chooseOptions({ style });
    await evaluate(`(${observe})(); window.clock = 0; frame(clock)`);
    const skips = {};
    for (const name of ['miss', 'clear', 'escape', 'loss', 'win']) {
      if (name === 'win') await press('Digit3');
      if (name === 'miss' || name === 'win') {
        await press('Space');
        await wait(300);
      }
      const serving = name === 'miss' || name === 'clear' || name === 'escape';
      const outcome = name === 'loss' ? 'lost' : name;
      await evaluate(`live.events.length = 0; (${stage})('${outcome}')`);
      if (name === 'escape') await key('ArrowRight', 'keyDown');
      await evaluate(`(() => {
        const draw = display.draw;
        display.draw = () => {};
        try {
          frame(clock += 16);
        } finally {
          display.draw = draw;
        }
      })()`);
      if (name === 'escape') await key('ArrowRight', 'keyUp');
      await press('Space');
      const s = skips[name] = await evaluate(`(${afterSkip})('${name}', ${serving})`);
      save(`${style}-skips.json`, { skips, errors, requests });
      const expected = name === 'clear' || name === 'win' ? ['brick', name] : name === 'escape' ? ['open', name] : [name];
      if (serving) expected.push('launch');
      assert.deepEqual(s.events, expected);
      assert.deepEqual([s.phase, s.board], [serving ? 'playing' : 'ready', name === 'clear' ? 2 : name === 'escape' ? 3 : 1]);
      assert.ok(s.trusted && s.elapsed >= s.duration + 200 && s.tail < .001, JSON.stringify(s));
      if (serving) assert.ok(s.peak > .01 && s.peak < 1);
    }
    assert.ok(requests.every(url => url.startsWith('file:')));
    assert.deepEqual(errors, []);
  }));

  test(`${style}: moving barrier and teleporter contacts match the selected bank`, () => withChrome(async browser => {
    const { send, open, click, press, evaluate, requests, errors } = browser;
    await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.requestAnimationFrame = () => 0;' });
    await open();
    await browser.chooseOptions({ style });
    await evaluate(`(${observe})()`);
    const bursts = [];
    for (const [board, name] of [[2, 'wall'], [3, 'warp']]) {
      await press(`Digit${board}`);
      await press('Space');
      assert.deepEqual(await evaluate('[game.level + 1, game.phase, document.hasFocus()]'), [board, 'playing', true]);
      await waitForAudio(evaluate, .45);
      await evaluate(`(() => {
        game.advance(.4);
        const b = game.bricks.find(b => b.motion && !b.hp);
        const gate = b.type === 'teleporter';
        Object.assign(game.ball, { x: b.x + (gate ? 24 : -8.5), y: b.y + (gate ? 34 : 18), vx: 0, vy: -game.speed });
        game.advance(.02);
      })()`);
      bursts.push(await capture(evaluate, name, style, name));
      if (board === 3) break;
      await press('KeyP');
      await click('#restart');
      await click('#confirm-restart');
      // Chrome can still route Space to the old confirm button just after dialog.close().
      const ready = 'game.canChooseMode && !restartDialog.open && !restartDialog.contains(document.activeElement)';
      for (let i = 0; i < 100 && !await evaluate(ready); i++) await wait(10);
      assert.ok(await evaluate(ready));
    }
    const log = await evaluate('live');
    save(`${style}-patrol.json`, { bursts, log, errors, requests });
    assert.deepEqual(log.events.map(e => e.name), ['launch', 'wall', 'launch', 'warp']);
    assert.ok(log.trusted && requests.every(url => url.startsWith('file:')));
    assert.deepEqual(errors, []);
    for (const burst of bursts) {
      assert.ok(burst.correlation[style] > .99);
      checkBurst(burst.name === 'wall' ? { ...burst, correlation: burst.aligned } : burst);
    }
  }));

  test(`${style}: live door opening, warning and closure match the selected bank`, () => withChrome(async browser => {
    const { send, open, click, press, evaluate, requests, errors } = browser;
    await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.requestAnimationFrame = () => 0;' });
    await open();
    await browser.chooseOptions({ style });
    await evaluate(`(${observe})()`);
    await press('Space');
    const bursts = [];
    for (const [name, seconds] of [['open', .01], ['warning', 3.15], ['close', 1]]) {
      await waitForAudio(evaluate, .45);
      if (name === 'open') await evaluate(`game.ball.vx = game.ball.vy = 0; game.spawn(game.x, PADDLE_Y, 'portal')`);
      await evaluate(`game.advance(${seconds})`);
      bursts.push(await capture(evaluate, name, style, name));
    }
    const log = await evaluate('live');
    save(`${style}-door.json`, { bursts, log, errors, requests });
    assert.deepEqual(log.events.map(e => e.name), ['launch', 'open', 'warning', 'close']);
    assert.ok(log.trusted && requests.every(url => url.startsWith('file:')));
    assert.deepEqual(errors, []);
    bursts.forEach(checkBurst);
  }));

  test(`${style}: muted selection before first unlock`, () => withChrome(async browser => {
    const { open, press, click, evaluate, errors } = browser;
    await open();
    await evaluate(`(${observe})()`);
    await click('#sound');
    await browser.chooseOptions({ mode: 'arcade' });
    await press('Digit2');
    await browser.chooseOptions({ style: looks[(looks.indexOf(style) + 1) % looks.length] });
    await browser.chooseOptions({ style });
    const before = await evaluate(`(${state})()`);
    await press('Space');
    const muted = await evaluate(`(${state})()`);
    await press('KeyM');
    await wait(250);
    const after = await evaluate(`(${state})()`);
    await evaluate(`(${stage})('miss')`);
    await wait(270);
    const first = await capture(evaluate, 'first audible event', style, 'miss');
    save(`${style}-muted.json`, { before, muted, after, first });
    for (const s of [before, muted, after]) {
      assert.deepEqual([s.style, s.board, s.mode, s.lock, s.focus], [style, 2, 'arcade', null, true]);
    }
    assert.deepEqual([before.phase, muted.phase, after.phase], ['ready', 'playing', 'playing']);
    assert.deepEqual([before.enabled, muted.enabled, after.enabled], [false, false, true]);
    assert.deepEqual([before.audio, muted.audio, after.audio], [null, null, 'running']);
    checkBurst(first);
    assert.deepEqual(errors, []);
  }));
}

function simulate(kind) {
  window.attempts = 0;
  if (kind === 'unsupported') {
    delete window.AudioContext;
  } else if (kind === 'constructor') {
    window.AudioContext = class {
      constructor() {
        window.attempts++;
        throw new DOMException('Device unavailable', 'NotSupportedError');
      }
    };
  } else {
    window.AudioContext = class extends AudioContext {
      get state() { return 'suspended'; }
      resume() {
        window.attempts++;
        return Promise.reject(new DOMException('Resume rejected', 'InvalidStateError'));
      }
    };
  }
}

for (const style of looks) for (const kind of ['unsupported', 'constructor', 'resume']) {
  test(`${style}: simulated Web Audio failure: ${kind}`, () => withChrome(async browser => {
    const { send, open, press, click, evaluate, errors } = browser;
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${simulate})('${kind}')` });
    await open();
    await browser.chooseOptions({ style });
    await press('Space');
    await press('KeyP');
    await press('KeyP');
    await press('KeyM');
    await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    const result = await evaluate(`({
      attempts, phase: game.phase, moved: game.ball.y < 570, enabled: sound.enabled,
      disabled: soundButton.disabled, pressed: soundButton.ariaPressed,
      notice: document.querySelector('#audio-error').textContent
    })`);
    save(`${style}-${kind}.json`, { style, simulation: kind, ...result, errors: errors.map(e => e.split('\n')[0]) });
    assert.deepEqual(errors, []);
    assert.deepEqual([result.attempts, result.phase, result.moved, result.enabled, result.disabled, result.pressed],
      [kind === 'unsupported' ? 0 : 1, 'playing', true, false, true, 'false']);
    assert.match(result.notice, /^Sound unavailable: .+/);
  }));
}
