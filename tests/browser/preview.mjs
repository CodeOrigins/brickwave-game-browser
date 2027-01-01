import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { looks, withChrome } from './chrome.mjs';

const [directory] = process.argv.slice(2);
assert.ok(directory, 'Usage: node tests\\browser\\preview.mjs output-directory');
mkdirSync(directory, { recursive: true });
for (const style of looks) await withChrome(async b => {
  await b.resize(1024, 768);
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.requestAnimationFrame = f => {window.render = f;};' });
  await b.open();
  assert.deepEqual(await b.evaluate('[location.protocol, navigator.onLine]'), ['file:', false]);
  await b.chooseOptions({ style, mode: 'arcade' });
  const state = () => b.evaluate(`({
    active: [game.level, game.phase, game.score], campaign: JSON.stringify(campaign),
    draws: campaignDraws, scores: localStorage.getItem(SCORE_KEY), result: scoreResult.textContent
  })`);
  await b.evaluate(`window.campaignDraws = 0;
    campaign.random = () => { campaignDraws++; return .4; };
    render(0);`);
  const before = await state();
  await b.press('Digit3');
  const selected = await state();
  await b.press('Space');
  await b.press('Digit2');
  await b.evaluate(`game.damage(game.bricks.find(brick => brick.type === 'mystery')); render(16)`);
  const hit = await state();
  await b.evaluate(`game.finish('loss', game.rallyEnd()); updatePanel()`);
  const loss = await state();
  await b.click('#action');
  const after = await state();
  const records = { before, selected, hit, loss, after };
  writeFileSync(join(directory, `preview-${style}.json`), JSON.stringify({
    method: 'Trusted preview/serve, staged Mystery hit and terminal loss on a controlled clock, trusted Play again.',
    style, browser: b.product, errors: b.errors, records
  }, null, 2) + '\n');
  assert.deepEqual(b.errors, []);
  assert.ok(b.requests.every(url => url.startsWith('file:')));
  assert.deepEqual(selected.active, [2, 'ready', 0]);
  assert.deepEqual(hit.active, [2, 'playing', 100]);
  assert.match(loss.result, /previews do not enter/);
  for (const [label, row] of Object.entries(records)) {
    assert.equal(row.scores, before.scores, label);
    assert.equal(row.draws, 0, `${label}: campaign draw`);
    assert.ok(row.campaign === before.campaign, `${label}: altered campaign`);
  }
  assert.deepEqual(after, before);
});
