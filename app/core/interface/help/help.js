'use strict';

document.querySelector('main').insertAdjacentHTML('beforebegin', `
  <dialog id="help-dialog" class="player-dialog" aria-labelledby="help-title">
    <form method="dialog" class="dialog-heading">
      <h2 id="help-title" data-text="guideTitle"></h2>
      <button autofocus data-text="close"></button>
    </form>
    <nav id="guide-nav" data-label="guideNav"></nav>
    <div id="guide-scroll" tabindex="0" data-label="guideLabel">
      <div id="guide-content"></div>
    </div>
  </dialog>
`);

const helpDialog = document.querySelector('#help-dialog');
openPlayerDialog(helpButton, helpDialog, () => prepareGuide(display.art, display.motion));

const guideScenes = new Map();
const guideCards = new Map();
const movingGuideScenes = new Set(['horizontal', 'vertical', 'teleporter', 'descending', 'drifter', 'carrier']);
let guideFrame;
const guideScroll = document.querySelector('#guide-scroll');
const guideNav = document.querySelector('#guide-nav');
const guideContent = document.querySelector('#guide-content');
for (const [group, entries] of Object.entries(GUIDE)) {
  const jump = document.createElement('button');
  jump.type = 'button';
  jump.dataset.text = group;
  const section = document.createElement('section');
  const title = document.createElement('h3');
  title.tabIndex = -1;
  title.dataset.text = group;
  jump.addEventListener('click', () => {
    title.focus({ preventScroll: true });
    section.scrollIntoView({ block: 'start' });
  });
  guideNav.append(jump);
  section.append(title);
  for (const id of entries) {
    const card = document.createElement('article');
    const canvas = document.createElement('canvas');
    const label = document.createElement('h4');
    const text = document.createElement('p');
    card.dataset.example = id;
    canvas.width = 206;
    canvas.height = 84;
    canvas.setAttribute('aria-hidden', 'true');
    guideCards.set(id, [label, text]);
    card.append(canvas, label, text);
    section.append(card);
    guideScenes.set(id, canvas);
  }
  section.dataset.guide = group;
  guideContent.append(section);
}

function guideExample(id, touch) {
  switch (id) {
    case 'pause': return touch ? text('examplePause') : 'Esc / P';
    case 'mouse': return text(touch ? 'exampleSteer' : 'exampleMouse');
    case 'action': return text(touch ? 'exampleTap' : 'exampleAction');
    case 'campaign': return [1, 2, 3].map(value => number(value, 2, false)).join('   ');
    case 'settings': return text('lookSound');
    case 'readouts': return [text('falling'), text('active')];
    case 'replacement': return [['pierce', 'fireball'], ['wide', 'shrink']];
    case 'combinations': return [['fireball', 'ball'], ['wide', 'paddle'], ['shield', 'floor']];
    case 'teleporter': return [text('gateIn'), text('gateOut')];
    case 'switchback': return touch ? text(id) : 'X';
    case 'sideStep': return touch ? text(id) : 'C';
    case 'pierce': return text('examplePierce');
    case 'fireball': return text('exampleBurn', { first: number(2), last: number(5) });
    case 'explosive': return text('exampleBlast', { count: number(2) });
    case 'discharge': return `${number(3)} → ${number(1)}`;
    case 'lightning': return text('exampleLightning', { count: number(4) });
    case 'life': return text('exampleLife', { count: number(1) });
  }
}

function drawGuideScene(id, ctx, art, motion, time = 0, touch = false) {
  ctx.clearRect(0, 0, 206, 84);
  const example = guideExample(id, touch);
  const helper = { art, motion };
  const tile = (type, x, y, extra = {}) => {
    const brick = { type, x, y, row: 0, hp: 1, ...extra };
    art.drawBrickShadow(ctx, brick);
    Display.prototype.drawTile.call(helper, ctx, brick, 1);
  };
  const ball = (x, y, glow = ballGlow({})) => art.drawBall(ctx, { x, y }, [], glow);
  const pickup = (type, x, y) => art.drawPickup(ctx, type, x, y);
  const paddle = (x = 103, width = 112, timers = {}) => {
    ctx.save();
    ctx.translate(0, 61 - PADDLE_Y);
    art.drawPaddle(ctx, { x, width, timers });
    ctx.restore();
  };
  const arrow = (x, y, direction) => waveArrow(ctx, x, y, direction, art.feature.gold);
  const label = (copy, x, y, width = 188) => sign(ctx, copy, x, y, '#fff3bd', 'bold 13px system-ui', width);
  const shard = (x, y) => Display.prototype.drawShard.call(helper, ctx, { x, y });
  const bar = (x, y, type, fills) => {
    art.feature.box(ctx, '#9a9abe', x, y, 70, 10, 3);
    art.feature.box(ctx, '#0b1026', x + 1, y + 1, 68, 8, 2);
    const width = (66 - (fills.length - 1) * 2) / fills.length;
    fills.forEach((fill, i) => {
      art.feature.box(ctx, fill ? POWER_COLORS[type] : '#2a314d', x + 2 + i * (width + 2), y + 2, fill ? width * fill : width, 6, 1);
    });
  };
  const phase = (1 - Math.cos(time * Math.PI)) / 2;
  if (Object.hasOwn(POWER_COLORS, id)) pickup(id, 25, 21);
  switch (id) {
    case 'aim': case 'pause': case 'mouse': case 'action':
      paddle(); ball(id === 'aim' ? 139 : 103, 49);
      if (id === 'aim') { arrow(112, 29, 0); arrow(167, 31, 1); }
      else label(example, 103, 22);
      return;
    case 'campaign': case 'settings':
      for (let i = 0; i < 3; i++) tile('ordinary', 25 + i * 54, 18, { row: i });
      label(example, 103, 61);
      return;
    case 'readouts':
      label(example[0], 45, 17, 84); label(example[1], 144, 17, 96);
      pickup('shrink', 45, 41); arrow(45, 63, 0);
      pickup('wide', 111, 39); bar(132, 34, 'wide', [.65]);
      pickup('explosive', 111, 66); bar(132, 61, 'explosive', [1, 0]);
      return;
    case 'replacement':
      example.forEach(([before, after], row) => {
        const y = 25 + row * 36;
        pickup(before, 34, y); pickup(after, 157, y); arrow(93, y, 1);
      });
      return;
    case 'combinations':
      example.forEach(([type, object], col) => {
        const x = 37 + col * 66;
        pickup(type, x, 29);
        label(text(object), x, 59, 64);
      });
      return;
    case 'armored': case 'reinforced': case 'regenerating':
      tile(id, 34, 25, { hp: id === 'reinforced' ? 3 : 2 });
      arrow(104, 36, 1);
      tile(id, 124, 25, { hp: id === 'reinforced' ? 2 : 1, repair: 4 });
      return;
    case 'ordinary':
      tile(id, 39, 23); tile(id, 119, 23, { power: 'wide' });
      pickup('wide', 143, 65);
      return;
    case 'indestructible': case 'mystery':
      tile(id, 78, 19, { hp: id === 'mystery' ? 1 : 0 });
      if (id === 'mystery') pickup('discharge', 103, 61);
      else ball(113, 62);
      return;
    case 'blast': case 'fuse':
      for (let i = 0; i < 3; i++) tile(i === 0 && id === 'blast' ? 'explosive' : 'ordinary', 18 + i * 60, 28,
        { row: i, fuse: i === 0 && id === 'fuse' ? 1 : undefined });
      if (id === 'blast') motion.drawFlash(ctx, { name: 'blast', x: 43, y: 41, life: .19 });
      return;
    case 'backfill':
      tile('backfill', 79, 9, { fullHp: 3, hp: 2 }); shard(103, 56);
      return;
    case 'horizontal':
      tile('indestructible', 28 + phase * 100, 36, { hp: 0 });
      arrow(24, 20, -1); arrow(182, 20, 1);
      return;
    case 'vertical': case 'teleporter':
      tile('teleporter', 28, id === 'vertical' ? 7 + phase * 45 : 20, { hp: 0 });
      tile('teleporter', 129, 20, { hp: 0 });
      if (id === 'teleporter') {
        label(example[0], 52, 11, 86);
        label(example[1], 153, 11, 86);
        arrow(103, 32, 1);
        ball(time % 2 < 1 ? 52 : 153, time % 2 < 1 ? 58 : 60 + phase * 12);
      }
      else arrow(101, 31, 0);
      return;
    case 'descending':
      for (const x of [46, 112]) tile('ordinary', x, 7 + Math.floor(phase * 2.99) * 14, { descentHome: 7 });
      for (let x = 30; x < 176; x += 12) art.feature.box(ctx, art.feature.gold, x, 69, 8, 4, 1);
      return;
    case 'drifter': case 'carrier':
      art.drawGhost(ctx, { x: 49 + phase * 64, y: 31, vx: time % 2 < 1 ? 1 : -1, type: id }, time);
      ball(145, 40);
      if (id === 'carrier') pickup('wide', 121, 64);
      return;
    case 'switchback':
      ball(103, 40); arrow(73, 40, -1); arrow(133, 40, 1); label(example, 103, 68);
      return;
    case 'sideStep':
      tile('indestructible', 15, 26, { hp: 0, slide: -50, shutter: true });
      tile('indestructible', 130, 26, { hp: 0, shutter: true });
      label(example, 103, 62);
      return;
    case 'wide': case 'shrink':
      paddle(112, id === 'wide' ? 164 : 76, { [id]: 1 });
      return;
    case 'laser': case 'shield': case 'magnet':
      paddle(116, 112, { [id]: 1 });
      if (id === 'magnet') ball(116, 51, POWER_COLORS.magnet);
      else {
        ctx.save();
        ctx.translate(0, 75 - SHIELD_Y);
        art.drawWeapons(ctx, { timers: { [id]: 1 }, shots: id === 'laser' ?
          [{ x: 70, y: 579 }, { x: 162, y: 579 }] : [] });
        ctx.restore();
      }
      return;
    case 'portal': case 'courier':
      if (id === 'portal') {
        ctx.save();
        ctx.translate(193 - SIZE, 51 - PADDLE_Y);
        art.drawDoor(ctx, { side: 1 }, 4);
        ctx.restore();
      } else art.feature.box(ctx, art.feature.gold, 13, 38, 12, 39, 4);
      paddle(id === 'portal' ? 135 : 83, 92);
      arrow(103, 28, id === 'portal' ? 1 : -1);
      return;
    case 'pierce': case 'fireball': case 'explosive':
      tile('ordinary', 82, 31, { burn: id === 'fireball' });
      tile(id === 'pierce' ? 'armored' : 'ordinary', 146, 31, { hp: 2 });
      ball(72, id === 'pierce' ? 37 : 66, POWER_COLORS[id]);
      label(example, 143, 15, 119);
      return;
    case 'slow': case 'accelerate': case 'multiball': case 'discharge':
      for (const [x, y] of id === 'multiball' ? [[76, 49], [121, 28], [169, 59]] :
        id === 'discharge' ? [[159, 49]] : [[105, 45], [id === 'slow' ? 129 : 176, 45]]) {
        ball(x, y, POWER_COLORS[id]);
      }
      if (id === 'discharge') label(example, 77, 49);
      return;
    case 'lightning': case 'life':
      label(example, 126, 42, 142);
      if (id === 'lightning') for (let i = 0; i < 3; i++) tile('ordinary', 44 + i * 50, 53, { row: i });
  }
}

function prepareGuide(art, motion, resetScroll = true) {
  cancelAnimationFrame(guideFrame);
  if (resetScroll) guideScroll.scrollTop = 0;
  for (const [id, elements] of guideCards) {
    const copy = guideText(id, touchMode);
    elements.forEach((element, i) => {
      if (element.textContent !== copy[i]) element.textContent = copy[i];
    });
  }
  for (const [id, canvas] of guideScenes) drawGuideScene(id, canvas.getContext('2d'), art, motion, 0, touchMode);
  const reduced = display.reduced;
  let last = 0;
  function animate(now) {
    if (!helpDialog.open) return;
    if (!reduced.matches && now - last >= 65) {
      last = now;
      const viewport = guideScroll.getBoundingClientRect();
      for (const id of movingGuideScenes) {
        const canvas = guideScenes.get(id);
        const box = canvas.getBoundingClientRect();
        if (box.bottom > viewport.top && box.top < viewport.bottom) {
          drawGuideScene(id, canvas.getContext('2d'), art, motion, now / 1000);
        }
      }
    }
    guideFrame = requestAnimationFrame(animate);
  }
  guideFrame = requestAnimationFrame(animate);
}
