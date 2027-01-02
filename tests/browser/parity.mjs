import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { entry, looks, withChrome } from './chrome.mjs';
import { runDrill } from './lab-drive.mjs';
import { pickLab } from './lab-ui.mjs';
import { forecast, landing, targetFor } from './pilot.mjs';

const [directory, mode, baseline] = process.argv.slice(2);
assert.ok(directory && ['relaxed', 'arcade'].includes(mode), 'Usage: node tests\\browser\\parity.mjs output-directory relaxed|arcade [baseline-directory]');

// The extra board exists only in the isolated layout profiles.
const lab = {
  name: 'Beacon Lab',
  rows: ['..3.*#..X..', '.?*.....#R.', '..2..#..#..', '.T..b.l..T.'],
  motion: [
    { row: 0, col: 2, axis: 'x', speed: -56 },
    { row: 1, col: 9, axis: 'y', speed: 44 },
    { row: 2, col: 2, axis: 'x', speed: 56 },
    { row: 2, col: 5, axis: 'x', speed: 72 },
    { row: 3, col: 1, axis: 'x', speed: -72 }
  ],
  ghosts: [{ type: 'carrier', x: 390, y: 275, vx: -90 }, { type: 'drifter', x: 120, y: 330, vx: 81 }]
};

// Only Retro plans shots. Replay that input verbatim in every other look.
function install(pilot, extra, seed) {
  const bounds = arena.getBoundingClientRect();
  const cues = [], draws = [];
  let missed = false;
  game.random = () => {
    seed = seed * 16807 % 2147483647;
    draws.push(seed / 2147483647);
    return draws.at(-1);
  };
  const cue = game.cue;
  game.cue = (name, item) => {
    if (name === 'miss') missed = true;
    cues.push([name, item?.x, item?.y, item?.type, item?.hp]);
    cue(name, item);
  };
  function plan(i, avoid) {
    if (game.phase === 'ready') return 'Space';
    if (avoid) return game.ball.x < SIZE / 2 ? SIZE : 0;
    if (i === 3) return 'ArrowRight';
    if (i === 9) return 'release';
    if (i === 10 || i === 16) return 'KeyP';
    if (i === 17) return 60;
    if (!missed) return null;
    if (game.abilities.sideStep === ABILITY_RETURNS.sideStep && !game.sideOpen && !game.shiftBlocked()) return 'KeyC';
    if (game.timers.laser && !game.reload && !game.balls.some(b => b.held)) return 'Space';
    return pilot(game);
  }
  let clock = 0;
  window.render(clock);
  window.campaignActivity = () => ({ draws: draws.length, cues: cues.length });
  window.stepFrames = (count = 1) => {
    for (let i = 0; i < count; i++) window.render(clock += 40);
  };
  window.batch = (start, inputs, avoid = false) => {
    const steps = [];
    for (let j = 0; j < (inputs?.length ?? 200); j++) {
      const command = inputs ? inputs[j] : plan(start + j, avoid);
      if (typeof command === 'number') {
        arena.dispatchEvent(new PointerEvent('pointermove', {
          bubbles: true, pointerType: 'mouse', clientX: bounds.left + command * bounds.width / SIZE
        }));
      } else if (command === 'release') {
        dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowRight' }));
      } else if (command) {
        dispatchEvent(new KeyboardEvent('keydown', { code: command }));
        if (command !== 'ArrowRight') dispatchEvent(new KeyboardEvent('keyup', { code: command }));
      }
      const ms = (start + j + 1) * 40;
      window.stepFrames();
      const { phase, reason, level, lives, score, x, width, balls, drops, timers, shots, ghosts,
        bricks, portal, courier, escaped, reload, abilities, sideOpen, shards, explosiveCharges } = game;
      const faces = bricks.map(b => [b.type, b.row, b.col, b.x, b.y, b.hp, b.vx, b.vy,
        b.repair, b.layerPaid, b.power, b.pair, b.bestHp, b.fullHp, b.slide, b.fuse, ...(b.burn ? [b.burn] : [])]);
      const eligibility = ['portal', 'life', 'multiball'].map(type => game.eligible(type));
      steps.push(structuredClone({ ms, command, phase, reason, level, lives, score, x, width, balls, drops,
        timers, shots, ghosts, faces, portal, courier, escaped, reload, abilities, sideOpen, shards,
        explosiveCharges, eligibility, draws: draws.splice(0), cues: cues.splice(0) }));
      if (game.finished || (extra && level === 2)) break;
    }
    return steps;
  };
}

async function checkShortcuts(browser) {
  const { press, click, send, evaluate } = browser;
  if (entry === 'core') {
    const ignored = ['KeyL', 'KeyR', 'Digit2', 'Digit3'];
    const initial = await evaluate('JSON.stringify(game)');
    for (const key of ignored) {
      await press(key);
      assert.equal(await evaluate('JSON.stringify(game)'), initial, key);
    }
    return { ignored };
  }
  const read = () => evaluate(`({game, name: document.querySelector('#name').textContent,
    choices: [...choices].map(b => b.disabled), eligible: ['portal', 'life', 'multiball'].map(t => game.eligible(t))})`);
  await press('Digit3');
  const preview = await read();
  assert.deepEqual([preview.name, preview.game.level, preview.eligible[0]], ['Nightfall', 2, false]);
  await press('KeyL');
  await click('#lab-search');
  await send('Input.insertText', { text: 'bricks descend' });
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('#lab-tree [data-trial]')]
    .filter(node => !node.closest('[hidden]')).map(node => node.dataset.trial)`), ['descending']);
  await press('Escape');
  const frame = () => evaluate('stepFrames()');
  // Break a Mystery brick to consume a draw in Features, then bank a proposal bonus.
  await pickLab(browser, 'mystery');
  const features = await runDrill(browser, 'mystery', { frame });
  const replay = {};
  for (const id of ['fireball', 'explosive']) {
    await pickLab(browser, id);
    const initial = await evaluate('JSON.stringify(game)');
    const stages = await runDrill(browser, id, { frame });
    replay[id] = Object.keys(stages);
    await press('KeyR');
    await frame();
    assert.equal(await evaluate('JSON.stringify(game)'), initial);
  }
  await pickLab(browser, 'cash');
  const proposals = await runDrill(browser, 'cash', { frame });
  await press('KeyL');
  assert.deepEqual(await read(), preview);
  const activity = await evaluate('campaignActivity()');
  assert.deepEqual(activity, { draws: 0, cues: 0 });
  await click('#restart');
  await click('#confirm-restart');
  assert.ok(await evaluate(`game === campaign && sound.cues === styles[document.body.dataset.look].cues &&
    !sound.channel && keys.size === 0 && target === null`));
  return { preview, activity, features, replay, proposals };
}

async function run(style, extra, reference, visit = false) {
  const reduced = (looks.indexOf(style) % 2 === 1) === (mode === 'relaxed');
  const record = { style, mode, reduced, muted: reduced, extra, seed: 7, steps: [] };
  const dir = join(directory, style);
  const prefix = extra ? `${mode}-lab` : visit ? `${mode}-after` : mode;
  mkdirSync(dir, { recursive: true });
  await withChrome(async browser => {
    const { product, send, open, resize, evaluate, click, press, errors, requests, screenshot } = browser;
    await resize(800, 600);
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: 'window.requestAnimationFrame = f => { window.render = f; };'
    });
    await send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }]
    });
    await open();
    await browser.chooseOptions({ style, mode });
    if (reduced) await press('KeyM');
    if (extra) {
      await evaluate(`BOARDS.splice(1, 0, ${JSON.stringify(lab)})`);
      await browser.prepareBoard(2);
      assert.equal(await evaluate('document.querySelector("#name").textContent'), lab.name);
      writeFileSync(join(dir, `${prefix}.png`), await screenshot());
    }
    assert.deepEqual(await evaluate('[document.body.dataset.look, display.reduced.matches, sound.enabled, navigator.onLine]'),
      [style, reduced, !reduced, false]);
    record.product = product;
    record.initial = await evaluate('({game, field: arena.getBoundingClientRect().toJSON()})');
    await evaluate(`(() => {
      const landing = ${landing}, forecast = ${forecast};
      (${install})(${targetFor}, ${extra}, ${record.seed});
    })()`);
    if (visit) {
      // Keep the observer and random stream installed throughout; never reseed on return.
      record.visit = await checkShortcuts(browser);
      record.visit.reentry = await evaluate('({game, field: arena.getBoundingClientRect().toJSON()})');
      assert.deepEqual(record.visit.reentry, record.initial);
      assert.equal(await evaluate('localStorage.getItem(SCORE_KEY)'), null);
    }
    while (record.steps.length < (reference?.steps.length ?? 12750)) {
      const start = record.steps.length;
      const inputs = reference?.steps.slice(start, start + 200).map(step => step.command);
      const rows = await evaluate(`batch(${start}, ${JSON.stringify(inputs)})`);
      record.steps.push(...rows);
      if (['lost', 'won'].includes(rows.at(-1).phase) || (extra && rows.at(-1).level === 2)) break;
    }
    const last = record.steps.at(-1);
    writeFileSync(join(dir, `${prefix}-trace.json`), JSON.stringify(record));
    assert.deepEqual([last.level, last.phase, last.escaped], [2, extra ? 'ready' : 'won', false]);
    if (extra) {
      assert.equal(last.reason, 'clear');
      await click('#restart');
      await click('#confirm-restart');
    } else {
      assert.deepEqual(await evaluate(`readRankings(localScores).rankings[game.mode]`), [{ name: '', score: last.score }]);
      await click('#action');
    }
    const [resetStepMs, ...reset] = await evaluate(`(() => {
      const start = previous;
      stepFrames();
      return [previous - start, game.phase, game.level, game.score, game.lives, game.mode, document.body.dataset.look, sound?.enabled];
    })()`);
    assert.equal(resetStepMs, 40, 'Reset must follow the last campaign frame by one step');
    record.reset = reset;
    record.resetStepMs = resetStepMs;
    if (!extra && !visit) {
      // Continue the stream after victory. Aim away on all three serves.
      record.loss = [];
      while (record.loss.length < (reference?.loss.length ?? 800)) {
        const start = record.loss.length;
        const inputs = reference?.loss.slice(start, start + 200).map(step => step.command);
        const rows = await evaluate(`batch(${start}, ${JSON.stringify(inputs)}, true)`);
        record.loss.push(...rows);
        if (rows.at(-1).phase === 'lost') break;
      }
      writeFileSync(join(dir, `${mode}-loss-trace.json`), JSON.stringify(record.loss));
      const result = record.loss.at(-1);
      assert.deepEqual([result.phase, result.lives], ['lost', 0]);
      await press('Space');
      assert.deepEqual(await evaluate('[game.phase, game.level, game.lives, game.score]'), ['ready', 0, 3, 0]);
    }
    record.errors = errors;
    assert.ok(requests.every(url => url.startsWith('file:')));
  });
  return record;
}

for (const extra of [false, true]) {
  const retro = await run('retro', extra);
  const phases = new Set();
  const counts = {};
  for (const step of retro.steps) {
    phases.add(step.phase);
    for (const [name] of step.cues) counts[name] = (counts[name] ?? 0) + 1;
  }
  const prefix = extra ? `${mode}-lab` : mode;
  const before = baseline && JSON.parse(readFileSync(join(baseline, `${prefix}.json`)));
  const summary = {
    method: 'Offline Chrome; synthetic replay on a 40 ms clock, Park-Miller seed 7. Compared controls, draws, balls, faces, drops, timers, projectiles, doors, abilities, repairs, eligibility and cues per frame. Shortcut probes used trusted input. Not a real-time tour.',
    entry, mode, layout: extra ? lab : 'campaign', reducedAndMuted: [],
    compared: retro.steps.length, draws: retro.steps.flatMap(s => s.draws).length,
    phases: [...phases], counts, score: retro.steps.at(-1).score,
    loss: retro.loss && { frames: retro.loss.length, score: retro.loss.at(-1).score,
      draws: retro.loss.flatMap(s => s.draws).length, events: retro.loss.flatMap(s => s.cues.map(c => c[0])) },
    resets: [], errors: [], passed: false
  };
  try {
    assert.ok(phases.has('paused') && counts.miss && counts.paddle && counts.brick && counts.catch && counts.clear);
    assert.equal(counts.win ?? 0, extra ? 0 : 1);
    if (!extra) assert.ok(counts.slide);
    assert.ok(summary.draws > 1);
    if (before) {
      assert.ok(before.passed);
      const expected = !process.env.BRICKWAVE_GAME_DIR && before.resets.length === 2 ? ['retro', 'modern'] : looks;
      assert.deepEqual(before.resets.map(reset => reset[5]), expected);
      assert.deepEqual(before.counts, counts);
    }
    for (const style of looks) {
      const record = style === 'retro' ? retro : await run(style, extra, retro);
      summary.resets.push(record.reset);
      summary.errors.push(record.errors);
      if (record.reduced) summary.reducedAndMuted.push(style);
      assert.deepEqual(record.initial, retro.initial);
      assert.equal(record.steps.length, retro.steps.length);
      for (const [i, step] of retro.steps.entries()) {
        assert.deepEqual(record.steps[i], step, `${style}: first difference at ${step.ms} ms`);
      }
      if (record.loss) {
        assert.equal(record.loss.length, retro.loss.length);
        for (const [i, step] of retro.loss.entries()) {
          assert.deepEqual(record.loss[i], step, `${style}: loss at ${step.ms} ms`);
        }
      }
      assert.deepEqual(record.errors, []);
      assert.deepEqual(record.reset, ['ready', 0, 0, 3, mode, record.style, !record.muted]);
      const originalReset = before?.resets.find(reset => reset[5] === style);
      if (originalReset) {
        const original = JSON.parse(readFileSync(join(baseline, record.style, `${prefix}-trace.json`)));
        assert.deepEqual(originalReset, record.reset);
        // Pre-016 traces identify campaign boards by the original English names.
        const boardIds = { 'First Light': 'first-light', Crosswinds: 'crosswinds', Nightfall: 'nightfall' };
        for (const board of original.initial.game.boards) {
          if (board.id === undefined && Object.hasOwn(boardIds, board.name)) {
            board.id = boardIds[board.name];
            delete board.name;
          }
        }
        assert.deepEqual(original.initial, record.initial);
        assert.equal(original.steps.length, record.steps.length);
        const different = original.steps.findIndex((s, i) => JSON.stringify(s) !== JSON.stringify(record.steps[i]));
        summary.baseline ??= {};
        summary.baseline[record.style] = { matchedFramesFromServe: different < 0 ? original.steps.length : different,
          before: original.steps[different]?.cues, after: record.steps[different]?.cues };
        assert.equal(different, -1, `Baseline: ${record.style} first changed step ${different}`);
        if (before.loss) {
          const loss = JSON.parse(readFileSync(join(baseline, style, `${mode}-loss-trace.json`)));
          assert.deepEqual(record.loss, loss, `${style} loss differed from baseline`);
        }
      }
      if (extra) continue;
      const after = await run(record.style, false, retro, true);
      assert.deepEqual(after.errors, []);
      assert.deepEqual(after.reset, record.reset);
      assert.deepEqual(after.initial, record.initial);
      assert.equal(after.steps.length, record.steps.length);
      for (const [i, step] of record.steps.entries()) {
        assert.deepEqual(after.steps[i], step, `After shortcuts: ${record.style} at ${step.ms} ms`);
      }
      summary[record.style] = { afterVisit: after.steps.length, resetStepMs: after.resetStepMs,
        visit: after.visit, reset: after.reset };
    }
    summary.passed = true;
  } finally {
    writeFileSync(join(directory, extra ? `${mode}-lab.json` : `${mode}.json`), JSON.stringify(summary, null, 2) + '\n');
  }
  console.log(mode, extra ? lab.name : 'campaign', summary.compared, 'identical frames, score', summary.score, 'all looks restarted');
}
