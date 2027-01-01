'use strict';

const COLORS = [
  ['#ff4e78', '#ffb1b0', '#d1265f', '#801c53'],
  ['#ff8849', '#ffda94', '#ee5740', '#992843'],
  ['#ffda50', '#fff9b3', '#f5a834', '#ae4d2c'],
  ['#44edb8', '#bdffe3', '#15c8a4', '#126079'],
  ['#42ccff', '#c0faff', '#268cef', '#204baf'],
  ['#ab83ff', '#efc5ff', '#8954f3', '#582799'],
  ['#f173dc', '#ffd1f5', '#d441c5', '#732583']
];
const PIXEL_ICONS = {
  wide: ['..#.....#..', '.##.....##.', '###########', '.##.....##.', '..#.....#..'],
  slow: ['#######', '.#...#.', '..###..', '...#...', '..###..', '.#####.', '#######'],
  pierce: ['....#....', '...###...', '..#####..', '....#....', '###.#.###', '....#....', '....#....'],
  multiball: ['....##....', '...####...', '...####...', '....##....', '.##....##.', '####..####', '####..####', '.##....##.'],
  laser: ['.#.....#.', '.#.....#.', '.#.....#.', '.........', '###...###', '###...###', '#########'],
  magnet: ['##...##', '##...##', '.......', '##...##', '##...##', '###.###', '.#####.'],
  shield: ['...###...', '.#######.', '.##...##.', '.##...##.', '..##.##..', '..#####..', '...###...', '....#....'],
  fireball: ['..#....', '..##...', '..###.#', '#.#####', '#######', '###.###', '.#...#.', '..###..'],
  lightning: ['...###.', '..###..', '.###...', '#######', '...###.', '..###..', '..##...', '.#.....'],
  life: ['.###.###.', '#########', '#########', '.#######.', '..#####..', '...###...', '....#....'],
  portal: ['#####....', '##..#.#..', '##....##.', '##.######', '##....##.', '##..#.#..', '#####....'],
  courier: ['#########', '#..###..#', '#..###..#', '#.......#', '#.#.....#', '#.#.....#', '#########'],
  explosive: ['#...#...#', '.#..#..#.', '..#####..', '###...###', '..#####..', '.#..#..#.', '#...#...#'],
  shrink: ['#.....#', '##...##', '###.###', '##...##', '#.....#'],
  accelerate: ['##.##..', '.##.##.', '..##.##', '.##.##.', '##.##..'],
  discharge: ['##...##', '.##.##.', '..###..', '.##.##.', '##...##']
};

function drawIcon(ctx, icon, color, x, y) {
  icon.forEach((row, i) => {
    for (let j = 0; j < row.length; j++) {
      if (row[j] === '#') rect(ctx, color, x - row.length + 2 * j, y - icon.length + 2 * i, 2, 2);
    }
  });
}

function drawPickup(ctx, type) {
  const danger = HAZARDS.has(type);
  const color = POWER_COLORS[type];
  const icon = PIXEL_ICONS[type];
  const left = -DROP_W / 2;
  const top = -DROP_H / 2;
  if (danger) {
    rect(ctx, color, left, top + 3, DROP_W, 18);
    for (let i = 0; i <= 30; i += 10) rect(ctx, color, left + i, top, 6, DROP_H);
    rect(ctx, '#270d28', left + 2, top + 5, 32, 14);
    rect(ctx, '#fff', left + 7, top + 6, 4, 7);
    rect(ctx, '#fff', left + 7, top + 15, 4, 3);
  } else {
    rect(ctx, '#090720', left, top, DROP_W, DROP_H);
    rect(ctx, color, left + 2, top + 4, DROP_W - 4, DROP_H - 8);
    rect(ctx, color, left + 4, top + 2, DROP_W - 8, DROP_H - 4);
    rect(ctx, '#ffffff99', left + 4, top + 2, DROP_W - 8, 2);
    rect(ctx, '#36114866', left + 4, top + DROP_H - 4, DROP_W - 8, 2);
  }
  drawIcon(ctx, icon, danger ? color : '#14122f', left + (danger ? 23 : 18), top + DROP_H / 2);
}

function drawBrick(ctx, brick, row) {
  const { power, hp, type } = brick;
  const x = 0, y = 0;
  const [face, shine, shade, base] = hp ? COLORS[row]
    : ['#63658a', '#bcc2dc', '#404469', '#26243f'];
  rect(ctx, base, x, y, BRICK_W, BRICK_H);
  rect(ctx, shade, x, y + 2, BRICK_W, BRICK_H - 7);
  rect(ctx, face, x + 2, y, BRICK_W - 4, BRICK_H - 8);
  rect(ctx, shine, x + 2, y, BRICK_W - 4, 3);
  rect(ctx, shine, x, y + 2, 2, BRICK_H - 9);
  rect(ctx, '#ffffff9e', x + 4, y + 3, 7, 2);
  if (type === 'indestructible') {
    for (let i = -3; i <= 3; i++) {
      for (const dir of [-1, 1]) rect(ctx, '#161834', x + 21 + dir * i * 3, y + 10 + i * 2, 6, 3);
    }
  } else if (type === 'teleporter') {
    rect(ctx, '#130b36', x + 2, y + 2, 44, 20);
    for (let i = 0; i < 3; i++) {
      const w = 34 - 10 * i;
      rect(ctx, '#77efff', x + 24 - w / 2, y + 4 + i * 3, w, 16 - i * 6);
      rect(ctx, '#1a2162', x + 26 - w / 2, y + 6 + i * 3, w - 4, 12 - i * 6);
    }
  } else if (type === 'reinforced') {
    rect(ctx, '#392345', x + 3, y + 3, 42, 17);
    for (let i = 0; i < hp; i++) {
      const l = x + 24 + 12 * i - 6 * hp;
      rect(ctx, '#ffad39', l + 1, y + 1, 10, 21);
      rect(ctx, '#fff8ba', l + 1, y + 3, 10, 5);
      rect(ctx, '#9b5237', l + 3, y + 15, 6, 4);
    }
  } else if (type === 'explosive') {
    rect(ctx, '#411638', x + 13, y + 7, 22, 8);
    rect(ctx, '#411638', x + 20, y + 1, 8, 20);
    for (const dx of [-7, 3]) for (const dy of [4, 14]) rect(ctx, '#411638', x + 24 + dx, y + dy, 5, 5);
    rect(ctx, '#ff623b', x + 19, y + 6, 10, 10);
    rect(ctx, '#fffabc', x + 21, y + 8, 6, 6);
  } else if (type === 'regenerating') {
    rect(ctx, '#102641', x + 14, y + 1, 20, 18);
    const ink = hp === 2 ? '#76ffb0' : '#ff9877';
    rect(ctx, ink, x + 18, y + 8, 12, 4);
    if (hp === 2) rect(ctx, ink, x + 22, y + 4, 4, 12);
  } else if (type === 'mystery') {
    rect(ctx, '#261540', x + 13, y + 1, 22, 20);
    sign(ctx, '?', x + 24, y + 12, '#fff', 'bold 21px monospace');
  } else if (hasArmor(brick)) {
    for (const left of [x + 7, x + BRICK_W - 15]) {
      rect(ctx, '#28234a', left, y, 8, BRICK_H);
      rect(ctx, '#a8a9d6', left + 1, y, 6, BRICK_H - 4);
      rect(ctx, '#ffffff', left + 1, y + 2, 6, 5);
      rect(ctx, '#666591', left + 1, y + 14, 6, 6);
    }
  } else if (power) {
    rect(ctx, base, x + 20, y + 8, 8, 5);
    rect(ctx, base, x + 22, y + 6, 4, 9);
    rect(ctx, shine, x + 22, y + 8, 4, 4);
  }
}

function drawPaddle(ctx, w, timers) {
  const accent = timers.wide ? POWER_COLORS.wide : timers.shrink ? POWER_COLORS.shrink : '#53e6ff';
  rect(ctx, '#315ad7', 0, 0, w, PADDLE_H);
  rect(ctx, accent, 2, 1, w - 4, PADDLE_H - 6);
  rect(ctx, '#f4ffff', 4, 0, w - 8, 4);
  for (const side of [4, w - 16]) {
    rect(ctx, '#261d62', side, 0, 12, PADDLE_H);
    rect(ctx, '#f65298', side + 2, 0, 8, PADDLE_H - 4);
    rect(ctx, '#ffd1e8', side + 2, 0, 8, 4);
  }
  for (const offset of [-6, 0, 6]) rect(ctx, '#1e74a4', w / 2 + offset - 1, 6, 3, 4);
  if (timers.magnet) rect(ctx, '#b08aff', 17, 0, w - 34, 5);
}

const RETRO = courtArt({
  drawFlame(ctx, x, y) {
    drawIcon(ctx, PIXEL_ICONS.fireball, '#ffbf42', Math.round(x), Math.round(y));
  },
  feature: { box: rect, gold: '#ffdb66', ink: '#17102c', cap: 'square',
    font: 'bold 19px monospace', statusFont: 'bold 25px monospace' },
  controls: {
    speaker: 'M1 9h4V7h2V5h2V3h3v18H9v-2H7v-2H5v-2H1z',
    volume: 'M14 8h2v2h2v4h-2v2h-2v-2h1v-4h-1zm4-4h2v2h2v3h1v6h-1v3h-2v2h-2v-3h2V7h-2z',
    mute: 'M14 8h3v2h3V8h3v3h-2v2h2v3h-3v-2h-3v2h-3v-3h2v-2h-2z',
    pause: 'M5 4h5v16H5zm9 0h5v16h-5z',
    resume: 'M6 3v18h3v-2h3v-2h3v-2h3v-2h3v-2h-3V9h-3V7h-3V5H9V3z',
    relaxed: 'M5 0h5v2h2v2h2v2h2v2h-2v2h-2v2h-2v2H5v-2h2v-2h2V8h2V6H9V4H7V2H5z',
    arcade: 'M0 0h4v2h2v2h2v2h2v2H8v2H6v2H4v2H0v-2h2v-2h2V8h2V6H4V4H2V2H0zm10 0h4v2h2v2h2v2h2v2h-2v2h-2v2h-2v2h-4v-2h2v-2h2V8h2V6h-2V4h-2V2h-2z',
    action: 'M2 0h3v2h3v2h3v2h3v4h-3v2h-3v2H5v2H2z',
    mouse: 'M4 0h8v2h2v2h2v14h-2v2h-2v2H4v-2H2v-2H0V4h2V2h2zm0 4H2v14h2v2h8v-2h2V4h-2V2H4zM7 4h2v6H7z'
  },
  colors: COLORS,
  brick: drawBrick,
  paddle: drawPaddle,
  pickup: drawPickup,
  ghost(ctx, ghost, age) {
    const carrier = ghost.type === 'carrier';
    const color = carrier ? '#ffbd42' : '#ad89ff';
    const feet = Math.floor(age * 6) % 2;
    rect(ctx, color, -16, -16, 32, 26);
    for (let i = 0; i < 4; i++) rect(ctx, color, -14 + i * 8, 9, 5, (i + feet) % 2 ? 4 : 7);
    for (const dx of [-10, 3]) {
      rect(ctx, '#fff', dx, -8, 7, 9);
      rect(ctx, '#201435', dx + (ghost.vx > 0 ? 4 : 0), -5, 3, 5);
    }
    if (carrier) {
      rect(ctx, '#331839', -8, 2, 16, 15);
      rect(ctx, '#9affcf', -5, 8, 10, 3);
      rect(ctx, '#9affcf', -2, 4, 4, 11);
    }
  },
  trail(ctx, { x, y, boost }, trail, glow) {
    trail.forEach((point, i) => {
      ctx.globalAlpha = (6 - i) * .095;
      disc(ctx, glow, point.x, point.y, RADIUS - i);
    });
    ctx.globalAlpha = 1;
    if (boost) for (const d of [-1, 1]) rect(ctx, '#ffdf55', x + 13 * d - 2, y - 5, 4, 10);
  },
  ball(ctx, item, glow) {
    rect(ctx, glow, -RADIUS, -RADIUS, RADIUS * 2, RADIUS * 2);
    disc(ctx, '#ffffff', 0, -1, RADIUS - 1);
  }
});
