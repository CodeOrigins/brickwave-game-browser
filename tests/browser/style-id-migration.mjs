import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { entry, withChrome } from './chrome.mjs';

async function reload(b) {
  await b.evaluate('window.beforeStyleMigrationReload = true');
  await b.send('Page.reload');
  for (let i = 0; i < 100; i++) {
    if (await b.evaluate('!window.beforeStyleMigrationReload && document.readyState === "complete"')) return;
    await wait(25);
  }
  assert.fail('Reload did not finish after migrating saved style IDs');
}

await withChrome(async b => {
  await b.open();
  for (const [oldStyle, style] of [['realistic', 'pinball'], ['tech-noir', 'industrial']]) {
    const raw = JSON.stringify({ style: oldStyle, mode: 'arcade' });
    await b.evaluate(`localStorage.setItem('brickwave.options.v1', ${JSON.stringify(raw)})`);
    await reload(b);
    const state = await b.evaluate(`(() => {
      const saved = JSON.parse(localStorage.getItem('brickwave.options.v1'));
      const bank = styles[document.body.dataset.look];
      return [document.body.dataset.look, game.mode, saved.style, saved.mode,
        display.art === bank.art && display.motion === bank.motion && (!sound || sound.cues === bank.cues)];
    })()`);
    assert.deepEqual(state, [style, 'arcade', style, 'arcade', true], `${oldStyle} migration`);
  }
  assert.deepEqual(b.errors, []);
});

console.log(`${entry}: both former saved style IDs migrate and persist with their selected art, motion, cues and mode.`);
