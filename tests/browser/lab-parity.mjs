import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import entries from '../../app/develop/lab/games.js';
import { looks, withChrome, ballSample, checkBall } from './chrome.mjs';
import { runDrill } from './lab-drive.mjs';
import { pickLab } from './lab-ui.mjs';

const [dir, mode] = process.argv.slice(2);
assert.ok(dir && ['relaxed', 'arcade'].includes(mode), 'Usage: node tests\\browser\\lab-parity.mjs output-directory relaxed|arcade');
mkdirSync(dir, { recursive: true });
const reference = new Map();
const records = [];
const failures = [];
for (const style of looks) {
  const reduced = (looks.indexOf(style) % 2 === 1) === (mode === 'relaxed');
  await withChrome(async browser => {
    const { resize, send, open, click, press, evaluate, errors, product, requests } = browser;
    await resize(800, 600);
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: 'window.requestAnimationFrame = f => { window.render = f; }; window.tickLab = () => render(window.clock += 20); window.clock = 0;'
    });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }] });
    await open();
    await browser.chooseOptions({ style, mode });
    if (reduced) await press('KeyM');
    await click('#lab-toggle');
    await evaluate('render(clock)');
    assert.deepEqual(await evaluate('[navigator.onLine, document.body.dataset.look, sound.enabled, display.reduced.matches]'),
      [false, style, !reduced, reduced]);
    for (const { id } of entries) {
      await pickLab(browser, id);
      const trace = [];
      const record = { id, style, mode, reduced, product };
      try {
        const original = await evaluate('JSON.stringify(game)');
        const frame = () => evaluate('tickLab()');
        record.stages = Object.keys(await runDrill(browser, id, { trace, frame }));
        if (style === 'retro') reference.set(id, trace);
        else assert.deepEqual(trace, reference.get(id), `${id}: commands or state differed across presentations`);
        await press('KeyR');
        await frame();
        assert.equal(await evaluate('JSON.stringify(game)'), original, `${id}: reset differed from entry`);
        record.ball = await evaluate(`(${ballSample})(game.ball)`);
        checkBall(style, record.ball, 245);
        record.samples = trace.length;
        record.draws = trace.at(-1).draws;
        record.cues = trace.at(-1).events.map(e => e.name);
      } catch (error) {
        failures.push(`${style}/${id}: ${error.message.split('\n')[0]}`);
        record.error = error.message.split('\n')[0];
      }
      records.push(record);
      if (record.error || ['portal', 'step', 'backfill-multi', 'courier', 'descending', 'explosive', 'fireball', 'pierce', 'relay'].includes(id)) {
        writeFileSync(join(dir, `${style}-${id}.json`), JSON.stringify(trace));
      }
    }
    assert.deepEqual(errors, []);
    assert.ok(requests.every(r => r.startsWith('file:')));
  });
}
writeFileSync(join(dir, 'replay.json'), JSON.stringify({ mode, records, failures }, null, 2) + '\n');
assert.equal(failures.length, 0, failures.join('; '));
console.log(mode, records.length, 'drill traces matched: 20 ms steps, trusted CDP inputs, opposite mute and motion');
