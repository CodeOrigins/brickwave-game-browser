import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { BRICK_H, BRICK_W, BRICK_PITCH, PADDLE_Y, RADIUS, SHARD_RADIUS, SHARD_SPEED, SIZE } from '../../app/core/logic/engine/game.js';
import { landing, targetFor } from './pilot.mjs';

function observe() {
  const log = window.drillLog = { events: [], draws: [] };
  const { cue, random } = game;
  game.cue = (name, item) => {
    const { x, y, row, col, hp, type, hits, points } = item ?? {};
    log.events.push({ name, x, y, row, col, hp, type, points, hits: hits?.length,
      vx: game.ball.vx, vy: game.ball.vy, score: game.score });
    cue(name, item);
  };
  game.random = () => {
    const value = random();
    log.draws.push(value);
    return value;
  };
}

function snapshot() {
  const { x, width, speed, phase, reason, missCause, level, lives, score, lastScore, ball, balls, bricks, drops, shards, timers,
    ghosts, portal, courier, escaped, abilities, sideOpen, explosiveCharges, shots, reload, pot, drilled, pad, lift } = game;
  return { id: game.boards[0].id, x, width, speed, phase, reason, missCause, level, lives, score, lastScore, ball, balls, bricks, drops,
    shards, timers, ghosts, portal, courier, escaped, abilities, sideOpen, explosiveCharges, shots, reload, pot,
    drilled, pad, lift, collapsed: document.querySelector('#lab-panel').hidden, ...drillLog };
}

export async function runDrill(browser, id, { frame = () => wait(18), trace, onStage } = {}) {
  const { evaluate, press, rect, moveMouse } = browser;
  const field = await rect('#board');
  await evaluate(`(${observe})()`);
  const read = () => evaluate(`(${snapshot})()`);
  const start = await read();
  assert.equal(start.id, id);
  const stages = {};
  let goal;
  const input = async command => {
    if (typeof command === 'number') {
      command = Math.round(command);
      if (goal === command) return;
      goal = command;
      await moveMouse(field.x + command / 640 * field.width, field.y + field.height * .76);
    } else await press(command);
    trace?.push({ command });
  };
  const event = (s, name, type) => s.events.some(e => e.name === name && (type === undefined || type === e.type));
  const defend = async (s, offset = 0) => {
    if (s.ball.vy <= 0 || s.ball.y < 274 || s.ball.y >= PADDLE_Y - RADIUS) return;
    // Center returns can keep missing the last layer after the first blast opens a lane.
    if (id === 'explosive') {
      const aim = targetFor(s);
      if (aim !== null) await input(aim);
      return;
    }
    const land = landing(s.ball);
    await input(land + (land > 320 ? -offset : offset));
  };
  async function until(label, accept, steer, phase = 'playing') {
    for (let i = 0; i < 560; i++) {
      await frame();
      const s = await read();
      trace?.push(s);
      assert.ok(s.collapsed, `${id}: panel reopened during ${label}`);
      if (accept(s)) {
        stages[label] = s;
        if (onStage) await onStage(label);
        return s;
      }
      if (s.phase !== phase) throw new Error(`${id} / ${label}: ${s.phase} (${s.reason}), ${s.events.map(e => e.name)}`);
      if (steer) await steer(s);
    }
    throw new Error(`${id} / ${label} timed out`);
  }
  await input('Space');
  const catchPower = type => until('pickup', s => event(s, 'catch', type));
  const chip = hp => s => s.bricks.some(b => b.row === 4 && b.col === 7 && b.hp === hp) && s.ball.vy > 0;
  const returns = s => s.events.filter(e => e.name === 'paddle').length;
  async function replay(full) {
    const remaining = s => id === 'explosive' ? s.explosiveCharges : s.timers[id];
    for (let cycle = 1; cycle <= 2; cycle++) {
      const spent = await until(`spent-${cycle}`, s => !remaining(s), defend);
      const next = await until(`restored-${cycle}`, s => returns(s) > returns(spent), defend);
      assert.equal(returns(next), returns(spent) + 1);
      assert.ok(next.collapsed && spent.collapsed && next.phase === 'playing' && next.ball.vy < 0);
      assert.ok(remaining(next) > full - .11 && remaining(next) <= full, `${id}: not restored on return ${cycle}`);
      assert.equal(next.events.filter(e => e.name === 'catch').length, 1);
    }
  }
  switch (id) {
    case 'wide':
      await until('widened', s => s.width === 164 && s.timers.wide > 0);
      break;
    case 'slow':
      await until('slowed', s => s.timers.slow > 0);
      break;
    case 'pierce':
      await catchPower(id);
      await until('armor reflected', s => chip(1)(s) && event(s, 'armor') && !event(s, 'brick'));
      await until('through both rows', s => s.events.filter(e => e.name === 'brick' && e.vy < 0).length === 2,
        s => defend(s, -17));
      break;
    case 'multiball':
      await until('split', s => s.balls.length === 3 && new Set(s.balls.map(b => b.vx)).size === 3);
      break;
    case 'laser':
      await catchPower(id);
      await input('Space');
      await until('shots hit', s => event(s, 'laser') && event(s, 'brick'));
      break;
    case 'magnet':
      await until('held', s => s.ball.held, defend);
      await input(Math.max(40, goal - 35));
      await until('aimed', s => s.ball.held && Math.abs(s.ball.held.anchor - s.x) > 22);
      await input('Space');
      await until('released', s => !s.ball.held && s.ball.vy < 0 && event(s, 'paddle'));
      break;
    case 'shield':
      await until('floor saved the return', s => event(s, 'shield') && s.ball.vy < 0);
      break;
    case 'fireball': {
      await catchPower(id);
      const target = s => s.bricks.find(b => b.row === 4 && b.col === 7);
      const intact = s => s.bricks.some(b => b.col === 6 && b.hp === 2 && !b.burn) &&
        s.bricks.some(b => b.col === 8 && b.hp === 1 && !b.burn);
      await until('ignited', s => event(s, 'fire-burst') && s.timers.fireball && chip(3)(s) &&
        target(s).burn && intact(s) && s.score === 100);
      const active = await until('active-return', s => returns(s) === 1, defend);
      assert.ok(active.collapsed && active.timers.fireball > 0 && active.timers.fireball < 7);
      await until('first-burn', s => target(s)?.hp === 2 && target(s).burn && intact(s), defend);
      await until('burn-ended', s => target(s)?.hp === 1 && !target(s).burn && intact(s), defend);
      await replay(8);
      break;
    }
    case 'explosive':
      await catchPower(id);
      await until('chipped and rebounded', s => event(s, 'impact-blast') && chip(2)(s) &&
        s.bricks.some(b => b.col === 6 && b.hp === 1) && s.bricks.some(b => b.col === 9 && b.hp === 3) &&
        s.explosiveCharges === 1 && s.ball.impactBoost > 0);
      await until('active-return', s => s.collapsed && returns(s) === 1 && s.explosiveCharges === 1, defend);
      await replay(2);
      break;
    case 'lightning':
      await until('four strikes', s => s.events.some(e => e.name === 'lightning' && e.hits === 4));
      break;
    case 'life':
      await until('extra life', s => s.lives === 4 && event(s, 'catch', id));
      break;
    case 'portal': {
      await until('right exit open', s => s.portal?.side === 1 && s.level === 0);
      await input(640);
      await until('escaped', s => s.phase === 'ready' && s.level === 1 && s.escaped && s.lives === 3 && s.score === 100);
      await input('Space');
      await until('launched next board', s => s.phase === 'playing' && s.level === 1);
      break;
    }
    case 'courier':
      await until('carrying', s => s.courier?.side === -1);
      await input(0);
      await until('delivered left', s => s.level === 0 && !s.courier && event(s, 'deliver') && s.score === 500);
      await until('defended the return', s => event(s, 'paddle'), defend);
      break;
    case 'shrink':
      await until('narrowed', s => s.width === 76 && event(s, 'hazard', id));
      break;
    case 'accelerate':
      await until('accelerated', s => s.timers.accelerate > 0 && event(s, 'hazard', id));
      break;
    case 'discharge':
      await catchPower('wide');
      await until('removed Wide', s => s.width === 112 && !s.timers.wide && event(s, 'hazard', id));
      break;
    case 'ordinary':
      await until('one hit clear', s => s.phase === 'ready' && s.reason === 'clear' && s.lastScore === 100);
      await input('Space');
      await until('repeat', s => s.phase === 'playing' && s.score === 0);
      break;
    case 'descending': {
      const marked = s => s.bricks.find(b => b.descentHome !== undefined);
      const home = marked(start).y;
      const steps = s => s.events.filter(e => e.name === 'descend').length;
      await until('center-clear', s => s.phase === 'ready' && s.reason === 'clear' &&
        s.lastScore === 100 && steps(s) === 0);
      for (let attempt = 0; attempt < 2; attempt++) {
        goal = undefined;
        await input(8);
        await until(`left-edge-${attempt}`, s => s.x === s.width / 2, undefined, 'ready');
        await input('Space');
        for (let i = 1; i <= 2; i++) {
          await until(`descent-${attempt}-${i}`, s => steps(s) === attempt * 3 + i &&
            marked(s).y === home + i * BRICK_PITCH, defend);
        }
        await until(`breach-${attempt}`, s => s.phase === 'ready' && s.missCause === 'descent' &&
          steps(s) === (attempt + 1) * 3 && s.lives === 3 && s.lastScore === 0 && marked(s).y === home, defend);
      }
      break;
    }
    case 'armored':
    case 'reinforced':
      await until('layer lost', s => chip(id === 'armored' ? 1 : 2)(s) && event(s, 'armor'));
      break;
    case 'indestructible':
    case 'moving-barrier':
      await until('solid rebound', s => s.ball.vy > 0 && event(s, 'wall') &&
        s.bricks.some(b => b.type === 'indestructible' && (id === 'indestructible' || b.x !== 458)));
      break;
    case 'explosive-brick':
      await until('brick chain', s => s.events.filter(e => e.name === 'blast').length === 2 &&
        !s.events.some(e => e.name === 'impact-blast') && !s.bricks.some(b => b.row === 4));
      break;
    case 'regenerating':
      await until('layer chipped', s => chip(1)(s));
      await until('layer grew back', s => event(s, 'repair') && s.bricks.some(b => b.type === 'regenerating' && b.hp === 2),
        defend);
      break;
    case 'teleporter':
    case 'moving-teleporters':
      await until('warped across', s => s.ball.x < 320 && event(s, 'warp') &&
        (id === 'teleporter' || s.bricks.some(b => b.type === 'teleporter' && b.x !== 134 && b.x !== 458)));
      break;
    case 'mystery':
      await until('guaranteed drop', s => s.drops.length > 0 && event(s, 'brick') && s.draws.length === 1);
      break;
    case 'fuse':
      await until('wire burned left', s => event(s, 'fuse') && s.events.filter(e => e.name === 'brick').length === 7);
      break;
    case 'backfill':
    case 'backfill-multi': {
      const count = (s, name) => s.events.filter(e => e.name === name).length;
      const multi = id === 'backfill-multi';
      const repairs = multi ? 2 : 1;
      for (let i = 1; i <= repairs; i++) {
        const { shards: [shard] } = await until(`shard ${i} falling`, s => s.shards.length);
        const seconds = (PADDLE_Y - SHARD_RADIUS - shard.y) / SHARD_SPEED;
        const x = Math.min(SIZE - SHARD_RADIUS, Math.max(SHARD_RADIUS, shard.x + seconds * shard.vx));
        await until(`defended before catch ${i}`, s => count(s, 'paddle') === i, async s => {
          if (i === repairs) return defend(s);
          if (s.ball.vy <= 0 || s.ball.y >= PADDLE_Y - RADIUS) return;
          const land = landing(s.ball), { x, y } = shard.brick;
          const angle = Math.atan2(x + BRICK_W / 2 - land, PADDLE_Y - y - BRICK_H - 2 * RADIUS);
          await input(land - angle / (64 * Math.PI / 180) * s.width / 2);
        });
        await input(x);
        await until(`source fully rebuilt (${i})`, s => count(s, 'rebuild') === i && !s.shards.length &&
          s.bricks.some(b => b.type === 'backfill' && b.hp === b.fullHp) && s.score === (multi ? 50 : 100));
      }
      break;
    }
    case 'horizontal':
    case 'vertical': {
      const axis = id === 'horizontal' ? 'x' : 'y';
      const b = start.bricks.find(brick => brick.motion);
      await until('travel', s => s.bricks.some(brick => brick.motion && Math.abs(brick[axis] - b[axis]) > 20));
      break;
    }
    case 'expanding':
      await until('crossed old travel limit', s => s.bricks.find(b => b.motion).x > 358 && event(s, 'brick'));
      break;
    case 'drifter':
    case 'carrier':
      await until('deflected and accelerated', s => event(s, id) && !s.ghosts.length && s.ball.vy > 0 &&
        s.ball.boost > 0 && s.drops.length === (id === 'carrier' ? 1 : 0));
      break;
    case 'switchback': {
      const before = await until('rising', s => s.ball.y < 430);
      await input('KeyX');
      await until('reversed', s => event(s, 'flip') && !s.abilities.switchback && s.ball.vx === -before.ball.vx);
      break;
    }
    case 'step':
      await until('two returns from a closed shutter', s => s.abilities.sideStep === 2, defend);
      await input('KeyC');
      await until('shutter opened', s => s.sideOpen && !s.abilities.sideStep && event(s, 'slide'));
      break;
    case 'relay':
      await input(640);
      await until('at pin position', s => s.x > 583);
      await input('Space');
      await input(0);
      await until('relayed to new paddle', s => event(s, 'relay') && !s.pad && s.ball.vx === 0 && s.ball.x < 60);
      break;
    case 'spotter':
      await input(428);
      await until('ghost lifted the ball', s => event(s, 'lift') && !s.lift && s.ball.vx === 0);
      break;
    case 'bullseye':
      await input(552);
      await until('center drilled column', s => s.drilled === 3);
      break;
    case 'cash':
      await until('bonus at risk', s => s.pot === 100 && s.ball.y <= 400);
      await input('Space');
      await until('bonus banked', s => event(s, 'bank') && !s.pot && s.score === 200);
      break;
    default:
      throw new RangeError(`No play recipe for ${id}`);
  }
  return stages;
}
