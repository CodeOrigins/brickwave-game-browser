'use strict';

const REALISTIC_MOTION = mechanicalMotion({
  chip: new Path2D('M-4 0L1 -4L4 -1L2 4L-3 3Z'),
  facet: new Path2D('M-4 0L1 -4L4 -1L1 2L-3 1Z'),
  drawBurn(ctx, { x, y, burn }, time) {
    ctx.save();
    ctx.translate(x, y);
    const char = burn.final ? 19 : 12;
    rect(ctx, gradient(ctx, 0, char, '#180e0b', '#361f17be', '#39170900'), 0, 0, BRICK_W, char);
    for (let i = 0; i < 5; i++) {
      const left = 17 + i * 6;
      const wind = Math.sin(time * (11 + i) + i * 2);
      const foot = 10 + (i * 5 % 4);
      const h = 6 + wind * 4 + (burn.final ? 4 : 1);
      const tip = Math.max(.5, foot - h);
      const flame = gradient(ctx, tip, foot - tip, '#ff3719a0', '#ff7311', '#ffd544', '#fff6c2');
      rect(ctx, '#411909ac', left - 3, foot, 3, burn.final ? 6 : 2);
      disc(ctx, '#ff521439', left, foot - 3, 6);
      ctx.fillStyle = flame;
      ctx.beginPath();
      ctx.moveTo(left - 3, foot);
      ctx.bezierCurveTo(left - 6, foot - 4, left + 1, tip + 4, left + wind * 4, tip);
      ctx.bezierCurveTo(left + 1, tip + 3, left + 5, foot - 5, left + 3, foot);
      ctx.quadraticCurveTo(left, foot + 3, left - 3, foot);
      ctx.fill();
      rect(ctx, '#fff5ae', left, foot - 1, 1.5, 2.5);
    }
    ctx.restore();
  },
  drawSpark(ctx, { name, x, y, color, size, origin, life, vx }) {
    const clay = name === 'brick' || name === 'blast' || name === 'fuse';
    if (origin && clay) {
      const t = 1 - life / origin.life;
      for (let i = -2; i <= 2; i++) {
        const u = origin.x + i * (6 + t * 7), v = origin.y - t * (13 + 7 * Math.cos(i * 2));
        const r = 6 + t * 15 - Math.abs(i);
        const dust = ctx.createRadialGradient(u, v, 0, u, v, r);
        dust.addColorStop(0, '#fff4d887');
        dust.addColorStop(.5, '#ecc5a14a');
        dust.addColorStop(1, '#cf997200');
        disc(ctx, dust, u, v, r);
      }
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(vx * life * .23);
    if (clay) {
      ctx.scale(size / 6, size / 6);
      ctx.fillStyle = '#592a1d';
      ctx.fill(this.chip);
      ctx.fillStyle = color;
      ctx.fill(this.facet);
      rect(ctx, '#ffe2ab', -2, -2, 4, 1);
    } else {
      rect(ctx, name === 'armor' ? '#d7efff' : '#ffcd63', -1, -size, 2, size * 1.4);
      rect(ctx, '#fffce7', -1, -2, 2, 3);
    }
    ctx.restore();
  },
  breaker(ctx, x, y, t) {
    ctx.save();
    ctx.globalAlpha = 1 - t;
    const r = 12 + 50 * Math.sqrt(t);
    const heat = ctx.createRadialGradient(x, y, 1, x, y, r);
    heat.addColorStop(0, '#fffbcc');
    heat.addColorStop(.28, '#ffce4fee');
    heat.addColorStop(.6, '#ef4e14aa');
    heat.addColorStop(1, '#9b381600');
    disc(ctx, heat, x, y, r);
    for (let i = 0; i < 21; i++) {
      const a = i * 2.4;
      const d = r * (.4 + (i % 7) * .16);
      const u = x + Math.cos(a) * d, v = y + Math.sin(a) * d + 14 * t * t;
      rect(ctx, i % 2 ? '#f7913c' : '#ffe6a2', u, v, 2 + i % 4, 3);
      rect(ctx, '#6a2a1e', u, v + 3, 3, 1);
    }
    ctx.restore();
  },
  drawImpact(ctx, { name, hits, life }) {
    const t = 1 - life / .22;
    if (name === 'impact-blast') this.breaker(ctx, hits[0].x + 24, hits[0].y + 12, t);
    ctx.globalAlpha = 1 - t;
    for (const { x, y } of hits) {
      rect(ctx, '#ff862878', x, y, BRICK_W, BRICK_H);
      rect(ctx, '#fff4b5', x + 1, y, BRICK_W - 2, 2);
    }
  },
  drawFlash(ctx, flash) {
    const { name, x, y, life, hits, label } = flash;
    if (name === 'blast') return this.breaker(ctx, x, y, 1 - life / .23);
    ctx.save();
    ctx.globalAlpha = Math.min(1, life * 6);
    ctx.strokeStyle = hits ? '#fff2aa' : '#8affda';
    ctx.lineWidth = 3;
    if (hits) arcs(ctx, hits);
    else if (name === 'warp') {
      ctx.beginPath();
      ctx.ellipse(x, y, 18 + (.2 - life) * 44, 9 + (.2 - life) * 30, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else sign(ctx, label, clamp(x, 34, 606), y - 40 + life * 24, '#ffe7a5', '900 21px system-ui');
    ctx.restore();
  },
  split(ctx, still, { x, width }, t) {
    for (let i = 0; i < 8; i++) {
      const w = width / 8, left = x - width / 2 + w * i;
      const rise = 155 * t * t - (90 + i * 37 % 99) * t;
      ctx.save();
      ctx.translate(left + (i - 3.5) * (w + 4) * t, PADDLE_Y + rise);
      ctx.rotate((i % 2 ? -1 : 1) * t * 2);
      ctx.drawImage(still, left, PADDLE_Y, w, PADDLE_H, 0, 0, w, PADDLE_H);
      rect(ctx, '#fdd793', 0, 0, 2, PADDLE_H);
      ctx.restore();
    }
  },
  reveal(ctx, t) {
    ctx.beginPath();
    ctx.rect(0, 0, SIZE, SIZE * (1 - (1 - t) ** 2));
    ctx.clip();
  },
  finish(ctx, won, t) {
    if (!t) return;
    ctx.save();
    ctx.globalAlpha = t;
    rect(ctx, '#071415bf', 0, 0, SIZE, SIZE);
    ctx.translate(SIZE / 2, 148);
    const rim = gradient(ctx, -65, 130, '#fff7cf', '#edb24e', '#513024', '#ffdf85');
    disc(ctx, '#090806', 0, 5, 65);
    disc(ctx, rim, 0, 0, 65);
    disc(ctx, '#183334', 0, 0, 58);
    for (let i = 0; i < 24 * t; i++) {
      const a = i * Math.PI / 12;
      disc(ctx, '#ffda7c', Math.cos(a) * 51, Math.sin(a) * 51, 2);
    }
    ctx.fillStyle = won ? rim : '#eb6742';
    ctx.fill(new Path2D(won ? 'M0 -42L11 -13L41 -12L17 8L25 39L0 21L-25 39L-17 8L-41 -12L-11 -13Z' :
      'M-32 -18L-18 -32L0 -14L18 -32L32 -18L14 0L32 18L18 32L0 14L-18 32L-32 18L-14 0Z'));
    ctx.restore();
  }
});
