'use strict';

const POWER_COLORS = {
  wide: '#55f8c9', slow: '#ffdc65', pierce: '#ff79c8', multiball: '#94edff',
  laser: '#ff9872', magnet: '#adacff', shield: '#74cdff', fireball: '#ffad47',
  lightning: '#fff36e', life: '#ff9cc9', portal: '#73ffd5', courier: '#ffd36f', explosive: '#ff8d82',
  shrink: '#ff7790', accelerate: '#ff9171', discharge: '#ff7790'
};

function disc(ctx, color, x, y, radius) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

function progress(t, start, end) {
  return clamp((t - start) / (end - start), 0, 1);
}

function ballGlow(timers) {
  if (timers.fireball) return POWER_COLORS.fireball;
  return timers.pierce > 0 ? POWER_COLORS.pierce : '#8efbff';
}

function sign(ctx, text, x, y, color, font, maxWidth) {
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  if (maxWidth === undefined) ctx.fillText(text, x, y);
  else ctx.fillText(text, x, y, maxWidth);
}

function waveArrow(ctx, x, y, direction, color) {
  ctx.save();
  ctx.translate(x, y);
  if (!direction) ctx.rotate(-Math.PI / 2);
  else ctx.scale(direction, 1);
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.moveTo(-10, 0);
  ctx.lineTo(10, 0);
  ctx.moveTo(4, -6);
  ctx.lineTo(10, 0);
  ctx.lineTo(4, 6);
  ctx.stroke();
  ctx.restore();
}

function arcs(ctx, hits) {
  ctx.beginPath();
  for (const b of hits) {
    const x = b.x + BRICK_W / 2;
    ctx.moveTo(x - 12, 0);
    ctx.lineTo(x + 8, b.y * .5);
    ctx.lineTo(x - 8, b.y * .5);
    ctx.lineTo(x, b.y + BRICK_H / 2);
  }
  ctx.stroke();
}

// Both mechanical finishes reveal the incoming board in place. All five
// transitions paint snapshots; none can schedule a callback into the game.
function mechanicalMotion(finish) {
  function arrive(view, game, t) {
    if (t <= 0) return;
    const { ctx } = view;
    ctx.save();
    finish.reveal(ctx, t);
    view.drawBricks(game);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = progress(t, .53, 1);
    view.drawServe(game);
    ctx.restore();
  }
  function lastHit({ ctx, still }, { brick }, t) {
    if (t >= 1) return;
    ctx.save();
    ctx.globalAlpha = 1 - progress(t, .04, .67);
    ctx.drawImage(still, 0, 0);
    ctx.globalAlpha = 1;
    if (t) finish.breaker(ctx, brick.x + BRICK_W / 2, brick.y + BRICK_H / 2, t);
    ctx.restore();
  }
  function fall(view, game, from, t, terminal) {
    view.drawBricks(from.cause === 'descent' && t < .25 ? from : game);
    const { ctx, still } = view;
    if (!t) return ctx.drawImage(still, 0, 0);
    if (terminal) finish.finish(ctx, false, progress(t, .22, .9));
    const u = progress(t, 0, terminal ? .52 : .64);
    if (u < 1) {
      ctx.save();
      ctx.globalAlpha = 1 - progress(u, .54, 1);
      finish.split(ctx, still, from.paddle, u);
      ctx.restore();
    }
    if (!terminal && t > .54) {
      ctx.globalAlpha = progress(t, .54, .96);
      view.drawServe(game);
    }
  }
  return {
    ...finish,
    duration: { miss: 580, loss: 940, clear: 800, escape: 820, win: 1100 },
    miss(view, game, from, t) { fall(view, game, from, t, false); },
    loss(view, game, from, t) { fall(view, game, from, t, true); },
    clear(view, game, from, t) {
      lastHit(view, from, progress(t, 0, .49));
      arrive(view, game, progress(t, .29, .96));
    },
    escape(view, game, from, t) {
      view.depart(from, progress(t, 0, .51) ** 1.3);
      if (t > .08 && t < .6) {
        finish.breaker(view.ctx, from.portal.side < 0 ? 0 : SIZE, PADDLE_Y, progress(t, .08, .6));
      }
      arrive(view, game, progress(t, .48, .98));
    },
    win(view, game, from, t) {
      lastHit(view, from, progress(t, 0, .4));
      finish.finish(view.ctx, true, progress(t, .1, .95));
    }
  };
}

class Display {
  constructor(canvas) {
    this.ctx = canvas.getContext('2d');
    this.still = document.createElement('canvas');
    this.still.width = this.still.height = SIZE;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)');
    this.reset();
  }

  reset() {
    this.outcome = null;
    this.trails = new WeakMap();
    this.sparks = [];
    this.flashes = [];
  }

  capture(from, escape) {
    const ctx = this.still.getContext('2d');
    ctx.clearRect(0, 0, SIZE, SIZE);
    if (from.brick || escape) {
      this.drawBricks(from, ctx);
      if (from.brick) {
        this.art.drawBrickShadow(ctx, from.brick);
        this.drawTile(ctx, from.brick, from.level);
      }
      for (const drop of from.drops) this.art.drawPickup(ctx, drop.type, drop.x, drop.y);
      for (const shard of from.shards) this.drawShard(ctx, shard);
      for (const ball of from.balls) this.art.drawBall(ctx, ball, [], ballGlow(from.paddle.timers));
    }
    if (!escape) this.art.drawPaddle(ctx, from.paddle);
  }

  depart({ paddle, portal }, t) {
    if (t >= 1) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = 1 - progress(t, .65, 1);
    ctx.drawImage(this.still, 0, 0);
    this.art.drawDoor(ctx, portal);
    ctx.translate(portal.side * (paddle.width + 6) * t, 0);
    this.art.drawPaddle(ctx, paddle);
    ctx.restore();
  }

  impact(name, item, level) {
    if (name === 'launch') return this.reset();
    if (item?.paddle) {
      this.reset();
      if (!this.reduced.matches) {
        this.capture(item, name === 'escape');
        this.outcome = { name, from: item };
      }
      return;
    }
    if (!item || this.reduced.matches) return;
    if (name === 'lightning') {
      this.flashes.push({ name, hits: item.hits, life: .2 });
      return;
    }
    if (name === 'impact-blast' || name === 'fire-burst') {
      this.flashes.push({ name, hits: item.hits.map(({ x, y }) => ({ x, y })), life: .22 });
      return;
    }
    if (name === 'deliver') {
      this.flashes.push({ name, ...item, life: .48 });
      return;
    }
    const brick = item.row !== undefined;
    const x = item.x + (brick ? BRICK_W / 2 : 0);
    const y = item.y + (brick ? BRICK_H / 2 : 0);
    const ghost = name === 'carrier' || name === 'drifter';
    if (ghost) this.flashes.push({ name, x, y, label: signedPercent(SPEED_UP - 1), life: .52 });
    if (name === 'blast' || name === 'fuse') this.flashes.push({ name: 'blast', x, y, life: .23 });
    if (name === 'warp') {
      for (const gate of [item.entry, item.exit]) {
        this.flashes.push({ name, x: gate.x + BRICK_W / 2, y: gate.y + BRICK_H / 2, life: .2 });
      }
    }
    const { colors } = this.art;
    const color = brick ? colors[(item.row + level * 2) % colors.length][0]
      : ghost ? '#ffdf76' : POWER_COLORS[item.type] ?? '#8cfeff';
    for (let i = 0; i < (ghost ? 14 : brick ? 9 : 5); i++) {
      const angle = i * 2.4 + x * .17 + y;
      const spark = {
        x, y, color, name, vx: Math.cos(angle) * (80 + i * 7), vy: Math.sin(angle) * 100 - 50,
        life: .18 + i % 5 * .03, size: i % 2 ? 4 : 6
      };
      if (i === 0) spark.origin = { x, y, life: spark.life };
      this.sparks.push(spark);
    }
  }

  drawBricks(game, ctx = this.ctx) {
    this.drawDescent(ctx, game.bricks);
    if (this.art.shadow) for (const brick of game.bricks) this.art.drawBrickShadow(ctx, brick);
    for (const brick of game.bricks) this.drawTile(ctx, brick, game.level);
    for (const ghost of game.ghosts) this.art.drawGhost(ctx, ghost, this.reduced.matches ? 0 : ghost.age);
  }

  drawDescent(ctx, bricks) {
    const formation = bricks.filter(b => b.descentHome !== undefined);
    if (!formation.length) return;
    const left = Math.min(...formation.map(descentReturns));
    const { box, gold, ink, statusFont } = this.art.feature;
    const color = left <= 1 ? '#ff9a83' : gold;
    for (const x of new Set(formation.map(b => b.x))) {
      box(ctx, ink, x - 2, DESCENT_LINE - 2, BRICK_W + 4, 9, 2);
      for (let i = 0; i < BRICK_W; i += 12) box(ctx, color, x + i, DESCENT_LINE, 8, 5, 1);
    }
    const label = left > 1 ? text('returnsLeft', undefined, left) : text(left ? 'descentNext' : 'descentLimit');
    box(ctx, ink, SIZE / 2 - 185, PADDLE_Y + 18, 370, 22, 4);
    sign(ctx, label, SIZE / 2, PADDLE_Y + 29, color, statusFont, 354);
  }

  drawTile(ctx, brick, level) {
    const { x, y, fuse, shutter, slide, fullHp, hp } = brick;
    const { box, gold, ink, cap } = this.art.feature;
    if (shutter) {
      rect(ctx, '#424c60', x - SHUTTER_SEAM, y, BRICK_W + 2 * SHUTTER_SEAM, BRICK_H);
      rect(ctx, '#9a9db7', x - SHUTTER_SEAM, y + 9, BRICK_W + 2 * SHUTTER_SEAM, 5);
    }
    this.art.drawBrick(ctx, brick, level);
    if (brick.burn) {
      if (this.motion.drawBurn) {
        const time = this.reduced?.matches ? 0 : brick.burn.left ?? 0;
        this.motion.drawBurn(ctx, brick, time);
      } else {
        ctx.save();
        ctx.strokeStyle = '#ff572e';
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 1, y + 1, BRICK_W - 2, BRICK_H - 2);
        ctx.restore();
      }
    }
    if (fuse || slide) {
      box(ctx, ink, x + 8, y + 3, 32, 18, 4);
      ctx.save();
      ctx.lineCap = cap;
      ctx.lineWidth = 3;
      waveArrow(ctx, x + 24, y + 12, fuse ?? Math.sign(slide), gold);
      ctx.restore();
    } else if (fullHp) {
      box(ctx, ink, x + 7, y + 3, 34, 18, 4);
      for (let i = 0; i < fullHp; i++) {
        box(ctx, i < hp ? '#ff758f' : '#65425a', x + 24 - fullHp * 5 + i * 10, y + 6, 8, 12, 2);
      }
    }
    if (brick.descentHome !== undefined) {
      box(ctx, ink, x + 28, y + 2, 18, 20, 3);
      ctx.save();
      ctx.strokeStyle = descentReturns(brick) <= 1 ? '#ff9a83' : gold;
      ctx.lineCap = cap;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x + 37, y + 6);
      ctx.lineTo(x + 37, y + 17);
      ctx.moveTo(x + 32, y + 12);
      ctx.lineTo(x + 37, y + 17);
      ctx.lineTo(x + 42, y + 12);
      ctx.stroke();
      ctx.restore();
    }
    if (brick.burn) {
      box(ctx, ink, x, y, 15, 18, 4);
      this.art.drawFlame(ctx, x + 7.5, y + 9);
    }
  }

  drawShard(ctx, { x, y }) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x - SHARD_RADIUS, y - SHARD_RADIUS);
    ctx.lineTo(x + SHARD_RADIUS, y - SHARD_RADIUS);
    // Square top corners keep both corner pixels solid instead of anti-aliased.
    ctx.lineTo(x + SHARD_RADIUS, y - SHARD_RADIUS + 1);
    ctx.lineTo(x + 1, y + SHARD_RADIUS);
    ctx.lineTo(x - 1, y + SHARD_RADIUS);
    ctx.lineTo(x - SHARD_RADIUS, y - SHARD_RADIUS + 1);
    ctx.closePath();
    ctx.fillStyle = this.art.feature.ink;
    ctx.fill();
    ctx.clip();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#ff718c';
    ctx.stroke();
    sign(ctx, '!', x, y - 3, '#fff', 'bold 14px monospace');
    ctx.restore();
  }

  drawFeatures(ctx, game) {
    const { box, ink, gold, cap, font } = this.art.feature;
    for (const shard of game.shards) this.drawShard(ctx, shard);
    if (game.courier) {
      const color = game.courier.warning ? '#ff9771' : gold;
      box(ctx, color, 0, PADDLE_Y - 9, 20, 45, 5);
      box(ctx, ink, 0, PADDLE_Y - 2, 14, 31, 3);
      box(ctx, ink, 3, PADDLE_Y - 63, 118, 28, 5);
      sign(ctx, text('delivery'), 62, PADDLE_Y - 49, color, font, 110);
      this.art.drawPickup(ctx, 'courier', game.x, PADDLE_Y + 28);
    }
    if (game.abilities.switchback !== undefined) {
      ctx.save();
      ctx.lineCap = cap;
      ctx.lineWidth = 3;
      ctx.globalAlpha = game.abilities.switchback === ABILITY_RETURNS.switchback ? 1 : .35;
      for (const ball of game.balls) {
        if (ball.held) continue;
        for (const side of [-1, 1]) {
          if (ball.x + side * 32 < 10 || ball.x + side * 32 > SIZE - 10) continue;
          waveArrow(ctx, ball.x + side * 32, ball.y, side, gold);
        }
      }
      ctx.restore();
    }
  }

  drawServe(game) {
    this.art.drawPaddle(this.ctx, game);
    this.art.drawBall(this.ctx, game.ball, [], ballGlow(game.timers));
  }

  draw(game, dt, now) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, SIZE, SIZE);
    if (this.outcome) {
      // The first paint is always the outgoing scene, even after a slow physics frame.
      this.outcome.start ??= now;
      const { name, from, start } = this.outcome;
      const t = (now - start) / this.motion.duration[name];
      if (t < 1 && !this.reduced.matches) {
        ctx.save();
        this.motion[name](this, game, from, t);
        ctx.restore();
        return;
      }
      this.outcome = null;
    }
    if (game.phase !== 'won') this.drawBricks(game);
    if (game.finished) {
      ctx.save();
      this.motion.finish(ctx, game.phase === 'won', 1);
      ctx.restore();
      return;
    }
    if (game.phase === 'ready') {
      this.sparks.length = 0;
      this.flashes.length = 0;
    }
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const flash = this.flashes[i];
      flash.life -= dt;
      if (flash.life <= 0) this.flashes.splice(i, 1);
      else if (flash.name === 'impact-blast' || flash.name === 'fire-burst') {
        ctx.save();
        if (this.motion.drawImpact) this.motion.drawImpact(ctx, flash);
        else {
          ctx.globalAlpha = Math.min(1, flash.life * 7);
          ctx.strokeStyle = POWER_COLORS[flash.name === 'impact-blast' ? 'explosive' : 'fireball'];
          ctx.lineWidth = 3;
          for (const { x, y } of flash.hits) ctx.strokeRect(x - 2, y - 2, BRICK_W + 4, BRICK_H + 4);
        }
        ctx.restore();
      } else if (flash.name === 'deliver') {
        const { x, y, life, points } = flash;
        this.art.drawPickup(ctx, 'courier', x * Math.max(0, (life - .32) / .16), y);
        sign(ctx, text('pointsGain', { points: number(points) }), 78, y - 100 * (.48 - life),
          this.art.feature.gold, this.art.feature.font);
      } else this.motion.drawFlash(ctx, flash);
    }
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const spark = this.sparks[i];
      spark.life -= dt;
      if (spark.life <= 0) {
        this.sparks.splice(i, 1);
        continue;
      }
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      spark.vy += 350 * dt;
      ctx.globalAlpha = Math.min(.9, spark.life * 5);
      this.motion.drawSpark(ctx, spark);
    }
    ctx.globalAlpha = 1;
    for (const drop of game.drops) this.art.drawPickup(ctx, drop.type, drop.x, drop.y);
    this.art.drawWeapons(ctx, game);
    if (game.portal) this.art.drawDoor(ctx, game.portal, game.timers.portal);
    this.drawFeatures(ctx, game);
    this.overlay?.(ctx, game);
    this.art.drawPaddle(ctx, game);

    for (const ball of game.balls) {
      const { x, y } = ball;
      let trail = this.trails.get(ball);
      if (!trail) {
        trail = [];
        this.trails.set(ball, trail);
      }
      const last = trail[0];
      const distance = last ? Math.hypot(x - last.x, y - last.y) : Infinity;
      if (distance > 60 || this.reduced.matches || ball.held || game.phase === 'ready') trail.length = 0;
      if (!trail.length || distance >= 5) {
        trail.unshift({ x, y });
        if (trail.length > 6) trail.pop();
      }
      if (ball.held) {
        for (let d = 18; d <= 78; d += 10) {
          disc(ctx, '#efffff', x + ball.vx * d / game.speed, y + ball.vy * d / game.speed, 2.5);
        }
      }
      this.art.drawBall(ctx, ball, trail, ball.impactBoost || game.explosiveCharges ? POWER_COLORS.explosive : ballGlow(game.timers));
    }
  }
}
