import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { entry, withChrome } from './chrome.mjs';
import { pickLab } from './lab-ui.mjs';

const [directory] = process.argv.slice(2);
assert.ok(directory && entry === 'develop',
  'Usage: with BRICKWAVE_ENTRY=develop, node tests\\browser\\lab-touch.mjs new-evidence-directory');
mkdirSync(directory);
const evidence = {};

await withChrome(async b => {
  const save = async name => writeFileSync(join(directory, `${name}.png`), await b.screenshot());
  const phase = () => b.evaluate('[game.phase, !!document.pointerLockElement]');
  const trial = () => b.evaluate('game.boards[0].id');
  const desktop = () => b.evaluate(`['#cabinet', '.stats', '#options-open', '#pause', '#touch-steer']
    .map(selector => document.querySelector(selector).getBoundingClientRect().toJSON())`);
  const preview = () => b.evaluate(`[document.querySelector('#lab-touch').ariaPressed, touchMode, navigator.maxTouchPoints]`);
  const center = async (selector, where = .5) => {
    const r = await b.rect(selector);
    assert.ok(r.width && r.height, `Missing ${selector}`);
    return { x: r.x + r.width * where, y: r.y + r.height / 2 };
  };
  const mouse = (type, point, pressed) => b.send('Input.dispatchMouseEvent', {
    type, ...point, button: type === 'mouseMoved' ? 'none' : 'left', buttons: pressed ? 1 : 0, clickCount: 1
  });
  const until = async expression => {
    for (let i = 0; i < 75; i++) {
      if (await b.evaluate(expression)) return;
      await wait(20);
    }
    assert.fail(expression);
  };

  await b.resize(1440, 900);
  await b.open();
  await b.evaluate(`(() => {
    window.previewPointerTrail = [];
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'lostpointercapture', 'mouseup']) {
      window.addEventListener(type, event => {
        previewPointerTrail.push([type, event.target.id, event.button, event.buttons, event.clientX, event.clientY]);
        if (previewPointerTrail.length > 24) previewPointerTrail.shift();
      }, true);
    }
  })()`);
  await b.evaluate('document.fonts.ready');
  const baseline = await desktop();
  assert.deepEqual(await preview(), ['false', false, 0]);
  assert.deepEqual(await b.evaluate('[location.protocol, navigator.onLine]'), ['file:', false]);
  await pickLab(b, 'switchback', { collapse: false });
  await b.click('#lab-touch');
  assert.deepEqual(await preview(), ['true', true, 0]);
  await save('lab-toggle');
  await b.click('#lab-close');
  const slider = await b.rect('#touch-steer');
  assert.equal(slider.width, 370);
  assert.equal(slider.bottom, 884);
  await save('lab-ready');

  const start = await center('#touch-steer', .3);
  const initial = await b.evaluate('game.x');
  await b.moveMouse(start.x, start.y);
  assert.equal(await b.evaluate('target'), null, 'Hover must not steer');
  await mouse('mousePressed', start, true);
  assert.deepEqual(await b.evaluate('[game.x, steeringStrip.hasPointerCapture(steering.id)]'), [initial, true]);
  await mouse('mouseMoved', { x: start.x + 105, y: start.y }, true);
  await until(`game.x > ${initial + 130}`);
  const right = await b.evaluate('game.x');
  await mouse('mouseMoved', { x: start.x + 34, y: start.y }, true);
  await until(`game.x < ${right - 40}`);
  const crossed = await center('#touch-action');
  await mouse('mouseMoved', crossed, true);
  await mouse('mouseReleased', crossed, false);
  const trail = await b.evaluate('previewPointerTrail.slice()');
  writeFileSync(join(directory, 'drag-events.json'), JSON.stringify(trail, null, 2));
  await until('steering === null && target === null');
  assert.deepEqual(await phase(), ['ready', false], 'Dragging onto Launch must not activate it');
  evidence.drag = { before: initial, right, reversed: await b.evaluate('game.x') };
  assert.deepEqual(await b.evaluate('[steering, target, touchTaps.size]'), [null, null, 0]);

  await b.click('#touch-action', 'right');
  assert.deepEqual(await phase(), ['ready', false]);
  await b.click('#touch-action');
  assert.deepEqual(await phase(), ['playing', false]);
  await until('!document.querySelector("#touch-switchback").disabled');
  const vx = await b.evaluate('game.ball.vx');
  await b.click('#touch-switchback');
  assert.ok(vx * await b.evaluate('game.ball.vx') < 0);
  assert.equal(await b.evaluate('game.abilities.switchback'), 0);
  await save('lab-switchback');
  await b.click('#touch-pause');
  assert.deepEqual(await phase(), ['paused', false]);
  assert.equal(await b.evaluate('document.activeElement.id'), 'touch-pause');
  await b.click('#help-open');
  assert.match(await b.evaluate(`document.querySelector('[data-example="aim"]').textContent`), /bottom strip/);
  await b.click('#help-dialog [autofocus]');
  await b.click('#touch-pause');
  assert.deepEqual(await phase(), ['playing', false]);
  await mouse('mousePressed', start, true);
  await mouse('mouseMoved', { x: start.x + 24, y: start.y }, true);
  await b.evaluate("dispatchEvent(new Event('blur'))");
  await mouse('mouseReleased', await center('#touch-pause'), false);
  assert.deepEqual(await phase(), ['paused', false]);
  assert.deepEqual(await b.evaluate('[steering, target, touchTaps.size]'), [null, null, 0]);
  await b.click('#touch-restart');
  await b.click('#restart-dialog [autofocus]');
  assert.deepEqual(await phase(), ['paused', false]);
  await b.click('#touch-restart');
  await b.click('#confirm-restart');
  assert.deepEqual(await phase(), ['ready', false]);
  assert.equal(await trial(), 'switchback', 'Restart returns to the trial, not the campaign');

  await b.resize(390, 720);
  await pickLab(b, 'step');
  assert.deepEqual(await preview(), ['true', true, 0]);
  await b.click('#touch-action');
  for (let i = 1; i <= 2; i++) {
    // Stage an approach, but use the live paddle return to charge Side Step.
    await b.evaluate(`Object.assign(game.ball, { x: game.x, y: PADDLE_Y - RADIUS - 2, vx: 0, vy: game.speed })`);
    await until(`game.abilities.sideStep === ${i}`);
  }
  await until('!document.querySelector("#touch-side-step").disabled');
  await b.click('#touch-side-step');
  assert.equal(await b.evaluate('game.sideOpen'), true);
  await save('lab-side-step');
  await b.click('#lab-toggle');
  await b.click('#lab-touch');
  assert.deepEqual(await preview(), ['false', false, 0]);
  assert.deepEqual(await phase(), ['paused', false], 'Turning the preview off must not resume or capture');
  await b.click('#lab-touch');
  assert.deepEqual(await preview(), ['true', true, 0]);
  await b.click('#lab-exit');
  assert.deepEqual(await preview(), ['false', false, 0]);
  assert.equal(await b.evaluate('game === campaign && !document.body.hasAttribute("data-lab")'), true);
  await b.resize(1440, 900);
  assert.deepEqual(await desktop(), baseline, 'Exiting Lab restores desktop geometry');
  await b.click('#action');
  await until('game.phase === "playing" && document.pointerLockElement === arena');
  await b.press('KeyP');
  await until('game.phase === "paused" && !document.pointerLockElement');
  await b.open();
  assert.deepEqual(await preview(), ['false', false, 0], 'Preview must not persist on reload');
  assert.deepEqual(await phase(), ['ready', false]);
  assert.deepEqual(b.errors, []);
  evidence.browser = b.product;
  evidence.slider = slider;
  evidence.actions = ['launch', 'switchback', 'pause', 'resume', 'cancel restart', 'restart trial', 'side step', 'exit'];
  writeFileSync(join(directory, 'lab-touch.json'), JSON.stringify(evidence, null, 2) + '\n', { flag: 'wx' });
});
console.log('Offline Lab mouse preview, trial restart and desktop handoff passed');
