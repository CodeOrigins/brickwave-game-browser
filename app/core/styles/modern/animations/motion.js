'use strict';

const MODERN_MOTION = {
  duration: { miss: 580, loss: 940, clear: 800, escape: 820, win: 1100 },

  drawFlash(ctx, { name, hits, life, x, y, label }) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, life * 6);
    ctx.lineWidth = 4;
    ctx.shadowBlur = 10;
    if (hits) {
      ctx.shadowColor = '#fbc554';
      ctx.strokeStyle = '#ffffdb';
      arcs(ctx, hits);
    } else if (name === 'warp') {
      const d = (.2 - life) * 60;
      ctx.shadowColor = '#2abfff';
      ctx.strokeStyle = '#97fff1';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(x, y, 21 + d, 11 + d, -.17, 0, 2 * Math.PI);
      ctx.stroke();
    } else if (name === 'blast') {
      const radius = 12 + (.23 - life) * 240;
      ctx.shadowColor = '#ff7e37';
      ctx.strokeStyle = '#ffda7b';
      ctx.beginPath();
      ctx.ellipse(x, y, radius, radius * .72, 0, 0, 2 * Math.PI);
      ctx.stroke();
    } else {
      ctx.shadowColor = '#131136';
      sign(ctx, label, clamp(x, 34, 606), y - 40 + life * 24, '#fff096', '900 21px system-ui');
    }
    ctx.restore();
  },

  drawSpark(ctx, spark) {
    const { x, y, vx, vy, color, origin } = spark;
    ctx.strokeStyle = color;
    ctx.lineWidth = spark.size * .56;
    ctx.beginPath();
    ctx.moveTo(x - vx * .039, y - vy * .039);
    ctx.lineTo(x + vx * .018, y + vy * .018);
    ctx.stroke();
    if (origin) {
      const age = (origin.life - spark.life) / origin.life;
      ctx.globalAlpha = .65 * (1 - age);
      ctx.lineWidth = 2 - age;
      ctx.beginPath();
      ctx.arc(origin.x, origin.y, 5 + 28 * age, 0, Math.PI * 2);
      ctx.stroke();
    }
  },

  miss(view, game, from, t) {
    view.drawBricks(from.cause === 'descent' && t < .25 ? from : game);
    this.fracture(view, from.paddle, progress(t, 0, .65));
    this.surface(view, game, progress(t, .44, 1));
  },

  loss(view, game, from, t) {
    view.drawBricks(from.cause === 'descent' && t < .25 ? from : game);
    this.finish(view.ctx, false, progress(t, .21, .93));
    this.fracture(view, from.paddle, progress(t, 0, .44));
  },

  fracture({ ctx, still }, paddle, t) {
    if (!t) return ctx.drawImage(still, 0, 0);
    if (t >= 1) return;
    const left = paddle.x - paddle.width / 2 - 3;
    const y = PADDLE_Y + PADDLE_H / 2;
    const count = Math.ceil(paddle.width / 17);
    const width = (paddle.width + 6) / count;
    this.ripple(ctx, paddle.x, y, paddle.width * .72, t);
    ctx.globalAlpha = 1 - progress(t, .45, 1);
    for (let i = 0; i < count; i++) {
      const x = left + (i + .5) * width;
      const slant = i % 2 ? 6 : -6;
      const speed = 1 - (1 - t) ** 2;
      const flight = 150 * t * t - (61 + i * 47 % 122) * t;
      ctx.save();
      ctx.translate(x + (x - paddle.x) * speed, y + flight);
      ctx.rotate(slant * t * .43);
      ctx.beginPath();
      ctx.moveTo(-width / 2 + slant, -12);
      ctx.lineTo(width / 2 - slant, -12);
      ctx.lineTo(width / 2 + slant, 12);
      ctx.lineTo(-width / 2 - slant, 12);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(still, -x, -y);
      ctx.strokeStyle = '#edffff';
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  },

  ripple(ctx, x, y, radius, t) {
    if (!t || t >= 1) return;
    ctx.save();
    ctx.strokeStyle = '#86ffed';
    ctx.globalAlpha = (1 - t) * .86;
    ctx.lineWidth = 3 - 2 * t;
    ctx.beginPath();
    ctx.ellipse(x, y, radius * t, radius * t * .34, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  },

  surface(view, game, t) {
    if (!t) return;
    const { ctx } = view;
    const y = PADDLE_Y + PADDLE_H / 2;
    this.ripple(ctx, game.x, y, game.width, t);
    ctx.save();
    ctx.translate(game.x, y + 26 * (1 - t) ** 3);
    ctx.scale(1 - (1 - t) ** 3, 1 - (1 - t) ** 2);
    ctx.translate(-game.x, -y);
    view.drawServe(game);
    ctx.restore();
  },

  impact({ ctx, still }, { brick }, t) {
    if (t >= 1) return;
    ctx.globalAlpha = 1 - progress(t, .08, .65);
    ctx.drawImage(still, 0, 0);
    ctx.globalAlpha = 1;
    const x = brick.x + BRICK_W / 2, y = brick.y + BRICK_H / 2;
    const r = 5 + 110 * t;
    ctx.globalAlpha = 1 - t;
    ctx.strokeStyle = '#c2fff8';
    ctx.lineWidth = 5 - 4 * t;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.stroke();
    disc(ctx, '#7affe84d', x, y, r);
    ctx.globalAlpha = 1;
  },

  clear(view, game, from, t) {
    this.impact(view, from, progress(t, 0, .45));
    const x = from.brick.x + BRICK_W / 2, y = from.brick.y + BRICK_H / 2;
    this.reveal(view, game, x, y, progress(t, .24, .95));
    this.surface(view, game, progress(t, .57, .98));
  },

  escape(view, game, from, t) {
    const x = from.portal.side < 0 ? 0 : SIZE;
    view.depart(from, progress(t, 0, .51) ** 1.35);
    this.ripple(view.ctx, x, PADDLE_Y, 178, progress(t, .05, .63));
    this.reveal(view, game, x, PADDLE_Y, progress(t, .43, .95));
    this.surface(view, game, progress(t, .59, .98));
  },

  reveal(view, game, x, y, wave) {
    if (!wave) return;
    const { ctx } = view;
    const radius = Math.hypot(Math.max(x, SIZE - x), Math.max(y, SIZE - y)) * (1 - (1 - wave) ** 2);
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.clip();
    view.drawBricks(game);
    const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
    glow.addColorStop(.84, '#608bff00');
    glow.addColorStop(1, '#68ffed68');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.restore();
  },

  win(view, game, from, t) {
    this.finish(view.ctx, true, progress(t, .13, .74));
    this.impact(view, from, progress(t, 0, .4));
    const { ctx } = view;
    for (let i = 0; i < 36; i++) {
      const u = progress(t, .17 + i % 7 * .033, .77 + i % 5 * .055);
      if (!u || u >= 1) continue;
      const dx = (i % 2 ? 1 : -1) * (118 + i * 41 % 221);
      const dy = 389 * u * u - (132 + i * 29 % 330) * u;
      ctx.save();
      ctx.translate(SIZE / 2 + dx * (1 - (1 - u) ** 3), 150 + dy);
      ctx.rotate(i + u * 7);
      ctx.globalAlpha = 1 - progress(u, .6, 1);
      rounded(ctx, ['#ffdc70', '#70fff0', '#fa83d2', '#9f98ff'][i % 4], -3, -7, 6, 14, 2);
      ctx.restore();
    }
  },

  crown: new Path2D('M-41-22L-19-6L0-35L19-6L41-22L32 17H-32Z'),
  left: new Path2D('M-3-23C-31-57-70-10-7 33L-8 15L0 5L-13-7Z'),
  right: new Path2D('M5-23C33-57 72-10 0 36L2 18L12 4L-2-8Z'),

  finish(ctx, won, t) {
    ctx.fillStyle = '#040f22b8';
    ctx.fillRect(0, 0, SIZE, SIZE);
    if (!t) return;
    ctx.save();
    ctx.translate(SIZE / 2, 148);
    const scale = 1 - (1 - t) ** 3;
    ctx.scale(scale, scale);
    disc(ctx, '#0a203afa', 0, 0, 68);
    ctx.lineWidth = 3;
    ctx.strokeStyle = won ? '#7affe8' : '#ff7d9f';
    ctx.beginPath();
    ctx.arc(0, 0, 64, -Math.PI / 2, Math.PI * (2 * t - .5));
    ctx.stroke();
    const shine = ctx.createLinearGradient(0, -35, 0, 34);
    shine.addColorStop(0, won ? '#fff9c3' : '#ffbeca');
    shine.addColorStop(1, won ? '#ffb534' : '#f02e73');
    ctx.fillStyle = shine;
    if (won) {
      ctx.fill(this.crown);
      rounded(ctx, shine, -31, 22, 62, 7, 3.5);
      disc(ctx, '#09324b', 0, -2, 6);
    } else {
      const gap = 4 * progress(t, .42, 1);
      ctx.translate(-gap, -gap);
      ctx.fill(this.left);
      ctx.translate(2 * gap, 2 * gap);
      ctx.fill(this.right);
    }
    ctx.restore();
  }
};
