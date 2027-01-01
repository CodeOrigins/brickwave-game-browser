'use strict';

const BRICK_RULES = (() => {
  const {
    SIZE, BRICK_W, BRICK_H, BRICK_TOP, BRICK_PITCH, DESCENT_LINE, SHUTTER_PITCH, SHUTTER_SEAM,
    MAX_BRICK_SPEED, CONTACT_EPSILON
  } = typeof module === 'undefined' ? PHYSICS : require('../physics/motion.js');
  const BOARDS = typeof module === 'undefined' ? CAMPAIGN_BOARDS : require('../../content/levels/campaign.js');

  const EXPLOSIVE_TIME = .95;
  const BURN_FIRST_HIT = 2;
  const BURN_FINAL_DELAY = 3;
  const BURN_DURATION = BURN_FIRST_HIT + BURN_FINAL_DELAY;
  const REPAIR_TIME = 7;
  const FIXED = {
    w: 'wide', s: 'slow', p: 'pierce', b: 'multiball', l: 'laser', m: 'magnet',
    h: 'shield', f: 'fireball', c: 'courier', e: 'explosive'
  };
  const TYPES = {
    '2': 'armored', '3': 'reinforced', X: 'indestructible', '*': 'explosive',
    R: 'regenerating', T: 'teleporter', '?': 'mystery', B: 'backfill', Q: 'backfill', D: 'indestructible'
  };

  function hasArmor(brick) {
    return brick.type === 'armored' && brick.hp === 2;
  }

  function descentReturns(brick) {
    return (DESCENT_LINE - BRICK_H - brick.y) / BRICK_PITCH;
  }

  function makeBricks(level, boards = BOARDS) {
    const board = boards[level];
    const shutter = board.rows[board.sideStepRow];
    if (board.sideStepRow !== undefined && (shutter?.length !== 11 || !/^D{1,2}X+$/.test(shutter))) {
      throw new Error(`Invalid left shutter on ${board.id ?? board.name}`);
    }
    const slide = shutter ? -SHUTTER_PITCH * (shutter.lastIndexOf('D') + 1) : 0;
    const bricks = [];
    let gates = 0;
    board.rows.forEach((row, r) => {
      [...row].forEach((cell, c) => {
        if (cell === '.') return;
        const type = TYPES[cell] ?? 'ordinary';
        const hp = cell === 'Q' ? 3 :
          { armored: 2, reinforced: 3, regenerating: 2, indestructible: 0, teleporter: 0 }[type] ?? 1;
        const onShutter = r === board.sideStepRow;
        const x = onShutter ? c * SHUTTER_PITCH : 26 + c * 54, y = BRICK_TOP + r * BRICK_PITCH;
        const brick = { x, y, row: r, col: c, type, hp, power: FIXED[cell] };
        if (cell === '<' || cell === '>') brick.fuse = cell === '<' ? -1 : 1;
        if (type === 'backfill') brick.fullHp = brick.bestHp = hp;
        if (onShutter) brick.shutter = true;
        if (onShutter && cell === 'D') brick.slide = slide;
        if (type === 'teleporter') brick.pair = Math.floor(gates++ / 2);
        bricks.push(brick);
      });
    });
    if (gates % 2) throw new Error(`Unpaired teleporter on ${board.id ?? board.name}`);
    for (const { row, col, axis, speed } of board.motion ?? []) {
      const brick = bricks.find(b => b.row === row && b.col === col);
      const min = axis === 'x' ? 0 : bricks[0]?.y;
      const max = axis === 'x' ? SIZE - BRICK_W : Math.min(bricks.at(-1)?.y, SIZE / 2 - BRICK_H);
      if (!brick || brick.motion || !['x', 'y'].includes(axis) || brick[axis] < min || brick[axis] > max ||
          !Number.isFinite(speed) || !speed || Math.abs(speed) > MAX_BRICK_SPEED) {
        throw new Error(`Invalid brick motion on ${board.id ?? board.name} at ${row},${col}`);
      }
      brick.motion = { axis, min, max, speed };
      brick[`v${axis}`] = speed;
    }
    for (const { row, col } of board.descending ?? []) {
      const brick = bricks.find(b => b.row === row && b.col === col);
      if (!brick?.hp || brick.descentHome !== undefined || brick.motion || brick.shutter ||
          brick.fuse || brick.type === 'backfill' || descentReturns(brick) <= 0) {
        throw new Error(`Invalid descending brick on ${board.id ?? board.name} at ${row},${col}`);
      }
      brick.descentHome = brick.y;
    }
    // Reserve the full fall path at load, including the ranges of other movers.
    for (const brick of bricks) {
      if (brick.descentHome === undefined) continue;
      const blocked = bricks.some(b => {
        if (b.descentHome !== undefined) return false;
        const endX = b.x + (b.slide ?? 0), seam = b.shutter ? SHUTTER_SEAM : 0;
        const left = (b.motion?.axis === 'x' ? b.motion.min : Math.min(b.x, endX)) - seam;
        const right = (b.motion?.axis === 'x' ? b.motion.max : Math.max(b.x, endX)) + BRICK_W + seam;
        const top = b.motion?.axis === 'y' ? b.motion.min : b.y;
        const bottom = (b.motion?.axis === 'y' ? b.motion.max : b.y) + BRICK_H;
        return left < brick.x + BRICK_W && right > brick.x && top < DESCENT_LINE && bottom > brick.y;
      });
      if (blocked) throw new Error(`Blocked descent lane on ${board.id ?? board.name} at ${brick.row},${brick.col}`);
    }
    return bricks;
  }

  const brickRules = {
    movingFaces() {
      // A pending rebuild owns its old footprint, but is not yet a ball target.
      if (!this.shards.length) return this.bricks;
      const reserved = [...new Set(this.shards.map(shard => shard.brick))]
        .filter(brick => !this.bricks.includes(brick));
      return reserved.length ? [...this.bricks, ...reserved.map(({ x, y }) => ({ x, y }))] : this.bricks;
    },

    tickBricks(dt) {
      let due;
      for (const brick of this.bricks) {
        if (brick.repair && (brick.repair -= dt) <= 0) {
          brick.repair = 0;
          brick.hp = 2;
          this.cue('repair', brick);
        }
        const burn = brick.burn;
        if (burn && (burn.left -= dt) <= CONTACT_EPSILON) {
          if (burn.final) delete brick.burn;
          else {
            burn.left += BURN_FINAL_DELAY;
            burn.final = true;
          }
          (due ??= []).push(brick);
        }
      }
      // Damage can remove several bricks or finish the board. Don't mutate the timer iteration.
      if (due) for (const brick of due) {
        this.damage(brick);
        if (this.phase !== 'playing') return;
      }
    },

    rebuild(brick) {
      if (!this.bricks.includes(brick)) {
        this.bricks.push(brick);
        this.passOverlappingBalls(brick);
      }
      brick.hp = brick.fullHp;
      this.cue('rebuild', brick);
    },

    advanceDescent(ball) {
      const formation = this.bricks.filter(b => b.descentHome !== undefined);
      if (!formation.length) return;
      for (const brick of formation) {
        brick.y += BRICK_PITCH;
        this.passOverlappingBalls(brick);
      }
      this.cue('descend');
      if (!formation.some(brick => descentReturns(brick) === 0)) return;

      const from = this.rallyEnd(undefined, ball);
      from.cause = 'descent';
      from.bricks = from.bricks.map(b => b.descentHome === undefined ? b : { ...b });
      for (const brick of formation) brick.y = brick.descentHome;
      this.finish('miss', from);
      this.missCause = from.cause;
    },

    canPierce(brick) {
      return this.timers.pierce > 0 && brick.hp === 1;
    },

    strikeBrick(brick, ball) {
      const explosive = brick.hp && this.explosiveCharges > 0;
      const fire = this.timers.fireball > 0;
      if (!brick.hp || (fire && brick.burn)) return this.cue('wall', { x: ball.x, y: ball.y, obstacle: brick });
      if (fire) {
        brick.burn = { left: BURN_FIRST_HIT, final: false };
        return this.cue('fire-burst', { x: brick.x + BRICK_W / 2, y: brick.y + BRICK_H / 2, hits: [brick] });
      }
      if (explosive) {
        this.explosiveCharges--;
        ball.impactBoost = EXPLOSIVE_TIME;
      }
      this.damage(brick, false, explosive ? 'impact-blast' : null, ball);
    },

    neighbours(brick) {
      return this.bricks.filter(other => other !== brick && other.hp &&
        Math.abs(other.x - brick.x) <= 60 && Math.abs(other.y - brick.y) <= 40);
    },

    damage(brick, destroy = false, splash = null, ball = this.ball) {
      if (!brick.hp || !this.bricks.includes(brick)) return;
      const hit = new Set();
      const reactions = [];
      let ending;
      const strike = (target, all, reactNow) => {
        const index = this.bricks.indexOf(target);
        if (index < 0 || !target.hp || hit.has(target)) return;
        hit.add(target);
        const struck = target.hp > 1 && all ? { ...target } : target;
        const backfill = target.type === 'backfill';
        if (backfill) {
          const drift = Math.sign(ball.vx) || (target.col < 5 ? -1 : 1);
          this.shards.push({ x: target.x + BRICK_W / 2, y: target.y + BRICK_H, vx: -drift * 90, brick: target });
        }
        while (target.hp > 1) {
          this.scoreLayer(target);
          target.hp--;
          if (backfill) target.bestHp = Math.min(target.bestHp, target.hp);
          if (target.type === 'regenerating') target.repair = REPAIR_TIME;
          if (!all) return this.cue('armor', target);
        }
        this.bricks.splice(index, 1);
        delete target.burn;
        const firstBreak = !backfill || target.bestHp > 0;
        this.scoreBreak(firstBreak);
        if (backfill) target.bestHp = 0;
        this.cue('brick', target);
        ending = this.pendingClear(struck, ball);
        if (firstBreak) {
          const power = target.power ?? (target.type === 'mystery' || this.random() < .1 ? this.roll() : null);
          if (power) this.spawn(target.x + BRICK_W / 2, target.y + BRICK_H / 2, power);
        }
        if (target.fuse || target.type === 'explosive') {
          if (reactNow) react(target);
          else reactions.push(target);
        }
      };
      const react = target => {
        if (!this.bricks.some(b => b.hp)) return;
        this.cue(target.fuse ? 'fuse' : 'blast', target);
        if (target.fuse) {
          for (let col = target.col + target.fuse;; col += target.fuse) {
            const next = this.bricks.find(b => b.row === target.row && b.col === col && b.hp) ??
              [...hit].find(b => b.row === target.row && b.col === col);
            if (!next) break;
            strike(next, false, true);
          }
        } else {
          for (const next of this.neighbours(target)) strike(next, true, true);
        }
      };
      strike(brick, destroy, !splash);
      if (splash) {
        const hits = this.neighbours(brick);
        this.cue(splash, { x: brick.x + BRICK_W / 2, y: brick.y + BRICK_H / 2, hits: [brick, ...hits] });
        for (const next of hits) strike(next, false, false);
        // A brick chain keeps its own strength, but cannot damage a tile twice in this impact.
        for (const target of reactions) react(target);
      }
      if (ending) this.finish('clear', ending);
    }
  };

  return {
    BOARDS, EXPLOSIVE_TIME, BURN_FIRST_HIT, BURN_FINAL_DELAY, BURN_DURATION, REPAIR_TIME,
    hasArmor, descentReturns, makeBricks, brickRules
  };
})();

if (typeof module !== 'undefined') module.exports = BRICK_RULES;
