'use strict';

const REALISTIC = courtArt({
  controls: VECTOR_CONTROLS,
  feature: { box: rounded, gold: '#ffdb73', ink: '#151e20', cap: 'round',
    font: 'bold 19px monospace', statusFont: 'bold 23px monospace' },
  colors: [
    ['#cd573c', '#ffad73', '#72291e'], ['#db803d', '#ffd28c', '#8d4024'],
    ['#d6a358', '#fff0b9', '#8c5530'], ['#96b198', '#e5efcd', '#3c645b'],
    ['#5f9eb5', '#b9e7eb', '#265578'], ['#b78679', '#ffcba6', '#633d3a'],
    ['#df6842', '#ffbe8e', '#852e27']
  ],
  shadow: '#0003097c',
  aura: '#050508',

  brick(ctx, brick, row, variant) {
    const { type, hp } = brick;
    const [clay, edge, base] = hp ? this.colors[row] : ['#788084', '#e0e4db', '#363b40'];
    rect(ctx, base, 0, 0, BRICK_W, BRICK_H);
    rect(ctx, gradient(ctx, 0, 20, edge, clay, clay, base), 0, 0, 46, 21);
    const face = ctx.createLinearGradient(3, 2, 22, 32);
    for (const [stop, color] of [[0, edge], [.42, clay], [.75, clay], [1, base]]) face.addColorStop(stop, color);
    rect(ctx, face, 2, 2, 43, 17);
    rect(ctx, '#ffcc9766', 2, 18, 42, 1);
    bevel(ctx, BRICK_W, BRICK_H, edge, '#33110577');
    // Pits have a dark upper lip and a lit lower ledge. Vary the grain, not the silhouette.
    let seed = 119 + row * 23 + variant * 313;
    const grain = n => (seed = seed * 16807 % 2147483647) % n;
    for (let i = 0; i < 89; i++) {
      const x = grain(47), y = grain(22);
      rect(ctx, i % 2 ? '#35150742' : '#fff3ca50', x, y, 1 + grain(3) * .55, 1);
      if (i % 6 === 0) rect(ctx, '#57231256', x, y - 1, 2, 1);
    }
    for (let i = 0; i < 5; i++) {
      const x = 3 + grain(38), y = i % 2 ? 0 : 17;
      rect(ctx, base, x, y, 2 + grain(4), 2);
      rect(ctx, edge, x + 1, y + 2, 2, .8);
    }
    if (type === 'teleporter') {
      rounded(ctx, '#131916', 3, 2, 42, 20, 9);
      for (const r of [17, 10]) {
        ctx.beginPath();
        ctx.ellipse(24, 12, r, r * .48, 0, 0, Math.PI * 2);
        ctx.strokeStyle = r > 10 ? '#d7974c' : '#78ffec';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
    } else if (hasArmor(brick) || type === 'reinforced') {
      const plate = gradient(ctx, 0, 23, '#ffffeb', '#82949e', '#e9eff2', '#455356', '#1d262b', '#b2a895');
      const spacing = type === 'armored' ? 24 : 13;
      for (let i = 0; i < hp; i++) {
        const x = 24 + (i - (hp - 1) / 2) * spacing;
        rect(ctx, '#372520', x - 6.5, 0, 13, 24);
        rect(ctx, plate, x - 5, 0, 10, 23);
        rect(ctx, '#fff8d478', x - 5, 1, 1.5, 21);
        screw(ctx, x, 5, '#fdfaf1');
        screw(ctx, x, 17, '#d0ab69');
      }
    } else if (type === 'armored') {
      ctx.fillStyle = '#572b18';
      ctx.fill(new Path2D('M12 0L28 0L23 6L32 12L26 15L30 24H21L23 18L17 10L20 6Z'));
      ctx.fillStyle = '#e38b54';
      ctx.fill(new Path2D('M15 0L21 1L24 7L20 8L26 13L19 11L20 5ZM29 12L25 16L28 21L23 17L25 13Z'));
      rect(ctx, '#ffcf8b', 20, 5, 2, 2);
      rect(ctx, '#af5a2f', 23, 10, 4, 2);
      const dent = ctx.createRadialGradient(38, 10, 1, 37, 9, 9);
      ['#30271d', '#605c52', '#ffffe0', '#646463'].forEach((color, i) => dent.addColorStop(i / 3, color));
      ctx.fillStyle = dent;
      ctx.fill(new Path2D('M32 0H43V22L34 19L30 11L34 6Z'));
      screw(ctx, 38, 17, '#baa883');
    } else stencil(ctx, brick, '#2a1a15', '#ffeab2');
  },

  pickup(ctx, type) {
    const color = POWER_COLORS[type];
    rect(ctx, gradient(ctx, -12, 24, '#fff5e2', '#656467', '#151616', '#a38462'), -18, -12, 36, 24);
    rounded(ctx, HAZARDS.has(type) ? '#410f15' : color, -16, -10.5, 32, 21, 3);
    rect(ctx, HAZARDS.has(type) ? color : '#fff9da99', -14, -10, 28, 2);
    rect(ctx, '#3d1c1e6e', -14, 8, 28, 2);
    badgeSymbol(ctx, type, '#171717');
  },
  drawFlame(ctx, x, y) {
    symbol(ctx, 'fireball', '#ffaf39', x, y, .85);
    disc(ctx, '#fffeba', x, y + 4, 2.5);
  },

  paddle(ctx, w, timers) {
    rect(ctx, gradient(ctx, 0, 16, '#e0d6c9', '#fff', '#b9cbd1', '#707d84', '#313837', '#b7875d', '#241a19'), 0, 0, w, 16);
    const trim = timers.wide ? '#46ffc6' : timers.shrink ? '#ff6571' : '#f5b654';
    for (let i = 0; i < w; i += 3) {
      const x = (i * 31) % w, y = 2 + (i * 23 % 10);
      rect(ctx, i % 2 ? '#2d1f196e' : '#ffffed75', x, y, 1 + i % 13, .6);
    }
    for (const x of [0, w - 18]) {
      rect(ctx, '#222222', x, 0, 18, 16);
      rect(ctx, gradient(ctx, 0, 15, '#ffe3ac', trim, '#7d4924', '#322423'), x + 1, 0, 15, 15);
      screw(ctx, x + 9, 7, '#efebdf');
      rect(ctx, '#fff6cc', x + 2, 1, 13, 1);
    }
    const gleam = ctx.createLinearGradient(0, 0, w, 0);
    gleam.addColorStop(0, '#ffffe966');
    gleam.addColorStop(.4, '#fffed600');
    gleam.addColorStop(1, '#17111458');
    rect(ctx, gleam, 0, 0, w, 16);
    bevel(ctx, w, 16, '#fffad9cc', '#100e1399');
    for (let x = w / 2 - 10; x <= w / 2 + 10; x += 5) {
      rect(ctx, '#e7edf2', x, 5, 2, 5);
      rect(ctx, '#242a2b', x - 1, 4, 2, 5);
    }
    if (timers.magnet) rect(ctx, '#be89ff', 18, 0, w - 36, 5);
  },

  ghost(ctx, ghost, age) {
    const carrier = ghost.type === 'carrier';
    const tint = carrier ? '#ffb140' : '#cbb4ff';
    const shell = ctx.createRadialGradient(-8, -10, 1, -6, -7, 25);
    ['#fffdec', tint, tint, carrier ? '#a14c19' : '#665799', '#291d2a'].forEach((c, i) => shell.addColorStop(i / 4, c));
    rect(ctx, shell, -16, -16, 32, 32);
    ctx.strokeStyle = '#fff4cd';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, 14.8, 2.9, 4.9);
    ctx.stroke();
    rounded(ctx, '#ffebb088', -13, -8, 26, 13, 6);
    rounded(ctx, '#2d2b30', -13, -10, 26, 13, 6);
    for (const x of [-6, 6]) {
      disc(ctx, '#fff8d9', x, -3, 4);
      disc(ctx, '#0c1819', x + Math.sign(ghost.vx) * 1.6, -3, 2.2);
    }
    for (let i = -2; i <= 2; i++) rect(ctx, '#432f2a', i * 5 - 1, 8 + Math.sin(i + age * 8) * 2, 2, 8);
    if (carrier) {
      disc(ctx, '#392820', 0, 9, 7);
      rect(ctx, '#92ffcb', -5, 7, 10, 3);
      rect(ctx, '#92ffcb', -1.5, 4, 3, 10);
    }
  },

  trail(ctx, { x, y, boost }, trail, glow) {
    if (trail.length > 1) {
      ctx.strokeStyle = glow + '45';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (const p of trail.slice(1, 4)) ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
    if (boost) for (const side of [-1, 1]) rect(ctx, '#ffdf55', x + 13 * side - 2, y - 5, 4, 10);
  },
  ball(ctx, { x, y }) {
    const lamp = -4.5 + (x / SIZE) * 2.8;
    const steel = ctx.createRadialGradient(lamp, -4, .5, -2.2, -3, 11.8);
    for (const [stop, color] of [[0, '#ffffff'], [.23, '#faffff'], [.45, '#c6dce7'], [.58, '#788e9d'],
      [.62, '#334052'], [.72, '#0e1c26'], [.87, '#445660'], [1, '#a29e87']]) {
      steel.addColorStop(stop, color);
    }
    rect(ctx, steel, -8, -8, 16, 16);
    rounded(ctx, '#fff', lamp - 2.4, -5.6 + y / SIZE, 5.6, 2.4, 1);
    ctx.beginPath();
    ctx.arc(0, 0, 7.1, 2.7, 5.5);
    ctx.strokeStyle = '#fffde7';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-.4, -.3, 7, .6, 2.1);
    ctx.strokeStyle = '#ffdd9e';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
});
