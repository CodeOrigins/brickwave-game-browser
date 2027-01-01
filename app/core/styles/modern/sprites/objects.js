'use strict';

function glass(ctx, x, width, height, radius, [face, highlight, base]) {
  rounded(ctx, base, x, 0, width, height, radius);
  rounded(ctx, face, x, 0, width, height - 3, radius);
  rounded(ctx, highlight, x + radius, 1, width - 2 * radius, 2, 1);
}

const MODERN = courtArt({
  feature: { box: rounded, gold: '#ffdf9a', ink: '#081c39', cap: 'round',
    font: 'bold 18px system-ui', statusFont: 'bold 25px system-ui' },
  controls: VECTOR_CONTROLS,
  colors: [
    ['#ff5b82', '#ffb6ad', '#d32d69'],
    ['#ff9452', '#ffda8e', '#f2593b'],
    ['#ffdc58', '#fff7ac', '#f8a42e'],
    ['#41eaba', '#b6ffdf', '#0ab5a1'],
    ['#40c7ff', '#aeedff', '#2479ed'],
    ['#a48aff', '#e4c8ff', '#704bdd'],
    ['#fa83d2', '#ffd1f2', '#c444a4']
  ],
  hazard: new Path2D('M-18 0L-15-5L-15-12L-8-8L0-12L8-8L15-12L15-5L18 0L15 5L15 12L8 8L0 12L-8 8L-15 12L-15 5Z'),
  blast: new Path2D('M24 0L27 6L34 3L31 9L37 12L31 15L34 21L27 17L24 23L21 17L14 21L17 15L11 12L17 9L14 3L21 6Z'),
  crossed: new Path2D('M13 4H20L24 8L28 4H35L27 12L35 20H28L24 16L20 20H13L21 12Z'),
  facet: new Path2D('M1 14V6Q1 1 6 1H37L28 9Z'),
  diamond: new Path2D('M24 4L32 12L24 20L16 12Z'),
  crack: new Path2D('M19 0H24L27 8L23 12L33 14L37 20L31 16L24 15L27 20L25 24H20L23 19L19 13L11 8L20 10L23 7Z'),

  brick(ctx, brick, row) {
    const { hp, type } = brick;
    const colors = hp ? this.colors[row] : ['#687890', '#b5c9df', '#364c69'];
    rect(ctx, colors[2], 0, 0, BRICK_W, BRICK_H);
    glass(ctx, 0, BRICK_W, BRICK_H, 5, colors);
    ctx.fillStyle = '#ffffff38';
    ctx.fill(this.facet);
    if (type === 'indestructible') {
      ctx.fillStyle = '#162842';
      ctx.fill(this.crossed);
      for (const x of [5, 43]) disc(ctx, '#b2cadf', x, 11, 1.8);
    } else if (type === 'teleporter') {
      rounded(ctx, '#103155', 2, 1, 44, 21, 9);
      ctx.lineWidth = 2.4;
      for (let i = 0; i < 2; i++) {
        ctx.strokeStyle = i ? '#89ffda' : '#68ceff';
        ctx.beginPath();
        ctx.ellipse(24, 11.5, 17 - i * 8, 8 - i * 4, -.17, 0, 2 * Math.PI);
        ctx.stroke();
      }
    } else if (type === 'reinforced') {
      rounded(ctx, '#363253', 3, 2, 42, 18, 4);
      for (let i = 0; i < hp; i++) {
        const x = 25 + i * 12 - hp * 6;
        glass(ctx, x, 10, 23, 3, ['#ffbe40', '#fffdb8', '#b07141']);
        disc(ctx, '#764526', x + 5, 15, 2);
      }
    } else if (type === 'explosive') {
      ctx.fillStyle = '#622141';
      ctx.fill(this.blast);
      disc(ctx, '#ff7147', 24, 11, 6);
      disc(ctx, '#fff9ae', 24, 11, 3.5);
    } else if (type === 'regenerating') {
      disc(ctx, '#0f3147', 24, 11, 10);
      rounded(ctx, hp === 2 ? '#63ffd3' : '#ff875a', 17, 9, 14, 4, 2);
      if (hp === 2) rounded(ctx, '#63ffd3', 22, 4, 4, 14, 2);
    } else if (type === 'mystery') {
      disc(ctx, '#202c52', 24, 11, 11);
      sign(ctx, '?', 24, 12, '#fdfaff', '900 19px system-ui');
    } else if (hasArmor(brick)) {
      for (const x of [7, BRICK_W - 16]) {
        rounded(ctx, '#142747', x, 0, 9, BRICK_H, 2);
        glass(ctx, x + 1.5, 6, BRICK_H - 2, 1, ['#cbe2fd', '#ffffff', '#6782aa']);
        disc(ctx, '#385073', x + 4.5, 16, 1.6);
      }
    } else if (type === 'armored') {
      ctx.fillStyle = '#19233c';
      ctx.fill(this.crack);
    } else if (brick.power) {
      ctx.fillStyle = '#092847bd';
      ctx.fill(this.diamond);
      disc(ctx, '#ecffff', BRICK_W / 2, BRICK_H / 2, 2.6);
    }
  },

  drawFlame(ctx, x, y) {
    symbol(ctx, 'fireball', '#ffbf42', x, y, .8);
  },

  pickup(ctx, type) {
    const color = POWER_COLORS[type];
    if (HAZARDS.has(type)) {
      ctx.lineJoin = 'round';
      ctx.lineWidth = 2;
      ctx.strokeStyle = color;
      ctx.fillStyle = '#3b102c';
      ctx.fill(this.hazard);
      ctx.stroke(this.hazard);
      rounded(ctx, '#fff', -11, -7, 4, 9, 2);
      disc(ctx, '#fff', -9, 5.5, 2);
      symbol(ctx, type, color, 5);
    } else {
      rounded(ctx, color, -DROP_W / 2, -DROP_H / 2, DROP_W, DROP_H, 11);
      rounded(ctx, '#ffffff75', -10, -DROP_H / 2 + 1, 20, 1.5, 1);
      symbol(ctx, type, '#071935');
    }
  },

  paddle(ctx, w, timers) {
    const edge = timers.shrink ? ['#ff6278', '#ffe3ed', '#ac4268'] :
      timers.wide ? ['#1affaa', '#cffffd', '#08a085'] : ['#44ecff', '#cffffd', '#167af7'];
    rect(ctx, edge[2], 0, 0, w, PADDLE_H);
    glass(ctx, 0, w, PADDLE_H, 6, edge);
    ctx.transform(1, 0, -.32, 1, 2.56, 0);
    rounded(ctx, '#0c3157', 16, 0, w - 32, PADDLE_H, 2);
    glass(ctx, 19, w - 38, PADDLE_H, 2, timers.wide ? ['#89ffdf', '#ffffff', '#31d3ae'] : ['#f0ffff', '#ffffff', '#92c7ed']);
    for (const d of [-5, 0, 5]) rounded(ctx, '#16688e', w / 2 + d - 1, 5, 2, 6, 1);
    if (timers.magnet) rounded(ctx, '#b280ff', 18, 0, w - 36, 5, 2.5);
  },

  ghost(ctx, ghost, age) {
    const carrier = ghost.type === 'carrier';
    const wave = Math.sin(age * 8) * 4;
    const fill = ctx.createLinearGradient(0, -16, 0, 16);
    fill.addColorStop(0, carrier ? '#fff4a9' : '#f1ccff');
    fill.addColorStop(1, carrier ? '#ff952f' : '#9360fb');
    ctx.beginPath();
    ctx.moveTo(-17, 13);
    ctx.lineTo(-17, 0);
    ctx.bezierCurveTo(-17, -23, 17, -23, 17, 0);
    ctx.lineTo(17, 13);
    ctx.quadraticCurveTo(11, 7 + wave, 6, 14);
    ctx.quadraticCurveTo(0, 19 - wave, -6, 14);
    ctx.quadraticCurveTo(-12, 7 + wave, -17, 13);
    ctx.fillStyle = fill;
    ctx.fill();
    for (const x of [-6, 6]) {
      rounded(ctx, '#211b4a', x - 3, -8, 6, 10, 3);
      disc(ctx, '#fff', x + Math.sign(ghost.vx), -5, 1.5);
    }
    if (carrier) {
      rounded(ctx, '#242452', -8, 3, 16, 15, 5);
      rounded(ctx, '#78ffdc', -5, 9, 10, 3, 1.5);
      rounded(ctx, '#78ffdc', -1.5, 5.5, 3, 10, 1.5);
    }
  },

  trail(ctx, { x, y, boost }, trail, glow) {
    ctx.lineCap = 'round';
    ctx.strokeStyle = glow;
    for (let i = trail.length - 1; i > 0; i--) {
      ctx.globalAlpha = (6 - i) * .12;
      ctx.lineWidth = (6 - i) * 2;
      ctx.beginPath();
      ctx.moveTo(trail[i].x, trail[i].y);
      ctx.lineTo(trail[i - 1].x, trail[i - 1].y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (boost) {
      ctx.strokeStyle = '#ffe376';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y, 15, 0, 2 * Math.PI);
      ctx.stroke();
    }
  },

  ball(ctx, item, glow) {
    rect(ctx, glow, -RADIUS, -RADIUS, RADIUS * 2, RADIUS * 2);
    disc(ctx, '#fff', 0, 0, RADIUS - 1);
  }
});
