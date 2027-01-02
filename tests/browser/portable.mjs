import assert from 'node:assert/strict';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { loadFavicon, looks, withChrome } from './chrome.mjs';
import { landing } from './pilot.mjs';

const [directory, folder, target] = process.argv.slice(2);
assert.ok(directory && folder && (target === undefined || target === '--runtime'),
  'Usage: node tests\\browser\\portable.mjs output-directory player-folder [--runtime]');
const project = resolve(import.meta.dirname, '..', '..');
const source = join(project, 'app', 'core');
const copy = realpathSync(folder);
assert.ok(!lstatSync(folder).isSymbolicLink());
const files = root => readdirSync(root, { recursive: true }).filter(path => {
  const entry = lstatSync(join(root, path));
  assert.ok(entry.isFile() || entry.isDirectory(), `Unexpected link or special file: ${path}`);
  if (entry.isFile()) assert.equal(entry.nlink, 1, path);
  return entry.isFile();
}).sort();
const copied = files(copy);
if (!target) {
  const location = relative(resolve(project, '..'), copy);
  assert.ok(isAbsolute(location) || location.startsWith(`..${sep}`), 'Copy must be outside the source tree');
  assert.deepEqual(copied, files(source));
  for (const path of copied) {
    assert.ok(readFileSync(join(copy, path)).equals(readFileSync(join(source, path))), path);
  }
}

mkdirSync(directory, { recursive: true });
const profile = mkdtempSync(join(project, '.playtest-copy-'));
const record = {
  copied, method: 'Open the specified player directly, offline before navigation. Trusted controls, live Web Audio and the same fresh profile across exits for the campaign.',
  sessions: [], examples: []
};
const shot = async (b, name) => writeFileSync(join(directory, `${name}.png`), await b.screenshot());
async function until(b, condition) {
  const end = Date.now() + 6000;
  do {
    if (await b.evaluate(condition)) return;
    await wait(15);
  } while (Date.now() < end);
  assert.fail(`Timed out: ${condition}`);
}

async function openCopy(b, journey = 'campaign') {
  await b.resize(1024, 768);
  await b.open(join(copy, 'index.html'));
  record.sessions.push({ journey, browser: b.product, resources: b.resources, errors: b.errors });
  assert.deepEqual(await b.evaluate('[location.protocol, navigator.onLine, document.hasFocus()]'), ['file:', false, true]);
  await b.evaluate(`document.fonts.ready.then(() => {
    window.trustedInput = true;
    for (const type of ['click', 'keydown', 'pointermove']) {
      addEventListener(type, e => { trustedInput &&= e.isTrusted; }, true);
    }
  })`);
}

async function verifyLoads(b) {
  assert.deepEqual(b.errors, []);
  assert.equal(b.resources.length, b.requests.length);
  for (const load of b.resources) {
    assert.ok(load.protocol === 'file:' && copied.includes(load.path), `Outside copy: ${load.path}`);
    assert.ok(load.finished && load.status === 200, `Incomplete resource: ${load.path}`);
  }
  assert.ok(await b.evaluate(`trustedInput && document.fonts.check('16px Wave')`));
}

async function play(b, style, mode) {
  await b.chooseOptions({ style, mode });
  assert.deepEqual(await b.evaluate('[document.body.dataset.look, game.mode, document.activeElement.id]'), [style, mode, 'board']);
  await b.click('#help-open');
  await until(b, 'guideScenes.size === 42');
  const guide = await b.evaluate(`([...guideScenes.values()].filter(canvas => {
    const ctx = canvas.getContext('2d');
    return ctx.getImageData(0, 0, canvas.width, canvas.height).data.some((v, i) => i % 4 === 3 && v);
  }).length)`);
  assert.equal(guide, 42);
  const instructions = await b.evaluate(`Object.fromEntries(['aim', 'pause', 'campaign', 'settings', 'replacement'].map(id =>
    [id, document.querySelector('[data-example="' + id + '"] p').textContent]))`);
  assert.match(instructions.aim, /Launch.*Space/);
  assert.match(instructions.pause, /Close returns without playing/);
  assert.match(instructions.campaign, /50 .*100 .*100.*400/);
  assert.match(instructions.settings, /Options > Language.*native name in parentheses.*English is the default/);
  assert.match(instructions.settings, /Retro is the default.*Relaxed is slower, Arcade faster.*User name/);
  assert.match(instructions.settings, /same file and browser profile.*not a rally.*storage fails/);
  assert.match(instructions.replacement, /Fireball replaces Pierce.*Shrink replaces Wide/);
  if (record.instructions) assert.deepEqual(instructions, record.instructions);
  else record.instructions = instructions;
  await b.evaluate(`guideScenes.get('settings').scrollIntoView({ block: 'center' })`);
  await shot(b, `${style}-instructions`);
  await b.click('#guide-nav button:nth-child(2)');
  await shot(b, `${style}-help`);
  await b.press('Escape');
  assert.deepEqual(await b.evaluate('[game.phase, document.activeElement.id]'), ['ready', 'help-open']);
  await b.click('#action');
  await until(b, `game.phase === 'playing' && capture === 'locked' && document.pointerLockElement === arena`);
  await b.moveBy(55);
  const peak = await b.evaluate(`new Promise(resolve => {
    const analyser = sound.context.createAnalyser();
    const data = new Float32Array(analyser.fftSize);
    sound.master.connect(analyser);
    const end = performance.now() + 1600;
    function sample() {
      analyser.getFloatTimeDomainData(data);
      const peak = Math.max(...data.map(Math.abs));
      if (peak <= .01 && performance.now() < end) return requestAnimationFrame(sample);
      sound.master.disconnect(analyser);
      resolve(peak);
    }
    sample();
  })`);
  assert.ok(peak > .01 && peak < 1);
  await until(b, 'game.x > 340 && game.ball.vy !== 0');
  const live = await b.evaluate(`({
    lock: document.pointerLockElement.id, focus: document.activeElement.id, paddle: game.x,
    audio: sound.context.state, selectedBank: sound.cues === styles[document.body.dataset.look].cues
  })`);
  assert.deepEqual([live.lock, live.focus, live.audio, live.selectedBank], ['arena', 'board', 'running', true]);
  await until(b, 'game.score > 0');
  live.firstHit = await b.evaluate(`[game.score, document.querySelector('#score').textContent, game.bricks.length]`);
  assert.deepEqual(live.firstHit, [100, '000100', 40]);
  await shot(b, `${style}-playing`);
  await b.press('KeyP');
  await until(b, `game.phase === 'paused' && !document.pointerLockElement`);
  const paused = await b.evaluate('JSON.stringify(game)');
  await b.click('#help-open');
  await b.press('Space');
  assert.deepEqual(await b.evaluate('[helpDialog.open, JSON.stringify(game), capture]'), [false, paused, 'free']);
  await b.click('#action');
  await until(b, `game.phase === 'playing' && capture === 'locked' && document.pointerLockElement === arena`);
  record[style] = { mode, guide, peak, live, pausedHelpFrozen: true, recaptured: true };
}

// Separate fresh profiles: stage the illustrated catches and a failed save, not the campaign above.
async function examples(b, style) {
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Denied', 'SecurityError'); } });
  ` });
  await openCopy(b, `${style}: simulated storage denial, staged catches and terminal loss`);
  await b.chooseOptions({ style });
  await b.click('#options-open');
  const optionsStatus = await b.evaluate('optionsStorageStatus.textContent');
  assert.match(optionsStatus, /only apply while this file is open/);
  await b.click('#player-name');
  await b.send('Input.insertText', { text: 'Temporary' });
  const nameStatus = await b.evaluate('nameStorageStatus.textContent');
  assert.match(nameStatus, /only apply while this file is open/);
  await b.click('#options-dialog [autofocus]');
  await b.press('Space');
  await until(b, `game.phase === 'playing' && game.ball.vy < 0`);
  const catches = await b.evaluate(`['wide', 'pierce', 'fireball', 'shrink'].map(type => {
    const before = game.score;
    game.spawn(game.x, PADDLE_Y, type);
    game.moveDrops(.001);
    updatePanel();
    const active = [...document.querySelectorAll('#active-list li:not([hidden]) strong')].map(n => n.textContent);
    return [type, game.score - before, active.sort()];
  })`);
  assert.deepEqual(catches, [
    ['wide', 100, ['Wide']], ['pierce', 100, ['Pierce', 'Wide']],
    ['fireball', 100, ['Fireball', 'Wide']], ['shrink', 0, ['Fireball', 'Shrink']]
  ]);
  await b.press('KeyP');
  const frozen = () => b.evaluate(`JSON.stringify([game, document.querySelector('#active-list').innerHTML])`);
  const paused = await frozen();
  await shot(b, `${style}-caught`);
  await b.click('#help-open');
  const matched = await b.evaluate(`(() => {
    guideScenes.get('replacement').scrollIntoView({ block: 'center' });
    const icon = document.querySelector('#active-list [data-effect=shrink] canvas').getContext('2d');
    const sample = guideScenes.get('shrink').getContext('2d').getImageData(5, 7, 40, 28).data;
    return icon.getImageData(0, 0, 40, 28).data.every((v, i) => v === sample[i]);
  })()`);
  assert.ok(matched, 'Illustrated Shrink must match its actual Active icon');
  await shot(b, `${style}-replacement`);
  await b.click('#help-dialog [autofocus]');
  assert.equal(await frozen(), paused);
  assert.deepEqual(await b.evaluate('[game.phase, capture, document.activeElement.id]'), ['paused', 'free', 'help-open']);
  await b.press('KeyP');
  assert.equal(await b.evaluate('game.phase'), 'playing');
  await b.evaluate(`game.finish('loss', game.rallyEnd()); updatePanel()`);
  const result = await b.evaluate('scoreResult.textContent');
  assert.match(result, /storage is unavailable.*still play/);
  await shot(b, `${style}-storage`);
  await b.click('#action');
  assert.deepEqual(await b.evaluate('[game.phase, game.level, game.lives, game.score]'), ['ready', 0, 3, 0]);
  await b.press('Space');
  await until(b, `game.phase === 'playing' && game.ball.y < PADDLE_Y - 20`);
  await verifyLoads(b);
  record.examples.push({ style, catches, matched, frozenOnReturn: true, nameStatus, optionsStatus, result, relaunched: true });
}

try {
  await withChrome(async b => {
    await openCopy(b);
    await loadFavicon(b.evaluate);
    const initial = await b.evaluate('JSON.stringify(game)');
    record.initialLoads = b.resources.map(r => r.path);
    const hiddenTools = await b.evaluate(`[document.querySelectorAll('[id^="lab-"],[data-trial],[data-lab]').length,
      typeof createLab, typeof labExperiments, typeof LAB_CUES, typeof preview, typeof lab, currentUser.textContent]`);
    assert.deepEqual(hiddenTools, [0, 'undefined', 'undefined', 'undefined', 'undefined', 'undefined', 'Anonymous']);
    record.shortcuts = ['KeyL', 'KeyR', 'Digit1', 'Digit2', 'Digit3', 'Digit9'];
    for (const key of record.shortcuts) {
      await b.press(key);
      assert.equal(await b.evaluate('JSON.stringify(game)'), initial, key);
    }
    await shot(b, 'first-light');
    await b.click('#options-open');
    assert.deepEqual(await b.evaluate(`Array.from(document.querySelectorAll('#options-dialog [data-style]'),
      button => button.textContent)`), ['Retro', 'Modern', 'Pinball', 'Industrial']);
    await b.click('#player-name');
    for (const code of ['KeyL', 'KeyP', 'KeyM', 'Digit2', 'ArrowRight']) await b.press(code);
    await b.send('Input.insertText', { text: 'Copy Pilot' });
    assert.deepEqual(await b.evaluate('[JSON.stringify(game), sound.enabled, keys.size, document.activeElement.id]'),
      [initial, true, 0, 'player-name']);
    await b.click('#options-dialog [autofocus]');
    for (const style of ['retro', 'realistic', 'tech-noir']) {
      await play(b, style, 'relaxed');
      await b.press('KeyP');
      await until(b, '!document.pointerLockElement');
      await b.click('#restart');
      await b.click('#confirm-restart');
      await until(b, `!restartDialog.open && document.activeElement.id !== 'confirm-restart'`);
      assert.deepEqual(await b.evaluate('[game.phase, game.level, game.lives, game.score]'), ['ready', 0, 3, 0]);
    }
    await play(b, 'modern', 'arcade');
    for (let lives = 2; lives >= 0; lives--) {
      await until(b, `game.ball.vy > 0 && game.ball.y > 275 && document.pointerLockElement === arena`);
      await b.moveBy(landing(await b.evaluate('game.ball')) < 320 ? 1200 : -1200);
      await until(b, `game.lives === ${lives} && game.phase !== 'playing'`);
      if (lives) await b.press('Space');
    }
    await until(b, `!document.pointerLockElement && game.phase === 'lost'`);
    record.saved = await b.evaluate('readRankings(localScores).rankings');
    assert.deepEqual(record.saved, { relaxed: [], arcade: [{ name: 'Copy Pilot', score: await b.evaluate('game.score') }] });
    await shot(b, 'result');
    await verifyLoads(b);
    assert.deepEqual([...new Set(b.resources.map(r => r.path))].sort(),
      copied.filter(p => (p === 'favicon.svg' || !p.endsWith('.svg')) &&
        !/^(?:licen[cs]e|copying|notice)(?:\.|$)/i.test(p)));
  }, { profile });
  await withChrome(async b => {
    await openCopy(b);
    assert.equal(await b.evaluate('currentUser.textContent'), 'Copy Pilot');
    record.reopenedOptions = await b.evaluate('[document.body.dataset.look, game.mode, game.phase, game.score]');
    assert.deepEqual(record.reopenedOptions, ['modern', 'arcade', 'ready', 0]);
    await shot(b, 'reopened-options');
    await b.chooseOptions({ style: 'retro' });
    await b.click('#scores-open');
    assert.equal(await b.evaluate('scoreMode.value'), 'arcade');
    record.reopened = await b.evaluate('readRankings(localScores).rankings');
    assert.deepEqual(record.reopened, record.saved);
    assert.equal(await b.evaluate(`document.querySelector('#ranking-list bdi').textContent`), 'Copy Pilot');
    await shot(b, 'reopened');
    await verifyLoads(b);
  }, { profile });
  for (const style of looks) await withChrome(b => examples(b, style));
  record.passed = true;
  console.log('Player:', copied.length, 'files, all four styles, live sound, illustrated rules, lock recovery, scores on reopen and simulated storage denial.');
} finally {
  writeFileSync(join(directory, 'portable.json'), JSON.stringify(record, null, 2) + '\n');
  rmSync(profile, { recursive: true, maxRetries: 6, retryDelay: 150 });
}
