'use strict';

const {
  SIZE, RADIUS, PADDLE_Y, PADDLE_H, BRICK_W, BRICK_H, BRICK_PITCH, DESCENT_LINE, SHIELD_Y, DROP_W, DROP_H, SPEED,
  SPEED_UP, EXPLOSIVE_SPEED, SHARD_RADIUS, SHARD_SPEED, SHUTTER_SEAM, clamp, moveBricks, paddleWidth, movement
} = typeof module === 'undefined' ? PHYSICS : require('../physics/motion.js');
const {
  BOARDS, EXPLOSIVE_TIME, BURN_FIRST_HIT, BURN_FINAL_DELAY, BURN_DURATION, REPAIR_TIME,
  hasArmor, descentReturns, makeBricks, brickRules
} = typeof module === 'undefined' ? BRICK_RULES : require('../mechanics/bricks.js');
const {
  EXPLOSIVE_CHARGES, GHOST_BOOST_TIME, MAGNET_HOLD_TIME, ABILITY_RETURNS, POWER_TIME, WEIGHTS,
  HAZARDS, EFFECT_OBJECTS, effects
} = typeof module === 'undefined' ? EFFECTS : require('../mechanics/effects.js');
const progression = typeof module === 'undefined' ? PROGRESSION : require('../progression/campaign.js');
const scoring = typeof module === 'undefined' ? SCORING : require('../scoring/points.js');

class Game {
  constructor(cue, random = Math.random, boards = BOARDS) {
    this.cue = cue;
    this.random = random;
    this.boards = boards;
    this.mode = 'relaxed';
    this.restart();
  }

  get ball() {
    return this.balls[0];
  }

  get width() {
    return paddleWidth(this.timers);
  }

  get speed() {
    return SPEED[this.mode];
  }

  get canChooseMode() {
    return this.phase === 'ready' && this.reason === 'start';
  }

  get finished() {
    return this.phase === 'lost' || this.phase === 'won';
  }

  rallyEnd(brick, ball = this.ball) {
    return {
      level: this.level, brick,
      paddle: { x: this.x, width: this.width, timers: { ...this.timers } },
      portal: this.portal, courier: this.courier, ball: { ...ball }, balls: this.balls.map(b => ({ ...b })),
      bricks: this.bricks.slice(), ghosts: this.ghosts.slice(),
      drops: this.drops.map(drop => ({ ...drop })), shards: this.shards.slice()
    };
  }

  action() {
    if (this.phase === 'ready') {
      this.phase = 'playing';
      this.missCause = undefined;
      this.aimServe();
      this.cue('launch');
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
    } else if (this.finished) {
      this.restart();
    } else if (this.phase === 'playing') {
      this.usePaddle();
    }
  }

  pause() {
    if (this.phase === 'playing') this.phase = 'paused';
    else if (this.phase === 'paused') this.phase = 'playing';
  }

  advance(seconds, direction = 0, target = null) {
    if (this.phase !== 'ready' && this.phase !== 'playing') return;
    const pace = this.speed * SPEED_UP ** 2;
    while (seconds > 0) {
      const boost = this.explosiveCharges || this.balls.some(ball => ball.impactBoost) ? EXPLOSIVE_SPEED : 1;
      const step = Math.min(1 / 120, RADIUS / (2 * (pace * boost + 120)), seconds);
      const dt = this.phase === 'playing' ? moveBricks(this.movingFaces(), step) : step;
      seconds -= dt;
      const oldX = this.x;
      this.movePaddle(dt, direction, target);
      if (this.phase === 'ready') {
        this.ball.x = this.x;
        continue;
      }
      const portal = this.portal, courier = this.courier;
      const escaping = this.steerDoor(portal, oldX, direction, target);
      const delivering = this.steerDoor(courier, oldX, direction, target);
      this.tick(dt);
      if (this.phase !== 'playing') return;
      this.moveDrops(dt);
      if (this.phase !== 'playing') return;
      if (this.shards.length) this.moveShards(dt);
      if (this.phase !== 'playing') return;
      this.moveShots(dt);
      for (const ball of this.balls) {
        if (this.phase !== 'playing') return;
        this.moveBall(ball, dt);
      }
      // Destruction resolves first, then a last-ball miss, then a still-open door.
      if (this.phase !== 'playing') return;
      if (this.portal && this.portal !== portal) Object.assign(this.portal, { direction, target });
      if (this.courier && this.courier !== courier) Object.assign(this.courier, { direction, target });
      this.removeMissedBalls();
      if (this.phase !== 'playing') return;
      this.resolvePassages(portal, courier, escaping, delivering);
      if (this.phase !== 'playing') return;
    }
  }

  tick(dt) {
    this.tickEffects(dt);
    this.tickBricks(dt);
    if (this.phase === 'playing') this.moveGhosts(dt);
  }
}

// Keep a single state object and the same overridable methods for every board.
Object.assign(Game.prototype, movement, brickRules, effects, progression, scoring);

if (typeof module !== 'undefined') module.exports = {
  Game, SIZE, RADIUS, PADDLE_Y, BRICK_W, BRICK_H, BRICK_PITCH, DESCENT_LINE, SHIELD_Y, SHARD_RADIUS, SHARD_SPEED,
  BOARDS, EFFECT_OBJECTS, descentReturns, makeBricks, moveBricks
};
