'use strict';

const INDUSTRIAL = courtArt({
  controls: VECTOR_CONTROLS,
  feature: { box: rect, gold: '#ffbb50', ink: '#0a1114', cap: 'square',
    font: 'bold 19px monospace', statusFont: 'bold 23px monospace' },
  colors: [
    ['#de673f', '#ffc080'], ['#dd983a', '#ffe2a0'], ['#c6b06b', '#fff0ba'],
    ['#57b399', '#ceffb2'], ['#56a8b7', '#bff8fa'], ['#898bbc', '#dde1fa'], ['#bb737a', '#ffceb7']
  ],
  shadow: '#0002087c',
  aura: '#0b2137',

  brick(ctx, brick, row, variant) {
    const { type, hp } = brick;
    const [paint, lip] = hp ? this.colors[row] : ['#6b7980', '#becbd0'];
    rect(ctx, gradient(ctx, 0, 24, lip, paint, '#506169', '#273238', '#101519'), 0, 0, 48, 24);
    rect(ctx, '#141d21', 2, 2, 44, 19);
    rect(ctx, paint, 2, 2, 41, 16);
    const enamel = ctx.createLinearGradient(3, 0, 42, 14);
    enamel.addColorStop(0, '#fffad980');
    enamel.addColorStop(.36, '#fffad900');
    enamel.addColorStop(1, '#10151f7a');
    rect(ctx, enamel, 2, 2, 41, 16);
    rect(ctx, '#879a9970', 3, 19, 40, 1);
    bevel(ctx, BRICK_W, BRICK_H, lip, '#02080bc9');
    for (let i = 0; i < 23; i++) {
      const x = (i * 19 + variant * 11) % 39;
      rect(ctx, i % 2 ? '#07091250' : '#ffefd262', x + 3, 2 + (i * 7 + x) % 16, 1 + i % 4, .8);
    }
    for (let x = 6; x < 40; x += 5) {
      rect(ctx, '#121b1d85', x, 5, 2, 9);
      rect(ctx, '#fff5c352', x, 14, 2, 1);
    }
    rect(ctx, '#0b1417', 35, 3, 10, 16);
    const damaged = type === 'armored' && !hasArmor(brick);
    rect(ctx, damaged ? '#342b28' : '#edffcd', 37, 5, 6, 4);
    rect(ctx, '#ffb334', 37, 12, 6, 4);
    if (type === 'teleporter') {
      rect(ctx, '#071217', 3, 2, 42, 18);
      for (let i = 0; i < 3; i++) {
        ctx.strokeStyle = i === 1 ? '#42c2ce' : '#98ffde';
        ctx.lineWidth = 2;
        ctx.strokeRect(7 + 6 * i, 4 + i * 3, 34 - i * 12, 14 - 6 * i);
      }
    } else if (type === 'armored') {
      rect(ctx, '#121613', 4, 2, 30, 18);
      for (let i = 0; i < 4; i++) {
        const y = 3 + i * 4;
        ctx.fillStyle = gradient(ctx, y, 3, '#fff4cb', '#98a3a1', '#4e5455');
        ctx.beginPath();
        ctx.moveTo(5, y);
        ctx.lineTo(17, y + (damaged ? 2 : 0));
        ctx.lineTo(damaged ? 21 - i : 33, y);
        ctx.lineTo(damaged ? 23 - i : 33, y + 3);
        ctx.lineTo(5, y + 3);
        ctx.fill();
        if (damaged) rect(ctx, '#d16b29', 23 + i % 2, y + 1, 6, 1.5);
      }
      if (damaged) {
        ctx.strokeStyle = '#ffca83';
        ctx.lineWidth = 2;
        ctx.stroke(new Path2D('M23 1L18 8L25 12L17 20'));
      }
    } else if (type === 'reinforced') {
      rect(ctx, '#131614', 3, 2, 32, 18);
      for (let i = 0; i < hp; i++) {
        const x = 5 + 10 * i;
        rect(ctx, gradient(ctx, 3, 16, '#ffffe5', '#ffc551', '#c5841a', '#754935'), x, 3, 8, 16);
        rect(ctx, '#131718', x + 1, 6, 6, 3);
      }
    } else {
      screw(ctx, 5, 16, '#d9c39d');
      stencil(ctx, brick, '#0e161a', '#fff8cc');
    }
  },

  pickup(ctx, type) {
    const color = POWER_COLORS[type], danger = HAZARDS.has(type);
    rect(ctx, color, -18, -12, 36, 24);
    rect(ctx, danger ? '#340f18' : '#142129', -17, -10, 34, 20);
    for (const x of [-17, 14]) for (let i = -8; i < 9; i += 5) rect(ctx, color, x, i, 3, 3);
    badgeSymbol(ctx, type, color);
  },
  drawFlame(ctx, x, y) {
    symbol(ctx, 'fireball', '#ffb746', x, y, .8);
  },

  paddle(ctx, w, timers) {
    const strip = timers.wide ? '#89ffac' : timers.shrink ? '#ff6477' : timers.magnet ? '#cb9cff' : '#ffb02c';
    rect(ctx, gradient(ctx, 0, 16, '#f5ffe9', '#687d7b', '#283236', '#10181a', '#718482'), 0, 0, w, 16);
    rect(ctx, '#e9fffe', 0, 0, w, 2);
    rect(ctx, '#0a1114', 14, 3, w - 28, 10);
    rect(ctx, strip, 17, 5, w - 34, 5);
    for (let x = 20; x < w - 18; x += 6) rect(ctx, '#211f15', x, 5, 2, 5);
    for (const x of [0, w - 16]) {
      rect(ctx, gradient(ctx, 0, 16, '#fffed0', strip, '#906426', '#4d3422'), x, 0, 16, 16);
      ctx.save();
      ctx.translate(x, 0);
      ctx.fillStyle = '#0a1618';
      ctx.fill(new Path2D('M0 10L6 2H11L1 15H0ZM7 15L16 3V10L12 15Z'));
      ctx.restore();
    }
    for (const x of [18, w - 19]) screw(ctx, x, 12, '#a9b3aa');
    rect(ctx, '#456268', w / 2 - 10, 1, 20, 12);
    rect(ctx, '#111718', w / 2 - 9, 2, 18, 10);
    rect(ctx, timers.magnet ? strip : '#90fcfd', w / 2 - 6, 5, 12, 3);
    rect(ctx, '#080e1280', w - 16, 2, 16, 14);
    rect(ctx, '#8cb4ae', 18, 12, w - 36, 1);
    bevel(ctx, w, 16, '#fff7d8ea', '#050b0fbb');
  },

  ghost(ctx, ghost, age) {
    const carrier = ghost.type === 'carrier';
    const light = carrier ? '#ffbf5a' : '#b6a7ff';
    const dome = ctx.createRadialGradient(-8, -10, 1, -6, -6, 24);
    ['#ffffed', light, '#627983', '#25323a', '#0c141d'].forEach((c, i) => dome.addColorStop(i / 4, c));
    rect(ctx, dome, -16, -16, 32, 32);
    ctx.beginPath();
    ctx.arc(0, 0, 14.6, 2.5, 5.1);
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#eafff8';
    ctx.stroke();
    rect(ctx, '#779c9b', -12, 4, 24, 1);
    rect(ctx, '#080e13', -14, -8, 28, 12);
    for (const x of [-6, 6]) {
      rect(ctx, light, x + Math.sign(ghost.vx) - 3, -6, 6, 8);
      rect(ctx, '#fff', x - 2, -5, 3, 3);
    }
    const sweep = Math.round(3 * Math.sin(age * 6));
    rect(ctx, '#fffde499', -13, -2 + sweep, 26, 1);
    if (carrier) {
      rect(ctx, '#aaffcb', -6, 8, 12, 3);
      rect(ctx, '#aaffcb', -1.5, 4, 3, 11);
    } else for (let x = -8; x < 10; x += 4) rect(ctx, light, x, 7, 2, 4);
  },

  trail(ctx, { x, y, boost }, trail, glow) {
    ctx.strokeStyle = glow;
    for (let i = 1; i < trail.length; i++) {
      ctx.globalAlpha = .08 * (6 - i);
      ctx.lineWidth = (6 - i) * .8;
      ctx.beginPath();
      ctx.moveTo(trail[i].x, trail[i].y);
      ctx.lineTo(trail[i - 1].x, trail[i - 1].y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (boost) for (const side of [-1, 1]) {
      for (const d of [-3, 2]) rect(ctx, '#ffc747', x + 13 * side - 2, y + d, 4, 3);
    }
  },
  ball(ctx) {
    const glass = ctx.createRadialGradient(-3, -4, 1, -2, -2, 10.8);
    glass.addColorStop(0, '#fff');
    glass.addColorStop(.4, '#f5ffff');
    glass.addColorStop(.64, '#b0f4ff');
    glass.addColorStop(.78, '#529cbe');
    glass.addColorStop(.91, '#17334b');
    glass.addColorStop(1, '#47788e');
    rect(ctx, glass, -8, -8, 16, 16);
    rect(ctx, '#ffffff', -5, -5, 6, 2);
    rect(ctx, '#ffffff', -6, -2, 6, 1);
    ctx.beginPath();
    ctx.arc(0, 0, 7.2, 2.7, 5.4);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-.5, -.5, 7, .6, 2.2);
    ctx.strokeStyle = '#79d2ec';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
});
