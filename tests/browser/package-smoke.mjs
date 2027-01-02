import assert from 'node:assert/strict';
import { join, sep } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { loadFavicon, looks, withChrome } from './chrome.mjs';
import { verifyLocalizedHelp } from './localized-help.mjs';

export function checkOffline(root, names, version) {
  return withChrome(async browser => {
    const { open, resize, evaluate, resources, errors, product, chooseOptions, press, click } = browser;
    await resize(1024, 768);
    await open(join(root, 'index.html'));
    assert.deepEqual(await evaluate('[location.protocol, navigator.onLine, game.phase]'), ['file:', false, 'ready']);
    assert.equal(await evaluate('gameVersion'), version, 'Game version differs from its manifest');
    await loadFavicon(evaluate);
    const initial = await evaluate('JSON.stringify(game)');
    for (const key of ['KeyL', 'KeyR', 'Digit1', 'Digit2', 'Digit3']) await press(key);
    assert.equal(await evaluate('JSON.stringify(game)'), initial, 'Developer shortcuts must do nothing');
    assert.deepEqual(await evaluate('[typeof lab, typeof preview, document.querySelectorAll("[id^=lab-]").length]'),
      ['undefined', 'undefined', 0]);
    for (const style of looks) {
      await chooseOptions({ style });
      await click('#help-open');
      assert.deepEqual(await evaluate('document.fonts.ready.then(() => [document.body.dataset.look, guideScenes.size])'),
        [style, 42]);
      await press('Escape');
    }
    await click('#help-open');
    const languages = await verifyLocalizedHelp(browser);
    assert.equal(await evaluate('JSON.stringify(game)'), initial);
    await press('Escape');
    // Closing Help returns focus to its trigger; closing Options returns to the board.
    await chooseOptions({ style: 'modern' });
    assert.equal(await evaluate('document.activeElement.id'), 'board');
    await press('Space');
    assert.deepEqual(await evaluate('[game.phase, sound.cues === styles.modern.cues]'), ['playing', true]);
    await press('KeyP');
    assert.equal(await evaluate('game.phase'), 'paused');
    const runtime = names.filter(name => !/^(?:licen[cs]e|copying|notice)(?:\.|$)/i.test(name));
    const requested = () => [...new Set(resources.map(load => load.path.split(sep).join('/')))].sort();
    for (let i = 0; i < 100 && resources.some(load => !load.finished) && !errors.length; i++) await wait(20);
    assert.deepEqual(errors, []);
    assert.deepEqual(requested(), runtime, 'Game runtime files differ from observed requests');
    for (const load of resources) {
      assert.ok(load.protocol === 'file:' && load.finished && load.status === 200, `Invalid local load: ${load.path}`);
    }
    return { browser: product, protocol: 'file:', online: false, runtimeFiles: runtime.length,
      looks, languages, checks: 'Options, paired banks and illustrated Help, trusted serve and pause; developer keys ignored' };
  });
}
