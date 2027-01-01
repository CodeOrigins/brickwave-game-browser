'use strict';

const RETRO_MOTION = {
  duration: { miss: 640, loss: 1060, clear: 760, escape: 840, win: 1280 },

  drawFlash(ctx, { name, hits, life, x, y, label }) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, life * 7);
    if (hits) {
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#fff575';
      arcs(ctx, hits);
    } else if (name === 'warp') {
      const d = Math.round((.2 - life) * 60);
      for (const side of [-1, 1]) {
        rect(ctx, '#adfffb', x - 14, y + side * (12 + d) - 1, 28, 3);
        rect(ctx, '#6aeaff', x + side * (22 + d) - 1, y - 6, 3, 12);
      }
    } else if (name === 'blast') {
      const d = 8 + (.23 - life) * 230;
      for (const side of [-1, 1]) {
        rect(ctx, '#ffb13b', x - d, y + side * d * .66, 2 * d, 3);
        rect(ctx, '#ffeb80', x + side * d, y - d * .66, 3, d * 1.32);
      }
    } else {
      sign(ctx, label, clamp(x, 34, 606), y - 36 + life * 18, '#ffec83', 'bold 22px monospace');
    }
    ctx.restore();
  },
  drawSpark(ctx, spark) {
    rect(ctx, spark.color, Math.round(spark.x), Math.round(spark.y), spark.size, spark.size);
  },

  miss(view, game, from, t) {
    view.drawBricks(from.cause === 'descent' && t < .25 ? from : game);
    this.breakup(view, from.paddle, progress(t, 0, .61));
    this.assemble(view, game, progress(t, .49, .96));
  },

  loss(view, game, from, t) {
    view.drawBricks(from.cause === 'descent' && t < .25 ? from : game);
    this.finish(view.ctx, false, progress(t, .22, .9));
    this.breakup(view, from.paddle, progress(t, 0, .42));
  },

  breakup({ ctx, still }, paddle, t) {
    if (t >= 1) return;
    const step = Math.floor(t * 16) / 16;
    const left = Math.round(paddle.x - paddle.width / 2) - 2;
    const width = paddle.width + 4;
    const count = Math.ceil(width / 15);
    const h = (PADDLE_H + 6) / 2;
    ctx.globalAlpha = 1 - progress(step, .58, 1);
    for (let column = 0; column < count; column++) {
      const x = left + Math.round(column * width / count);
      const w = left + Math.round((column + 1) * width / count) - x;
      for (let row = 0; row < 2; row++) {
        const y = PADDLE_Y - 2 + row * h;
        const dx = (x + w / 2 - paddle.x) * step * 1.1;
        const dy = step * (126 * step - 110 + row * 67 - column * 37 % 70);
        const px = x + Math.round(dx / 2) * 2;
        const py = y + Math.round(dy / 2) * 2;
        ctx.drawImage(still, x, y, w, h, px, py, w, h);
        if (step && !row) rect(ctx, '#ffe881', px + 2, py - 9, 4, 4);
      }
    }
    ctx.globalAlpha = 1;
  },

  assemble(view, game, t) {
    if (!t) return;
    const { ctx } = view;
    const half = Math.ceil(t * 12) / 12 * (game.width / 2 + 3);
    ctx.save();
    ctx.beginPath();
    ctx.rect(game.x - half, PADDLE_Y - 2 - 32 * progress(t, .55, .88), half * 2, 62);
    ctx.clip();
    view.drawServe(game);
    ctx.restore();
    if (t < 1) {
      for (const sign of [-1, 1]) rect(ctx, '#92ffee', Math.round(game.x + sign * half) - 2, PADDLE_Y - 5, 4, 26);
    }
  },

  clear(view, game, from, t) {
    this.strike(view, from, progress(t, 0, .48));
    this.scan(view, game, progress(t, .28, .87));
    this.assemble(view, game, progress(t, .59, .97));
  },

  escape(view, game, from, t) {
    view.depart(from, Math.floor(24 * progress(t, 0, .55)) / 24);
    this.scan(view, game, progress(t, .48, .93));
    this.assemble(view, game, progress(t, .62, .98));
  },

  scan(view, game, scan) {
    if (scan) {
      const { ctx } = view;
      const y = 48 + 4 * Math.ceil(93 * scan);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, SIZE, y);
      ctx.clip();
      view.drawBricks(game);
      ctx.restore();
      if (scan < 1) {
        rect(ctx, '#36d2ff', 21, y, SIZE - 42, 4);
        rect(ctx, '#ebffff', 21, y, SIZE - 42, 2);
        for (let x = 28; x < SIZE - 28; x += 18) rect(ctx, '#76ffe4', x, y + 6, 8, 3);
      }
    }
  },

  win(view, game, from, t) {
    this.finish(view.ctx, true, progress(t, .14, .67));
    this.strike(view, from, progress(t, 0, .36));
    this.burst(view.ctx, 122, 138, '#54ffdc', progress(t, .18, .62));
    this.burst(view.ctx, 499, 110, '#ff83be', progress(t, .33, .82));
    this.burst(view.ctx, 300, 134, '#fff0a3', progress(t, .54, 1));
  },

  strike({ ctx, still, art }, { brick, level }, t) {
    if (t >= 1) return;
    ctx.globalAlpha = 1 - progress(t, .09, .56);
    ctx.drawImage(still, 0, 0);
    ctx.globalAlpha = 1;
    const color = art.colors[(brick.row + 2 * level) % art.colors.length][0];
    this.burst(ctx, brick.x + BRICK_W / 2, brick.y + BRICK_H / 2, color, t);
  },

  burst(ctx, x, y, color, t) {
    if (t <= 0 || t >= 1) return;
    const size = t < .6 ? 7 : 4;
    const radius = 6 + Math.round((1 - (1 - t) ** 2) * 24) * 4;
    ctx.globalAlpha = 1 - progress(t, .68, 1);
    for (let i = 0; i < 16; i++) {
      const r = i % 2 ? radius * .64 : radius;
      const dx = Math.cos(i * Math.PI / 8) * r;
      const dy = Math.sin(i * Math.PI / 8) * r + 22 * t * t;
      rect(ctx, i % 2 ? '#fff7cd' : color, Math.round(x + dx), Math.round(y + dy), size, size);
    }
    ctx.globalAlpha = 1;
  },

  cup: [
    '...+++++++++...', '...+#######-...', '.##+#######-##.', '#..+###+###-..#',
    '#..+##+++##-..#', '.#.+###+###-.#.', '..##+#####-##..', '....-#####-....',
    '.....-###-.....', '......+#-......', '......+#-......', '....+++++++....',
    '...#########...'
  ],
  heart: [
    '..###...###..', '.+####.#####.', '+#++#########', '##+#########-',
    '############-', '.##########-.', '..########-..', '...######-...',
    '....####-....', '.....##-.....', '......-......'
  ],

  finish(ctx, won, t) {
    rect(ctx, '#0708208c', 0, 0, SIZE, SIZE);
    if (!t) return;
    const pixels = won ? this.cup : this.heart;
    const palette = won ? { '+': '#fffbc4', '#': '#ffda46', '-': '#ff9046' }
      : { '+': '#ffd3d2', '#': '#ff507e', '-': '#d12b64' };
    const split = [7, 7, 7, 6, 5, 7, 8, 7, 6, 6, 6];
    const top = 149 - pixels.length * 4 + (won ? 4 : -4) * Math.round(12 * (1 - t) ** 2);
    const gap = won ? 0 : Math.round(5 * progress(t, .3, .68)) * 2;
    ctx.globalAlpha = progress(t, 0, .24);
    pixels.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        const color = palette[row[c]];
        if (!color) continue;
        const offset = c < split[r] ? -gap : gap;
        const x = SIZE / 2 + (c - row.length / 2) * 8 + offset;
        const y = top + r * 8 + Math.max(0, offset);
        rect(ctx, '#451c57', x, y + 5, 8, 8);
        rect(ctx, color, x, y, 8, 8);
      }
    });
    const length = 4 * Math.round(18 * progress(t, .5, 1));
    for (const x of [SIZE / 2 - 86 - length, SIZE / 2 + 86]) {
      rect(ctx, palette['#'], x, 148, length, 5);
      rect(ctx, palette['-'], x, 158, length, 3);
    }
  }
};
