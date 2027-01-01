import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import entries from '../../app/develop/lab/games.js';
import { looks, withChrome } from './chrome.mjs';
import { runDrill } from './lab-drive.mjs';
import { pickLab } from './lab-ui.mjs';

const [dir, style, mode, group = 'all'] = process.argv.slice(2);
assert.ok(dir && looks.includes(style) && ['relaxed', 'arcade'].includes(mode) &&
  ['all', 'features', 'proposals'].includes(group), `Usage: node tests\\browser\\lab.mjs output-directory ${looks.join('|')} relaxed|arcade [features|proposals]`);
mkdirSync(dir, { recursive: true });
const save = (name, value) => writeFileSync(join(dir, name), JSON.stringify(value) + '\n');
const photos = new Set(['step', 'switchback', 'backfill-multi', 'courier', 'portal', 'explosive', 'fireball', 'relay']);
await withChrome(async browser => {
  const { open, resize, click, press, key, evaluate, send, screenshot, errors, requests, product } = browser;
  const reduced = (looks.indexOf(style) % 2 === 1) === (mode === 'arcade');
  const record = { style, mode, group, product, reduced, requests, errors, entries: [], passed: false };
  const shot = async name => writeFileSync(join(dir, `${name}.png`), await screenshot());
  const waitFor = async (predicate, label) => {
    for (let i = 0; i < 270; i++) {
      if (await evaluate(predicate)) return;
      await wait(14);
    }
    throw new Error(label);
  };
  const fresh = () => evaluate('JSON.stringify(game)');
  const controls = () => evaluate('[game.x, game.phase, game.reason, keys.size, target, capture, !!document.pointerLockElement, document.hasFocus()]');
  const reset = async original => {
    await press('KeyR');
    await waitFor('document.pointerLockElement === null', 'reset released pointer lock');
    assert.deepEqual(await controls(), [320, 'ready', 'start', 0, null, 'free', false, true]);
    if (original !== undefined) assert.equal(await fresh(), original);
  };
  try {
    await resize(...(mode === 'arcade' ? [800, 480] : [1440, 900]));
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }] });
    await open();
    await evaluate(`window.trusted = true; for (const type of ['keydown','pointerdown','pointermove']) {
      addEventListener(type, e => { trusted &&= e.isTrusted; }, true);
    }`);
    assert.deepEqual(await evaluate('[location.protocol, navigator.onLine]'), ['file:', false]);
    await browser.chooseOptions({ style, mode });
    const originalCampaign = await evaluate('JSON.stringify(campaign)');
    await press('Digit3');
    const before = await fresh();
    await click('#lab-toggle');
    for (const list of ['features', 'proposals'].filter(list => group === 'all' || group === list)) {
      const items = entries.filter(entry => entry.list === list);
      for (const { id } of items) {
        await pickLab(browser, id);
        const entry = { id, list };
        const original = await fresh();
        try {
          assert.equal(await evaluate('game.boards[0].id'), id);
          assert.ok(await evaluate('document.hasFocus() && game.phase === "ready" && !document.pointerLockElement'));
          const onStage = async label => {
            if (id === 'explosive' && (label === 'active-return' || label === 'restored-1')) {
              const segments = await evaluate(`[...document.querySelectorAll(
                '#active-list [data-effect="explosive"]:not([hidden]) .charges i')].map(i => i.classList.contains('filled'))`);
              (entry.segments ??= {})[label] = segments;
              assert.deepEqual(segments, label === 'active-return' ? [true, false] : [true, true]);
            }
            if (['center-clear', 'descent-0-1', 'descent-0-2', 'breach-0', 'ignited', 'first-burn',
              'armor reflected', 'through both rows'].includes(label)) return shot(`${id}-${label.replaceAll(' ', '-')}`);
          };
          entry.stages = await runDrill(browser, id, { onStage });
          if (photos.has(id)) await shot(id);
        } catch (error) {
          entry.error = error.message;
          entry.events = await evaluate('window.drillLog');
          await shot(`${id}-failed`);
        }
        await reset(original);
        entry.reset = true;
        record.entries.push(entry);
        save('journey.json', record);
      }
    }
    if (group !== 'proposals') {
      await pickLab(browser, 'indestructible');
      record.retries = [];
      const initial = await fresh();
      for (let i = 0; i < 6; i++) {
        await press('Space');
        await waitFor('game.phase === "ready" && game.reason === "miss"', `miss ${i + 1}`);
        record.retries.push(await evaluate('[game.lives, actionButton.textContent.trim(), game.bricks.length, game.lastScore]'));
      }
      assert.ok(record.retries.every(([lives, label]) => lives === 3 && label === 'Retry'));
      await reset(initial);

      await pickLab(browser, 'courier');
      const original = await fresh();
      await click('#action');
      await waitFor('capture === "locked" && document.pointerLockElement === arena && game.courier', 'locked while carrying');
      const { windowId } = await send('Browser.getWindowForTarget');
      await key('ArrowLeft', 'keyDown');
      await send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'minimized' } });
      await waitFor('!document.hasFocus() && document.hidden && !document.pointerLockElement && game.phase === "paused"', 'actual focus loss');
      const paused = await evaluate('JSON.stringify([game.ball, game.courier, game.timers])');
      await send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
      await waitFor('document.hasFocus() && !document.hidden', 'restore focus');
      assert.equal(await evaluate('JSON.stringify([game.ball, game.courier, game.timers])'), paused);
      assert.deepEqual((await controls()).slice(3), [0, null, 'free', false, true]);
      await key('ArrowLeft', 'keyUp');
      await click('#action');
      await waitFor('capture === "locked" && document.pointerLockElement === arena && game.courier', 'recaptured while carrying');
      assert.ok(await evaluate('document.querySelector("#lab-toggle").disabled'));
      await press('KeyP');
      await waitFor('!document.pointerLockElement && game.phase === "paused"', 'released capture through Pause');
      const suspended = await fresh();
      await click('#lab-toggle');
      assert.equal(await fresh(), suspended, 'opening changed the suspended rally');
      await click('#lab-close');
      assert.equal(await fresh(), suspended, 'collapsing resumed or reset the suspended rally');
      await pickLab(browser, 'relay');
      assert.ok(await evaluate('game.boards[0].list === "proposals" && !game.courier && !game.shards.length && !sound.channel'));
      await pickLab(browser, 'courier');
      assert.equal(await fresh(), original);
      await shot('resumed-and-switched');
      record.recovery = { focusLoss: true, lockLost: true, recaptured: true, timersFrozen: true, carriedEffectCleared: true };
    }
    await press('KeyM');
    await press('KeyL');
    const after = await fresh();
    assert.equal(after, before, 'Lab exit changed campaign preview or state');
    assert.deepEqual(await evaluate('[game === preview, game.level, game.mode, sound.enabled, sound.cues === styles[document.body.dataset.look].cues]'),
      [true, 2, mode, false, true]);
    assert.equal(await evaluate('JSON.stringify(campaign)'), originalCampaign);
    await click('#restart');
    await click('#confirm-restart');
    // A closed dialog can still own the next Space until Chrome restores focus.
    await waitFor(`game.canChooseMode && !restartDialog.open && !restartDialog.contains(document.activeElement)`,
      'restart returned focus to the game');
    assert.deepEqual(await controls(), [320, 'ready', 'start', 0, null, 'free', false, true]);
    assert.ok(await evaluate('game === campaign && localStorage.getItem(SCORE_KEY) === null'));
    await press('Space');
    await waitFor('game.level === 0 && game.score > 0', 'ordinary post-Lab campaign hit');
    record.returned = await evaluate(`({ campaign: game === campaign, board: game.level + 1, score: game.score,
      focus: document.hasFocus(), lock: document.pointerLockElement?.id ?? null, scores: localStorage.getItem(SCORE_KEY) })`);
    assert.ok(record.returned.campaign && record.returned.focus && !record.returned.lock && record.returned.scores === null);
    assert.ok(await evaluate('window.trusted'));
    assert.ok(requests.every(r => r.startsWith('file:')));
    assert.deepEqual(errors, []);
    const failures = record.entries.filter(entry => entry.error);
    assert.equal(failures.length, 0, failures.map(entry => `${entry.id}: ${entry.error}`).join('\n'));
    record.passed = true;
    console.log(style, mode, record.entries.length, 'trusted offline drill openings and clean resets');
  } finally {
    save('journey.json', record);
  }
});
