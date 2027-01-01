'use strict';

function rect(ctx, color, x, y, w, h) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function rounded(ctx, color, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  ctx.fillStyle = color;
  ctx.fill();
}

function gradient(ctx, y, height, ...colors) {
  const fill = ctx.createLinearGradient(0, y, 0, y + height);
  colors.forEach((color, i) => fill.addColorStop(i / (colors.length - 1), color));
  return fill;
}

function bevel(ctx, w, h, light, shade) {
  ctx.fillStyle = light;
  ctx.fill(new Path2D(`M0 0H${w}l-3 2H2V${h - 3}L0 ${h}Z`));
  ctx.fillStyle = shade;
  ctx.fill(new Path2D(`M${w} 0V${h}H0l2 -3H${w - 3}V2Z`));
  rect(ctx, '#fff9db80', 0, 0, w - 2, 1);
  rect(ctx, '#06091670', w - 1, 1, 1, h - 1);
  rect(ctx, '#0609168c', 1, h - 1, w - 1, 1);
}

const VECTOR_CONTROLS = {
  speaker: 'M2 9h4l5-5v16l-5-5H2z',
  volume: 'M15 8q4 4 0 8m3-11q7 7 0 14',
  mute: 'm16 9 6 6m0-6-6 6',
  pause: 'M5 5q0-1 1-1h3q1 0 1 1v14q0 1-1 1H6q-1 0-1-1zm9 0q0-1 1-1h3q1 0 1 1v14q0 1-1 1h-3q-1 0-1-1z',
  resume: 'M6 4q0-2 2-1l13 8q2 1 0 2L8 21q-2 1-2-1z',
  relaxed: 'M5 0h5l6 7-6 7H5l6-7z',
  arcade: 'M0 0h5l6 7-6 7H0l6-7zm9 0h5l6 7-6 7H9l6-7z',
  action: 'M2 2q0-2 2-1l10 6q2 1 0 2L4 15q-2 1-2-1z',
  mouse: 'M1 8a7 7 0 0 1 14 0v6a7 7 0 0 1-14 0zM8 5v4'
};

const SYMBOLS = {
  wide: new Path2D('M-12 0l6-6v4.5H6V-6l6 6-6 6V1.5H-6V6Z'),
  slow: new Path2D('M-7-8H7v3H6Q6-2 2 0Q6 2 6 5h1v3H-7V5h1Q-6 2-2 0Q-6-2-6-5h-1ZM-3-5Q-3-3 0-1Q3-3 3-5Z'),
  pierce: new Path2D('M0-9L8-2H2V9H-2V-2H-8ZM-10 1H-4V4H-10ZM4 1H10V4H4Z'),
  multiball: new Path2D('M-3.8-4a3.8 3.8 0 1 0 7.6 0a3.8 3.8 0 1 0-7.6 0M-10 4a3.8 3.8 0 1 0 7.6 0a3.8 3.8 0 1 0-7.6 0M2.4 4a3.8 3.8 0 1 0 7.6 0a3.8 3.8 0 1 0-7.6 0'),
  laser: new Path2D('M-9 8V1H-4V5H4V1H9V8ZM-8-9H-5V-1H-8ZM5-9H8V-1H5Z'),
  magnet: new Path2D('M-8-4H-3V1A3 3 0 0 0 3 1V-4H8V1A8 8 0 0 1-8 1ZM-8-9H-3V-6H-8ZM3-9H8V-6H3Z'),
  shield: new Path2D('M0-9L9-6Q9 6 0 10Q-9 6-9-6ZM0-5V6Q5 3 5-3Z'),
  fireball: new Path2D('M-2-10Q4-8 5-2L7-5Q13 6 1 9Q5 5 0 0Q0 4-3 5L-2 9Q-13 5-6-5L-5-1Q0-4-2-10Z'),
  lightning: new Path2D('M1-9H7L2-2H8L-4 10L-1 2H-8Z'),
  life: new Path2D('M0 9C-22-5-5-13 0-5C5-13 22-5 0 9Z'),
  portal: new Path2D('M-2 8H-10V-8H-2V-5H-7V5H-2ZM2-7L11 0L2 7V2H-4V-2H2Z'),
  courier: new Path2D('M-10-7H10V7H-10ZM-7-4V4H7V-4H2V0H-2V-4Z'),
  explosive: new Path2D('M0-10L2-4L9-8L6-2L12 0L6 2L9 8L2 4L0 10L-2 4L-9 8L-6 2L-12 0L-6-2L-9-8L-2-4ZM0-3L-3 0L0 3L3 0Z'),
  shrink: new Path2D('M-7-5L-1 0L-7 5ZM7-5L1 0L7 5Z'),
  accelerate: new Path2D('M-8-5H-4L1 0L-4 5H-8L-3 0ZM-1-5H3L8 0L3 5H-1L4 0Z'),
  discharge: new Path2D('M-6-3L-3-6L0-3L3-6L6-3L3 0L6 3L3 6L0 3L-3 6L-6 3L-3 0Z')
};

function symbol(ctx, type, color, x = 0, y = 0, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = color;
  ctx.fill(SYMBOLS[type], 'evenodd');
  ctx.restore();
}

function screw(ctx, x, y, metal) {
  disc(ctx, '#151315', x, y + .5, 1.7);
  disc(ctx, metal, x, y, 1.35);
  rect(ctx, '#343338', x - 1, y - .4, 2, .8);
}

// Flat enamel markings stay readable on either textured surface.
function stencil(ctx, brick, ink, light) {
  const { type, hp } = brick;
  if (type === 'explosive') {
    disc(ctx, '#421d18', 24, 11, 11);
    symbol(ctx, 'explosive', '#ffdf76', 24, 11);
    disc(ctx, '#ff4d24', 24, 11, 3);
  } else if (type === 'regenerating') {
    rounded(ctx, ink, 14, 2, 20, 18, 4);
    rect(ctx, hp === 2 ? '#8affce' : '#ff875a', 17, 9, 14, 4);
    if (hp === 2) rect(ctx, '#8affce', 22, 4, 4, 14);
  } else if (type === 'mystery') {
    rounded(ctx, ink, 14, 1, 20, 20, 3);
    sign(ctx, '?', 24, 11, '#fff9e7', '900 18px system-ui');
  } else if (type === 'indestructible') {
    rect(ctx, ink, 12, 2, 24, 19);
    symbol(ctx, 'discharge', light, 24, 11.5, 1.36);
  } else if (brick.power) {
    ctx.translate(24, 11);
    ctx.rotate(Math.PI / 4);
    rect(ctx, ink, -6, -6, 12, 12);
    rect(ctx, light, -3, -3, 6, 6);
  }
}

function badgeSymbol(ctx, type, ink) {
  if (!HAZARDS.has(type)) return symbol(ctx, type, ink);
  rect(ctx, '#fff', -12, -7, 4, 9);
  rect(ctx, '#fff', -12, 4, 4, 3);
  symbol(ctx, type, POWER_COLORS[type], 5);
}

function surface(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas.getContext('2d');
}

// Compose before placing: every material has the same coverage even on
// fractional movement. Cache only static faces, never timers or effects.
function courtArt(paint) {
  const tiles = new Map(), badges = new Map(), paddles = new Map();
  const shadows = new Map();
  const ghost = surface(2 * PHYSICS.GHOST_RADIUS, 2 * PHYSICS.GHOST_RADIUS);
  const ball = surface(2 * RADIUS, 2 * RADIUS);
  const { box, ink } = paint.feature;

  // Blur once per footprint. Leave the antialiased circular contact rim
  // clear; adding alpha there would enlarge the apparent solid.
  function cast(ctx, x, y, w, h, round = false) {
    if (!paint.shadow) return;
    const key = `${w}:${h}:${round}`, pad = 10;
    if (!shadows.has(key)) {
      const stamp = surface(w + 2 * pad, h + 2 * pad);
      stamp.filter = 'blur(2px)';
      if (round) {
        const r = w / 2, center = pad + r;
        disc(stamp, paint.shadow, center + 3, center + 4, r);
        stamp.filter = 'none';
        stamp.globalCompositeOperation = 'destination-out';
        disc(stamp, '#000', center, center, r + .6);
      } else {
        rect(stamp, paint.shadow, pad + 3, pad + 4, w, h);
      }
      shadows.set(key, stamp.canvas);
    }
    // Snap only the shadow, not the moving face or its collision edge.
    ctx.drawImage(shadows.get(key), Math.round(x) - pad, Math.round(y) - pad);
  }

  function roundSprite(ctx, sprite, { x, y }, draw) {
    const r = sprite.canvas.width / 2;
    sprite.save();
    sprite.translate(r, r);
    rect(sprite, ink, -r, -r, 2 * r, 2 * r);
    draw(sprite);
    sprite.globalCompositeOperation = 'destination-in';
    disc(sprite, '#fff', 0, 0, r);
    sprite.restore();
    ctx.drawImage(sprite.canvas, x - r, y - r);
  }

  return {
    ...paint,
    drawBrickShadow(ctx, { x, y }) {
      cast(ctx, x, y, BRICK_W, BRICK_H);
    },
    drawBrick(ctx, b, level) {
      const row = (b.row + level * 2) % paint.colors.length;
      const variant = (b.col ?? 0) % 3;
      const key = [row, variant, b.type, b.hp, b.power, b.pair].join(':');
      if (!tiles.has(key)) {
        const tile = surface(BRICK_W, BRICK_H);
        rect(tile, ink, 0, 0, BRICK_W, BRICK_H);
        paint.brick(tile, b, row, variant);
        tiles.set(key, tile.canvas);
      }
      ctx.drawImage(tiles.get(key), b.x, b.y);
      if (b.repair) box(ctx, '#9fffd8', b.x + 2, b.y + 20, 44 * b.repair / REPAIR_TIME, 3, 1);
    },
    drawPickup(ctx, type, x, y) {
      if (!badges.has(type)) {
        const badge = surface(DROP_W, DROP_H);
        rect(badge, ink, 0, 0, DROP_W, DROP_H);
        badge.translate(DROP_W / 2, DROP_H / 2);
        paint.pickup(badge, type);
        badges.set(type, badge.canvas);
      }
      ctx.drawImage(badges.get(type), x - DROP_W / 2, y - DROP_H / 2);
    },
    drawPaddle(ctx, { x, width, timers }) {
      const left = x - width / 2;
      const key = [width, !!timers.wide, !!timers.shrink, !!timers.magnet].join(':');
      if (!paddles.has(key)) {
        const paddle = surface(width, PADDLE_H);
        rect(paddle, ink, 0, 0, width, PADDLE_H);
        paint.paddle(paddle, width, timers);
        paddles.set(key, paddle.canvas);
      }
      cast(ctx, left, PADDLE_Y, width, PADDLE_H);
      ctx.drawImage(paddles.get(key), left, PADDLE_Y);
      if (timers.laser) for (const edge of [left + 10, left + width - 10]) {
        box(ctx, '#ff565f', edge - 3, PADDLE_Y - 10, 6, 16, 2);
        box(ctx, '#fffbc9', edge - 2, PADDLE_Y - 10, 4, 5, 2);
      }
    },
    drawGhost(ctx, item, age) {
      const r = PHYSICS.GHOST_RADIUS;
      cast(ctx, item.x - r, item.y - r, r * 2, r * 2, true);
      roundSprite(ctx, ghost, item, face => paint.ghost(face, item, age));
    },
    drawBall(ctx, item, trail, glow) {
      ctx.save();
      paint.trail(ctx, item, trail, glow);
      ctx.restore();
      const { x, y } = item;
      cast(ctx, x - RADIUS, y - RADIUS, RADIUS * 2, RADIUS * 2, true);
      const reach = paint.shadow ? RADIUS + 1.5 : 21;
      const halo = ctx.createRadialGradient(x, y, RADIUS, x, y, reach);
      halo.addColorStop(0, (paint.aura ?? glow) + '50');
      halo.addColorStop(1, (paint.aura ?? glow) + '00');
      disc(ctx, halo, x, y, reach);
      roundSprite(ctx, ball, item, face => {
        paint.ball(face, item, glow);
        const mark = glow === POWER_COLORS.pierce ? 'pierce' : glow === POWER_COLORS.fireball ? 'fireball' :
          glow === POWER_COLORS.explosive ? 'explosive' : null;
        if (mark) {
          disc(face, glow, 0, 0, RADIUS - 1);
          symbol(face, mark, '#160e20', 0, 0, .57);
        }
      });
    },
    drawDoor(ctx, { side, warning }, time) {
      const color = warning ? '#ff806b' : POWER_COLORS.portal;
      const edge = side < 0 ? 0 : SIZE - 14;
      box(ctx, ink, edge, 550, 14, 76, 4);
      for (let i = 0; i < 9; i++) box(ctx, color, edge + 2, 552 + i * 8, 10, 5, 2);
      for (const y of [550, 620]) box(ctx, color, side < 0 ? 0 : SIZE - 28, y, 28, 6, 3);
      if (time === undefined) return;
      const label = side < 0 ? 66 : SIZE - 66;
      box(ctx, ink, label - 64, 509, 128, 32, 12);
      box(ctx, color, label - 64, 539, 128, 3, 1);
      const caption = text(warning ? 'hurry' : 'exit', { seconds: number(Math.ceil(time)) });
      sign(ctx, side < 0 ? `<<${caption}` : `${caption}>>`, label, 526, color, paint.feature.font, 120);
    },
    drawWeapons(ctx, game) {
      if (game.timers.shield) {
        rect(ctx, '#347bff', 0, SHIELD_Y, SIZE, 6);
        for (let x = 0; x < SIZE; x += 20) box(ctx, '#9dfaff', x, SHIELD_Y, 17, 3, 1);
      }
      for (const shot of game.shots) {
        rect(ctx, '#ff6861', shot.x - 3, shot.y, 6, 18);
        box(ctx, '#fffbd8', shot.x - 1, shot.y, 2, 15, 1);
      }
    }
  };
}
