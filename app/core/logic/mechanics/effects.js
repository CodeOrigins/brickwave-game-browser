'use strict';

const EFFECTS = (() => {
  const { SIZE, RADIUS, PADDLE_Y, BRICK_H, clamp } =
    typeof module === 'undefined' ? PHYSICS : require('../physics/motion.js');

  const EXPLOSIVE_CHARGES = 2;
  const GHOST_BOOST_TIME = 2.4;
  const MAGNET_HOLD_TIME = 2.4;
  const DOORS = { portal: 1, courier: -1 };
  const ABILITY_RETURNS = { switchback: 3, sideStep: 2 };
  const POWER_TIME = {
    wide: 12, slow: 10, pierce: 8, laser: 10, magnet: 10, shield: 10, fireball: 8,
    portal: 4, courier: 4, shrink: 8, accelerate: 6
  };
  const WEIGHTS = {
    wide: 18, slow: 14, pierce: 10, multiball: 8, laser: 8, magnet: 8, shield: 7,
    fireball: 5, lightning: 4, life: 2, portal: 1, shrink: 6, accelerate: 5, discharge: 4
  };
  const HAZARDS = new Set(['shrink', 'accelerate', 'discharge']);
  const EFFECT_OBJECTS = {
    wide: 'paddle', shrink: 'paddle', laser: 'paddle', magnet: 'paddle',
    slow: 'ball', accelerate: 'ball', pierce: 'ball', fireball: 'ball', explosive: 'ball',
    multiball: 'ball',
    shield: 'floor', portal: 'passage', courier: 'passage'
  };

  const effects = {
    clearEffects() {
      this.drops = [];
      this.shots = [];
      this.reload = 0;
      this.portal = null;
      this.courier = null;
      this.explosiveCharges = 0;
      this.timers = Object.fromEntries(Object.keys(POWER_TIME).map(key => [key, 0]));
    },

    setupAbilities(board) {
      this.abilities = {};
      if (board.switchback) this.abilities.switchback = ABILITY_RETURNS.switchback;
      if (board.sideStepRow !== undefined) this.abilities.sideStep = 0;
      this.sideOpen = false;
    },

    switchbackBall(ball) {
      return !ball.held && ball.vx && ball.y <= PADDLE_Y - RADIUS;
    },

    useAbility(name) {
      if (this.phase !== 'playing' || this.abilities[name] !== ABILITY_RETURNS[name]) return;
      if (name === 'switchback') {
        const balls = this.balls.filter(this.switchbackBall);
        if (!balls.length) return;
        this.abilities[name] = 0;
        for (const ball of balls) ball.vx *= -1;
        this.cue('flip', balls[0]);
      } else if (name === 'sideStep' && !this.shiftBlocked()) {
        this.abilities[name] = 0;
        const gates = this.bricks.filter(brick => brick.slide);
        for (const gate of gates) gate.x += this.sideOpen ? -gate.slide : gate.slide;
        this.sideOpen = !this.sideOpen;
        this.cue('slide', { x: -gates[0].slide / 2, y: gates[0].y + BRICK_H / 2, open: this.sideOpen });
      }
    },

    canFireLaser() {
      return !!this.timers.laser && !this.reload;
    },

    usePaddle() {
      for (const ball of this.balls) if (ball.held) this.release(ball);
      if (this.canFireLaser()) {
        for (const side of [-1, 1]) {
          this.shots.push({ x: this.x + side * (this.width / 2 - 10), y: PADDLE_Y - 8 });
        }
        this.reload = .22;
        this.cue('laser');
      }
    },

    release(ball) {
      this.aimHeld(ball);
      delete ball.held;
      this.cue('paddle', ball);
    },

    onReturn(ball, offset) {
      for (const name in this.abilities) this.abilities[name] = Math.min(this.abilities[name] + 1, ABILITY_RETURNS[name]);
      if (this.timers.magnet) {
        ball.held = { left: MAGNET_HOLD_TIME, offset, anchor: this.x };
        this.aimHeld(ball);
        this.cue('hold', ball);
      } else {
        this.aim(64 * offset, ball);
        this.cue('paddle', ball);
      }
      if (this.boards[this.level].descending) this.advanceDescent(ball);
    },

    hitGhost(ghost, ball) {
      this.ghosts.splice(this.ghosts.indexOf(ghost), 1);
      ball.boost = GHOST_BOOST_TIME;
      if (ghost.type === 'carrier') this.spawn(ghost.x, ghost.y, this.roll(true));
      this.cue(ghost.type, ghost);
    },

    steerDoor(door, oldX, direction, target) {
      if (!door) return false;
      const toward = (this.x - oldX) * door.side > 0;
      if (door.target !== target || door.direction !== direction) {
        const intent = target === null ? direction : target - (door.target ?? oldX);
        door.armed = toward && intent * door.side > 0;
        Object.assign(door, { target, direction });
      }
      return toward && door.armed && this.atEdge(door.side);
    },

    closeDoor(type) {
      if (!this[type]) return;
      this[type] = null;
      this.timers[type] = 0;
      this.cue(type === 'portal' ? 'close' : 'parcel-late');
    },

    closePassages() {
      for (const type in DOORS) this.closeDoor(type);
    },

    resolvePassages(portal, courier, escaping, delivering) {
      const airborne = (escaping || delivering) && this.balls.some(ball => !ball.held && ball.y <= PADDLE_Y - RADIUS);
      if (airborne && escaping && this.portal === portal && this.atEdge(portal.side)) {
        return this.finish('escape', this.rallyEnd());
      }
      if (airborne && delivering && this.courier === courier && this.atEdge(courier.side)) {
        this.timers.courier = 0;
        this.courier = null;
        const points = this.scoreDelivery();
        this.cue('deliver', { x: this.x, y: PADDLE_Y + 22, type: 'courier', points });
      }
    },

    tickEffects(dt) {
      for (const name in this.timers) this.timers[name] = Math.max(0, this.timers[name] - dt);
      this.reload = Math.max(0, this.reload - dt);
      this.x = clamp(this.x, this.width / 2, SIZE - this.width / 2);
      for (const type in DOORS) {
        const door = this[type];
        if (!door) continue;
        if (!this.timers[type]) this.closeDoor(type);
        else if (this.timers[type] <= 1 && !door.warning) {
          door.warning = true;
          if (type === 'portal') this.cue('warning');
        }
      }
    },

    eligible(type) {
      if (type === 'portal') return this.hasNextBoard();
      if (type === 'life') return this.canGainLife();
      if (type === 'multiball') return this.balls.length < 3;
      return true;
    },

    roll(benefitsOnly = false) {
      const pool = Object.keys(WEIGHTS).filter(type => this.eligible(type) && !(benefitsOnly && HAZARDS.has(type)));
      let draw = this.random() * pool.reduce((sum, type) => sum + WEIGHTS[type], 0);
      for (const type of pool) {
        draw -= WEIGHTS[type];
        if (draw < 0) return type;
      }
      throw new RangeError('Expected a random draw in [0, 1)');
    },

    spawn(x, y, type) {
      if (type === 'portal' && !this.eligible(type)) return;
      this.drops.push({ x, y, type });
    },

    keepOneBall() {
      if (this.balls.length > 1) {
        this.balls = [this.balls.find(b => b.held) ?? this.balls.reduce((a, b) => a.y < b.y ? a : b)];
      }
    },

    endEffect(type) {
      if (type in this.timers) this.timers[type] = 0;
      if (type in DOORS) this[type] = null;
      else if (type === 'laser') {
        this.shots.length = 0;
        this.reload = 0;
      } else if (type === 'magnet') {
        for (const ball of this.balls) if (ball.held) this.release(ball);
      } else if (type === 'multiball') {
        this.keepOneBall();
      } else if (type === 'explosive') {
        this.explosiveCharges = 0;
        for (const ball of this.balls) delete ball.impactBoost;
      }
    },

    replaceEffect(type) {
      const object = EFFECT_OBJECTS[type];
      if (!object) return;
      for (const [other, target] of Object.entries(EFFECT_OBJECTS)) {
        if (other !== type && target === object) this.endEffect(other);
      }
    },

    activateEffect(type) {
      this.replaceEffect(type);
      if (POWER_TIME[type]) this.timers[type] = POWER_TIME[type];
      if (type in DOORS) {
        this[type] = { side: DOORS[type], warning: false, direction: 0, target: null, armed: false };
      } else if (type === 'explosive') {
        this.explosiveCharges = EXPLOSIVE_CHARGES;
      }
      this.x = clamp(this.x, this.width / 2, SIZE - this.width / 2);
    },

    collect(drop) {
      const { type } = drop;
      if (type === 'portal' && !this.eligible(type)) return;
      if (type === 'discharge') {
        this.keepOneBall();
        for (const name of Object.keys(EFFECT_OBJECTS)) if (!HAZARDS.has(name)) this.endEffect(name);
      } else if (type === 'multiball') {
        this.activateEffect(type);
        const source = this.ball;
        const angle = Math.atan2(source.vx, Math.abs(source.vy)) * 180 / Math.PI;
        for (const side of [-1, 1]) {
          if (this.balls.length === 3) break;
          const ball = { x: source.x, y: source.y };
          this.aim(angle * .55 + side * 32, ball);
          this.balls.push(ball);
        }
      } else if (type === 'life') {
        this.gainLife();
      }
      if (type !== 'multiball') this.activateEffect(type);
      this.scorePickup(HAZARDS.has(type));
      this.cue(HAZARDS.has(type) ? 'hazard' : type === 'portal' ? 'open' : 'catch', drop);
      if (type === 'lightning') {
        const hits = [];
        for (let i = 0; i < 4 && this.phase === 'playing'; i++) {
          const targets = this.bricks.filter(b => b.hp);
          if (!targets.length) break;
          const brick = targets[Math.floor(this.random() * targets.length)];
          hits.push(brick);
          this.damage(brick, true);
        }
        if (this.phase === 'playing') this.cue('lightning', { hits });
      }
    }
  };

  return {
    EXPLOSIVE_CHARGES, GHOST_BOOST_TIME, MAGNET_HOLD_TIME, ABILITY_RETURNS, POWER_TIME, WEIGHTS,
    HAZARDS, EFFECT_OBJECTS, effects
  };
})();

if (typeof module !== 'undefined') module.exports = EFFECTS;
