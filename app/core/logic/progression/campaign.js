'use strict';

const PROGRESSION = (() => {
  const { SIZE, RADIUS, PADDLE_Y } = typeof module === 'undefined' ? PHYSICS : require('../physics/motion.js');
  const { makeBricks } = typeof module === 'undefined' ? BRICK_RULES : require('../mechanics/bricks.js');

  return {
    restart(level = 0) {
      this.score = 0;
      this.lives = 3;
      this.startLevel = level;
      this.escaped = false;
      this.load(level, 'start');
    },

    load(level, reason) {
      const board = this.boards[level];
      this.level = level;
      this.bricks = makeBricks(level, this.boards);
      this.ghosts = (board.ghosts ?? []).map(g => ({ ...g, home: g.y, age: 0 }));
      this.setupAbilities(board);
      this.shards = [];
      this.restorePass = new WeakMap();
      this.lastBrick = null;
      this.ready(reason);
    },

    ready(reason) {
      this.phase = 'ready';
      this.reason = reason;
      this.missCause = undefined;
      this.x = SIZE / 2;
      this.balls = [{ x: this.x, y: PADDLE_Y - RADIUS - 2, vx: 0, vy: 0 }];
      this.clearEffects();
    },

    hasNextBoard() {
      return this.level < this.boards.length - 1;
    },

    canGainLife() {
      return this.lives < 5;
    },

    gainLife() {
      if (this.canGainLife()) this.lives++;
    },

    removeMissedBalls() {
      for (let i = this.balls.length - 1; i >= 0; i--) {
        if (this.balls[i].y - RADIUS <= SIZE) continue;
        if (this.balls.length === 1) return this.finish('miss', this.rallyEnd());
        this.balls.splice(i, 1);
      }
    },

    pendingClear(brick, ball) {
      if (this.bricks.some(b => b.hp)) return;
      this.lastBrick = brick;
      if (!this.shards.length) return this.rallyEnd(brick, ball);
    },

    checkShardClear() {
      if (!this.shards.length && this.lastBrick && !this.bricks.some(brick => brick.hp)) {
        this.finish('clear', this.rallyEnd(this.lastBrick));
      }
    },

    finish(reason, from) {
      if (reason === 'miss' && --this.lives === 0) reason = 'loss';
      if (reason === 'clear' && this.level === this.boards.length - 1) reason = 'win';
      if (reason === 'win' || reason === 'loss') {
        this.phase = reason === 'win' ? 'won' : 'lost';
        this.clearEffects();
        this.shards = [];
      } else if (reason === 'miss') {
        this.ready(reason);
      } else {
        if (reason === 'escape') this.escaped = true;
        this.load(this.level + 1, reason);
      }
      this.cue(reason, from);
    }
  };
})();

if (typeof module !== 'undefined') module.exports = PROGRESSION;
