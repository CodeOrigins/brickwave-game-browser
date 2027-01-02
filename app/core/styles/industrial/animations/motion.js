'use strict';

const INDUSTRIAL_MOTION = mechanicalMotion({
  drawBurn(ctx, { x, y, burn }, time) {
    ctx.save();
    ctx.translate(x, y);
    rect(ctx, '#ff4c112d', 0, 1, BRICK_W, 18);
    rect(ctx, '#190d0c', 15, 3, 19, 15);
    for (let i = 0; i < 4; i++) {
      const pulse = .68 + .32 * Math.sin(time * 13 + i);
      rect(ctx, '#d44413', 16 + i * 4.5, 4, 3, 13);
      ctx.globalAlpha = pulse;
      rect(ctx, burn.final ? '#fff2bb' : '#ffb341', 16 + i * 4.5, 5, 2, 11);
      ctx.globalAlpha = 1;
      rect(ctx, '#4f2415', 16 + i * 4.5, 8, 3, 2);
    }
    rect(ctx, '#ff8943', 0, 0, BRICK_W, 1);
    ctx.restore();
  },
  drawSpark(ctx, { name, x, y, vx, vy, size, origin, life }) {
    if (origin && (name === 'brick' || name === 'armor' || name === 'paddle')) {
      const age = 1 - life / origin.life;
      if (name === 'brick') {
        rect(ctx, '#090e11', origin.x - 22, origin.y - 10, 44, 20);
        rect(ctx, '#ffac45', origin.x - 22, origin.y + 9, 44, 2);
        for (let i = -2; i <= 2; i++) rect(ctx, '#d18b41', origin.x + i * 6, origin.y - 6, 2, 12);
      }
      if (name === 'paddle') {
        rect(ctx, '#9cffff', origin.x - 13, PADDLE_Y, 26, 2);
      } else this.breaker(ctx, origin.x, origin.y, age);
    }
    ctx.lineWidth = 1.7;
    ctx.strokeStyle = name === 'armor' || size === 4 ? '#abf9ff' : '#ffbc51';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - vx * .044, y - vy * .044);
    ctx.stroke();
  },
  breaker(ctx, x, y, t) {
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha *= 1 - t;
    const h = 6 + Math.sin(t * 32) * 5;
    ctx.beginPath();
    ctx.moveTo(-24, 2);
    ctx.lineTo(-12, -h);
    ctx.lineTo(-4, h / 2);
    ctx.lineTo(4, -h * 1.2);
    ctx.lineTo(8, h);
    ctx.lineTo(14, 2);
    ctx.lineTo(24, -1);
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#42ceff55';
    ctx.stroke();
    ctx.lineWidth = 1.7;
    ctx.strokeStyle = '#dbffff';
    ctx.stroke();
    ctx.restore();
  },
  drawImpact(ctx, { name, hits, life }) {
    const t = 1 - life / .22;
    for (const { x, y } of hits) {
      ctx.globalAlpha = 1 - t;
      rect(ctx, '#ff871968', x, y, BRICK_W, BRICK_H);
      rect(ctx, '#ffe899', x, y + 2, BRICK_W, 2);
      rect(ctx, '#ff8c31', x, y + 20, BRICK_W, 2);
      if (name === 'impact-blast') this.breaker(ctx, x + 24, y + 12, t);
    }
  },
  drawFlash(ctx, { name, x, y, life, hits, label }) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, life * 6);
    if (hits) {
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#fffbd6';
      arcs(ctx, hits);
    } else if (name === 'blast') {
      // The actual broken relays already arc at their own impact points.
      const r = 22 + 48 * (1 - life / .23);
      const surge = ctx.createRadialGradient(x, y, 0, x, y, r);
      surge.addColorStop(0, '#fff7d4d9');
      surge.addColorStop(.4, '#ffab4468');
      surge.addColorStop(1, '#ff721100');
      disc(ctx, surge, x, y, r);
    } else if (name === 'warp') {
      const d = 40 * (.2 - life);
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#85fcda';
      ctx.strokeRect(x - 20 - d, y - 9 - d, 40 + d * 2, 18 + d * 2);
    } else sign(ctx, label, clamp(x, 34, 606), y - 40 + life * 24, '#ffca66', 'bold 21px monospace');
    ctx.restore();
  },
  split(ctx, still, { x, width }, t) {
    for (let i = 0; i < 12; i++) {
      const w = width / 12, left = x - width / 2 + w * i;
      const y = PADDLE_Y + t * (i % 2 ? 56 : -74) + i % 3 * 6;
      ctx.drawImage(still, left, PADDLE_Y, w, PADDLE_H, left, y, w, PADDLE_H);
      rect(ctx, '#8cefe5', left, y - 3, w, 1.5);
    }
    this.breaker(ctx, x, PADDLE_Y, t);
  },
  reveal(ctx, t) {
    ctx.beginPath();
    for (let y = 0; y < SIZE; y += 40) ctx.rect(0, y, SIZE, 40 * t);
    ctx.clip();
  },
  finish(ctx, won, t) {
    if (!t) return;
    ctx.save();
    ctx.globalAlpha = t;
    rect(ctx, '#040d11bf', 0, 0, SIZE, SIZE);
    ctx.translate(SIZE / 2, 148);
    const light = won ? '#91ffdf' : '#ff9142';
    rect(ctx, '#050c0e', -72, -55, 144, 110);
    rect(ctx, '#435253', -72, -55, 144, 3);
    rect(ctx, '#435253', -72, 52, 144, 3);
    for (const x of [-65, 58]) for (let i = 0; i < 8; i++) {
      rect(ctx, i < 8 * t ? light : '#262f30', x, 37 - 11 * i, 7, 7);
    }
    ctx.lineWidth = 9;
    ctx.strokeStyle = light;
    ctx.stroke(new Path2D(won ? 'M-31 -1L-9 22L33 -25' : 'M-25 -25L25 25M25 -25L-25 25'));
    for (let y = -48; y <= 48; y += 4) rect(ctx, '#050b1644', -48, y, 96, 1);
    ctx.restore();
  }
});
