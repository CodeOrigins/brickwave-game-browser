'use strict';

const PHYSICS = (() => {
  const SIZE = 640;
  const RADIUS = 8;
  const PADDLE_Y = 580;
  const PADDLE_H = 16;
  const BRICK_W = 48;
  const BRICK_H = 24;
  const BRICK_TOP = 54;
  const BRICK_PITCH = 32;
  const DESCENT_LINE = BRICK_TOP + 15 * BRICK_PITCH + BRICK_H; // Last full row clear of the paddle.
  const DROP_W = 36;
  const DROP_H = 24;
  const SHIELD_Y = 620;
  const GHOST_RADIUS = 16;
  const GHOST_TRACK = { axis: 'x', min: 30, max: SIZE - 30 };
  const MAX_BRICK_SPEED = 72;
  const CONTACT_EPSILON = 1e-8;
  const SPEED_UP = 1.25;
  const EXPLOSIVE_SPEED = 1.16;
  const SHARD_RADIUS = 10;
  const SHARD_SPEED = 260;
  const SHUTTER_PITCH = (SIZE - BRICK_W) / 10;
  const SHUTTER_SEAM = (SHUTTER_PITCH - BRICK_W) / 2;
  const SPEED = { relaxed: 330, arcade: 450 };

  function clamp(value, min, max) {
    return Math.max(min, Math.min(value, max));
  }

  function touches(ball, left, top, right, bottom) {
    return Math.hypot(ball.x - clamp(ball.x, left, right), ball.y - clamp(ball.y, top, bottom)) <= RADIUS;
  }

  // Stop the entire simulation at the first contact. Keep the incoming velocities
  // for ball impacts there, then re-evaluate the surviving faces on the next step.
  function moveBricks(bricks, limit) {
    const movers = bricks.filter(b => b.motion);
    if (!movers.length) return limit;
    const reversed = new Set();
    for (const b of movers) {
      const { axis, speed } = b.motion;
      const key = `v${axis}`;
      const v = b[key];
      if (!v) b[key] = speed;
      else if (Math.abs(v) < Math.abs(speed)) {
        const spacing = Math.sign(v) * (axis === 'x' ? BRICK_W : BRICK_H);
        const cross = axis === 'x' ? 'y' : 'x';
        if (!movers.some(other => other[key] === v && other[cross] === b[cross] &&
            Math.abs(other[axis] - b[axis] - spacing) <= CONTACT_EPSILON)) {
          b[key] = Math.sign(v) * Math.abs(speed);
        }
      }
    }
    for (;;) {
      let dt = limit;
      const turns = new Set();
      const leaving = new Map();
      for (const b of movers) {
        const { axis, min, max } = b.motion;
        const cross = axis === 'x' ? 'y' : 'x';
        const length = axis === 'x' ? BRICK_W : BRICK_H;
        const depth = axis === 'x' ? BRICK_H : BRICK_W;
        const v = b[`v${axis}`];
        const sign = Math.sign(v);
        if (v) {
          const edge = v > 0 ? max - b[axis] : b[axis] - min;
          if (edge <= CONTACT_EPSILON) turns.add(b);
          else dt = Math.min(dt, edge / Math.abs(v));
        }
        for (const other of bricks) {
          if (other === b) continue;
          const distance = other[axis] - b[axis];
          const offset = other[cross] - b[cross];
          const along = other[`v${axis}`] ?? 0;
          const across = other[`v${cross}`] ?? 0;
          if (!v) {
            if (Math.abs(Math.abs(distance) - length) > CONTACT_EPSILON || Math.abs(offset) >= depth) continue;
            // A packed row can leave together, or wait for the trailing edge of a crossing.
            if (distance * along > 0 && (!leaving.has(b) || distance * b.motion.speed > 0)) {
              leaving.set(b, Math.sign(along) * Math.min(Math.abs(along), Math.abs(b.motion.speed)));
            }
            if (across) dt = Math.min(dt, (Math.sign(across) * depth - offset) / across);
            continue;
          }
          const gap = sign * distance - length;
          const closing = sign * (v - along);
          if (closing <= 0 || gap < -CONTACT_EPSILON || gap > closing * dt + CONTACT_EPSILON) continue;
          const time = Math.max(0, gap) / closing;
          const atContact = offset + across * time;
          const overlap = depth - Math.abs(atContact);
          if (overlap < -CONTACT_EPSILON || (overlap <= CONTACT_EPSILON && atContact * across >= 0)) continue;
          if (gap <= CONTACT_EPSILON) turns.add(b);
          else dt = Math.min(dt, time);
        }
      }
      if (turns.size) {
        for (const b of turns) {
          const key = `v${b.motion.axis}`;
          b[key] = reversed.has(b) ? 0 : -Math.sign(b[key]) * Math.abs(b.motion.speed);
          reversed.add(b);
        }
      } else if (leaving.size) {
        for (const [b, v] of leaving) b[`v${b.motion.axis}`] = v;
      } else {
        for (const b of movers) {
          const { axis, min, max } = b.motion;
          b[axis] = clamp(b[axis] + b[`v${axis}`] * dt, min, max);
        }
        return dt;
      }
    }
  }

  function patrol(item, dt, { axis, min, max }) {
    const velocity = `v${axis}`;
    item[axis] += item[velocity] * dt;
    if (item[axis] < min || item[axis] > max) {
      item[axis] = 2 * clamp(item[axis], min, max) - item[axis];
      item[velocity] *= -1;
    }
  }

  function paddleWidth(timers) {
    return timers.wide ? 164 : timers.shrink ? 76 : 112;
  }

  const movement = {
    movePaddle(dt, direction, target) {
      const dx = target === null ? direction * 650 * dt : clamp(target - this.x, -1600 * dt, 1600 * dt);
      this.x = clamp(this.x + dx, this.width / 2, SIZE - this.width / 2);
    },

    aimServe() {
      this.aim(this.x > SIZE / 2 ? -18 : 18);
    },

    aim(degrees, ball = this.ball) {
      const angle = degrees * Math.PI / 180;
      ball.vx = Math.sin(angle) * this.speed;
      ball.vy = -Math.cos(angle) * this.speed;
    },

    aimHeld(ball) {
      const { offset, anchor } = ball.held;
      ball.x = this.x + offset * this.width * .35;
      this.aim(clamp(40 * offset + (this.x - anchor) * .65, -64, 64), ball);
    },

    rate(ball) {
      const pace = this.timers.slow ? .72 : this.timers.accelerate ? SPEED_UP : 1;
      return pace * (ball.boost ? SPEED_UP : 1) * (ball.impactBoost ? EXPLOSIVE_SPEED : 1);
    },

    atEdge(side) {
      return Math.abs(this.x - (side < 0 ? this.width / 2 : SIZE - this.width / 2)) <= CONTACT_EPSILON;
    },

    shiftBlocked() {
      return this.bricks.some(brick => {
        if (!brick.slide) return false;
        const dx = this.sideOpen ? -brick.slide : brick.slide;
        const bottom = brick.y + BRICK_H;
        // A closed rail separates the two halves of the field.
        return this.balls.some(ball => (this.sideOpen && ball.y - RADIUS < bottom) ||
          touches(ball, brick.x + Math.min(dx, 0) - SHUTTER_SEAM, brick.y,
            brick.x + BRICK_W + Math.max(dx, 0) + SHUTTER_SEAM, bottom));
      });
    },

    moveGhosts(dt) {
      for (const ghost of this.ghosts) {
        patrol(ghost, dt, GHOST_TRACK);
        ghost.age += dt;
        ghost.y = ghost.home + Math.sin(ghost.age * 3) * 9;
      }
    },

    moveDrops(dt) {
      for (let i = this.drops.length - 1; i >= 0; i--) {
        const drop = this.drops[i];
        drop.y += 135 * dt;
        if (drop.y - DROP_H / 2 > SIZE) {
          this.drops.splice(i, 1);
        } else if (Math.abs(drop.x - this.x) <= (this.width + DROP_W) / 2 &&
          drop.y + DROP_H / 2 >= PADDLE_Y && drop.y - DROP_H / 2 <= PADDLE_Y + PADDLE_H) {
          this.drops.splice(i, 1);
          this.collect(drop);
          if (this.phase !== 'playing') return;
        }
      }
    },

    moveShots(dt) {
      for (let i = this.shots.length - 1; i >= 0; i--) {
        const shot = this.shots[i];
        shot.y -= 820 * dt;
        const brick = this.bricks.find(b => {
          const seam = b.shutter ? SHUTTER_SEAM : 0;
          return shot.x >= b.x - seam && shot.x <= b.x + BRICK_W + seam &&
            shot.y >= b.y && shot.y <= b.y + BRICK_H;
        });
        if (brick || shot.y < 0) this.shots.splice(i, 1);
        if (brick?.hp) this.damage(brick);
        if (this.phase !== 'playing') return;
      }
    },

    moveShards(dt) {
      for (let i = this.shards.length - 1; i >= 0; i--) {
        const shard = this.shards[i];
        shard.x = clamp(shard.x + shard.vx * dt, SHARD_RADIUS, SIZE - SHARD_RADIUS);
        shard.y += SHARD_SPEED * dt;
        if (shard.y + SHARD_RADIUS < PADDLE_Y) continue;
        this.shards.splice(i, 1);
        if (Math.abs(shard.x - this.x) <= this.width / 2 + SHARD_RADIUS) {
          this.rebuild(shard.brick);
        }
      }
      this.checkShardClear();
    },

    passOverlappingBalls(brick) {
      for (const ball of this.balls) {
        if (!touches(ball, brick.x, brick.y, brick.x + BRICK_W, brick.y + BRICK_H)) continue;
        if (!this.restorePass.has(ball)) this.restorePass.set(ball, new Set());
        this.restorePass.get(ball).add(brick);
      }
    },

    hitPaddle(ball) {
      this.closePassages();
      if (Math.abs(ball.x - this.x) > this.width / 2 + RADIUS) return false;
      ball.y = PADDLE_Y - RADIUS;
      const offset = clamp((ball.x - this.x) / (this.width / 2), -1, 1);
      this.onReturn(ball, offset);
      return true;
    },

    moveBall(ball, dt) {
      if (ball.boost) ball.boost = Math.max(0, ball.boost - dt);
      if (ball.impactBoost) ball.impactBoost = Math.max(0, ball.impactBoost - dt);
      if (ball.held) {
        if (!this.timers.magnet || (ball.held.left -= dt) <= 0) this.release(ball);
        else this.aimHeld(ball);
        return;
      }
      const elapsed = dt * this.rate(ball);
      const bottom = ball.y + RADIUS;
      ball.x += ball.vx * elapsed;
      ball.y += ball.vy * elapsed;

      if (ball.x < RADIUS || ball.x > SIZE - RADIUS) {
        ball.x = clamp(ball.x, RADIUS, SIZE - RADIUS);
        ball.vx *= -1;
        this.cue('wall');
      }
      if (ball.y < RADIUS) {
        ball.y = RADIUS;
        ball.vy = Math.abs(ball.vy);
        this.cue('wall');
      }
      if (ball.vy > 0 && bottom <= PADDLE_Y && ball.y + RADIUS >= PADDLE_Y && this.hitPaddle(ball)) return;
      if (this.timers.shield && ball.vy > 0 && bottom <= SHIELD_Y && ball.y + RADIUS >= SHIELD_Y) {
        ball.y = SHIELD_Y - RADIUS;
        ball.vy *= -1;
        this.cue('shield', ball);
      }
      for (const ghost of this.ghosts) {
        const dx = ball.x - ghost.x;
        if (Math.hypot(dx, ball.y - ghost.y) > RADIUS + GHOST_RADIUS) continue;
        const rising = ball.vy < 0;
        this.aim(clamp(40 * dx / (RADIUS + GHOST_RADIUS) + Math.sign(ghost.vx) * 12, -55, 55), ball);
        if (rising) ball.vy *= -1;
        this.hitGhost(ghost, ball);
        return;
      }
      this.hitBricks(ball);
    },

    deflect(ball, velocity, side, moving) {
      // Even under Slow, a grazing return must outrun the face (or descending mouth).
      if (moving && Math.abs(ball[velocity]) < .35 * this.speed) {
        const tangent = velocity === 'vx' ? 'vy' : 'vx';
        ball[velocity] = Math.sign(side) * .35 * this.speed;
        ball[tangent] = Math.sign(ball[tangent]) * Math.sqrt(this.speed ** 2 - ball[velocity] ** 2);
      } else ball[velocity] = Math.sign(side) * Math.abs(ball[velocity]);
    },

    rebound(ball, brick, axis, side) {
      const length = axis === 'x' ? BRICK_W : BRICK_H;
      const seam = axis === 'x' && brick.shutter ? SHUTTER_SEAM : 0;
      ball[axis] = brick[axis] + (side < 0 ? -RADIUS - seam : length + RADIUS + seam);
      const edge = ball[axis] < RADIUS || ball[axis] > SIZE - RADIUS;
      const pinched = !brick.hp && this.bricks.some(b => b !== brick && b.type === 'indestructible' &&
        (b.motion?.axis === axis || brick.motion?.axis === axis) &&
        Math.hypot(ball.x - clamp(ball.x, b.x, b.x + BRICK_W), ball.y - clamp(ball.y, b.y, b.y + BRICK_H)) < RADIUS);
      if (!edge && !pinched) return this.deflect(ball, `v${axis}`, side, brick.motion?.axis === axis);

      // A ball no longer fits between the faces. Release across the lane, not into the other solid.
      const cross = axis === 'x' ? 'y' : 'x';
      const depth = axis === 'x' ? BRICK_H : BRICK_W;
      let direction = ball[cross] < brick[cross] + depth / 2 ? -1 : 1;
      if (brick[cross] < 2 * RADIUS) direction = 1;
      if (brick[cross] + depth > SIZE - 2 * RADIUS) direction = -1;
      ball[cross] = brick[cross] + (direction < 0 ? -RADIUS : depth + RADIUS);
      if (edge) {
        ball[axis] = clamp(ball[axis], RADIUS, SIZE - RADIUS);
        ball[`v${axis}`] = -Math.sign(side) * Math.abs(ball[`v${axis}`]);
      }
      this.deflect(ball, `v${cross}`, direction, true);
    },

    warp(ball, entry) {
      const exit = this.bricks.find(b => b !== entry && b.pair === entry.pair);
      ball.x = exit.x + BRICK_W / 2;
      ball.y = exit.y + BRICK_H + RADIUS + 1;
      this.deflect(ball, 'vy', 1, exit.motion?.axis === 'y');
      const below = this.bricks.filter(b => ball.x + RADIUS >= b.x && ball.x - RADIUS <= b.x + BRICK_W &&
        b.y + BRICK_H >= ball.y - RADIUS).sort((a, b) => a.y - b.y);
      for (const b of below) {
        const room = b.y - ball.y - RADIUS;
        if (room <= 0 || (!b.hp && room < 2 * RADIUS)) {
          ball.y = b.y + BRICK_H + RADIUS + 1;
          continue;
        }
        // Prefer the live mouth over jumping a distant wall. Bank a straight return away from the pair.
        if (!b.hp && Math.abs(ball.vx) * room < (BRICK_W / 2 + RADIUS) * ball.vy) {
          ball.vy = Math.hypot(ball.vx, ball.vy) * Math.SQRT1_2;
          ball.vx = ball.x < SIZE / 2 ? ball.vy : -ball.vy;
        }
        break;
      }
      this.cue('warp', { ...ball, entry, exit });
    },

    hitBricks(ball = this.ball) {
      for (let i = this.bricks.length - 1; i >= 0; i--) {
        const brick = this.bricks[i];
        const seam = brick.shutter ? SHUTTER_SEAM : 0;
        const dx = ball.x - clamp(ball.x, brick.x - seam, brick.x + BRICK_W + seam);
        const dy = ball.y - clamp(ball.y, brick.y, brick.y + BRICK_H);
        const pass = this.restorePass.get(ball);
        if (dx * dx + dy * dy > RADIUS * RADIUS) {
          pass?.delete(brick);
          continue;
        }
        if (pass?.has(brick)) continue;
        if (brick.type === 'teleporter') return this.warp(ball, brick);
        const piercing = this.canPierce(brick);
        const rate = this.rate(ball);
        const approachX = dx * (ball.vx * rate - (brick.vx ?? 0));
        const approachY = dy * (ball.vy * rate - (brick.vy ?? 0));
        if (approachX + approachY >= 0) continue;
        if (!piercing) {
          // At a corner the nearer axis can be receding. Only reflect a closing component.
          const horizontal = approachX < 0 && (approachY >= 0 || Math.abs(dx) > Math.abs(dy));
          this.rebound(ball, brick, horizontal ? 'x' : 'y', horizontal ? dx : dy);
        }
        this.strikeBrick(brick, ball);
        if (!piercing || this.phase !== 'playing') return;
        i = Math.min(i, this.bricks.length);
      }
    }
  };

  return {
    SIZE, RADIUS, PADDLE_Y, PADDLE_H, BRICK_W, BRICK_H, BRICK_TOP, BRICK_PITCH, DESCENT_LINE, SHIELD_Y, DROP_W, DROP_H,
    MAX_BRICK_SPEED, CONTACT_EPSILON, SPEED, SPEED_UP, EXPLOSIVE_SPEED, GHOST_RADIUS, SHARD_RADIUS, SHARD_SPEED,
    SHUTTER_PITCH, SHUTTER_SEAM, clamp, moveBricks, paddleWidth, movement
  };
})();

if (typeof module !== 'undefined') module.exports = PHYSICS;
