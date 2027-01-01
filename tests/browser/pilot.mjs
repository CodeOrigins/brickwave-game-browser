import { BRICK_PITCH, moveBricks, SHARD_RADIUS, SHARD_SPEED } from '../../app/core/logic/engine/game.js';

// Project a descending shot through the side walls. Only the controls steer play.
export function landing(ball) {
  const x = ball.x + (572 - ball.y) * ball.vx / ball.vy;
  const folded = ((x - 8) % 1248 + 1248) % 1248;
  return 8 + Math.min(folded, 1248 - folded);
}

// Project only visible motion, assuming no intervening hits. Never step the live game or roll drops.
export function forecast(bricks, seconds) {
  const projected = bricks.map(b => b.motion ? { ...b } : b);
  while (seconds > 0) seconds -= moveBricks(projected, seconds);
  return projected;
}

export function targetFor({ x: paddleX, balls, drops, bricks, width, timers, speed, portal, courier, shards = [] }) {
  const rate = (timers.slow ? .72 : timers.accelerate ? 1.25 : 1);
  const time = b => (572 - b.y) / (b.vy * rate * (b.boost ? 1.25 : 1) * (b.impactBoost ? 1.16 : 1));
  const ball = balls.filter(b => b.vy > 0 && b.y > 275 && b.y <= 572).sort((a, b) => time(a) - time(b))[0];
  const seconds = ball ? time(ball) : Infinity;
  const drop = drops.filter(d => d.y < 598 && !['shrink', 'accelerate', 'discharge', 'portal'].includes(d.type))
    .sort((a, b) => b.y - a.y)[0];
  const half = width / 2;
  const safe = x => portal ? Math.max(half + 4, Math.min(636 - half, x)) : x;
  if (courier && seconds > .82) return half;
  for (const shard of shards) {
    const eta = (580 - SHARD_RADIUS - shard.y) / SHARD_SPEED;
    if (eta < 0 || eta > .42 || eta + .36 >= seconds) continue;
    const x = Math.max(10, Math.min(630, shard.x + eta * shard.vx));
    if (Math.abs(x - paddleX) <= half + 14) return safe(x < 320 ? x + half + 18 : x - half - 18);
    return null;
  }
  if (drop && (568 - drop.y) / 135 + .47 < seconds) return safe(drop.x);
  const targets = bricks.filter(b => b.hp);
  if (!ball) {
    const held = balls.find(b => b.held)?.held;
    if (held && targets.length) {
      const angle = Math.atan2(targets[0].x + 24 - held.anchor, 572 - targets[0].y) * 180 / Math.PI;
      return safe(held.anchor + (angle - 40 * held.offset) / .8);
    }
    if (timers.laser && targets.length) return safe(targets[0].x + 24 + (targets[0].x < 320 ? 1 : -1) * (half - 10));
    return null;
  }

  const x = landing(ball);
  const blockers = bricks.filter(b => !b.hp);
  const position = (brick, travel) => {
    if (brick.motion) return forecast(bricks, seconds + travel)[bricks.indexOf(brick)];
    return brick.descentHome === undefined ? brick : { ...brick, y: brick.y + BRICK_PITCH };
  };
  const blocked = (b, slope, y) => {
    const face = position(b, (572 - b.y - 12) * Math.hypot(1, slope) / (rate * speed));
    return [face.y - 6, face.y + 12, face.y + 30].some(h =>
      h > y && Math.abs(landing({ x, y: h, vx: slope, vy: 1 }) - face.x - 24) < 33);
  };
  let best = Infinity;
  let aim = Math.min(640 - half, Math.max(half, x));
  for (const brick of targets) {
    // A ceiling return can reach the back of a target screened by a permanent block.
    for (const ceiling of [false, true]) {
      const height = b => ceiling ? 24 - b.y : b.y + 32;
      for (const bank of [0, 16, 1264]) {
        const goal = b => bank ? bank - b.x - 24 : b.x + 24;
        const travel = Math.hypot(goal(brick) - x, 572 - height(brick)) / (rate * speed);
        const face = position(brick, travel);
        const y = height(face);
        const slope = (goal(face) - x) / (572 - y);
        const offset = Math.atan(slope) / (64 * Math.PI / 180);
        const paddle = x - offset * half;
        if (Math.abs(offset) > 1 || paddle < half || paddle > 640 - half) continue;
        const cost = Math.abs(offset) * 100 - brick.y - (brick.power ? 300 : 0) -
          (brick.repair ? 600 : 0) - (brick.descentHome === undefined ? 0 : 1000) + (y < 0 ? 150 : 0);
        if (cost >= best) continue;
        if (blockers.some(b => blocked(b, slope, y))) continue;
        best = cost;
        aim = paddle;
      }
    }
  }
  return safe(aim);
}
