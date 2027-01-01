const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Game, BOARDS, PADDLE_Y, RADIUS } = require('../../app/core/logic/engine/game.js');
const experiments = require('../../app/develop/lab/games.js');

function serve(id, mode = 'relaxed') {
  const events = [];
  const board = experiments.find(b => b.id === id);
  const game = new board.rules(name => events.push(name), board);
  game.mode = mode;
  game.action();
  return { game, events };
}

function incoming(game, offset = 0) {
  Object.assign(game.ball, { x: game.x + offset, y: PADDLE_Y - RADIUS - .25, vx: 0, vy: game.speed });
  game.advance(.002);
}

test('timed power drills require the catch and restore only after expiry on a successful return', () => {
  for (const [id, duration] of Object.entries({ wide: 12, slow: 10, laser: 10, magnet: 10, shield: 10, pierce: 8, fireball: 8 })) {
    const { game, events } = serve(id);
    game.advance(.3);
    assert.ok(game.timers[id] < duration && game.timers[id] > duration - .1, id);
    const active = game.timers[id];
    incoming(game);
    assert.ok(game.timers[id] < active, id);
    if (game.ball.held) game.action();
    for (let i = 0; i < 2; i++) {
      Object.assign(game.ball, { y: 420, vx: 0, vy: 0 });
      game.advance(duration + .01);
      assert.equal(game.timers[id], 0, id);
      incoming(game, 72);
      assert.equal(game.timers[id], 0, `miss should not restore ${id}`);
      incoming(game);
      assert.equal(game.timers[id], duration, id);
      assert.ok(game.ball.vy < 0 && game.phase === 'playing');
    }
    assert.deepEqual([game.score, events.filter(e => e === 'catch').length], [100, 1]);
    game.restart();
    game.action();
    game.advance(.9, 1);
    incoming(game);
    assert.equal(game.timers[id], 0, `missed opening after reset: ${id}`);
  }
});

test('the portal closes on its own return and reopens on the next, never on the landing board', () => {
  const { game } = serve('portal');
  game.advance(.3);
  assert.ok(game.portal);
  incoming(game);
  assert.equal(game.portal, null);
  incoming(game);
  assert.equal(game.timers.portal, 4);
  assert.equal(game.score, 100);
  game.advance(.5, 1);
  assert.equal(game.reason, 'escape');
  game.action();
  incoming(game);
  assert.equal(game.portal, null);
});

test('Lab replay never renews another pickup, scoring parcel, penalty, instant effect or campaign power', () => {
  for (const id of ['shrink', 'accelerate', 'discharge', 'courier', 'life', 'mystery', 'wide']) {
    const { game, events } = serve(id);
    game.advance(.6);
    game.collect({ type: 'slow' });
    Object.assign(game.ball, { y: 420, vx: 0, vy: 0 });
    game.advance(13);
    const before = [game.lives, game.score, events.length];
    incoming(game);
    assert.deepEqual(Object.keys(game.timers).filter(key => game.timers[key]), id === 'wide' ? ['wide'] : []);
    assert.deepEqual([game.lives, game.score, events.length], [before[0], before[1], before[2] + 1]);
  }
  const campaign = new Game(() => {}, () => .5);
  campaign.action();
  campaign.collect({ type: 'fireball' });
  campaign.collect({ type: 'explosive' });
  const brick = campaign.bricks.find(b => b.hp === 2);
  for (let i = 0; i < 2; i++) {
    Object.assign(campaign.ball, { x: brick.x + 24, y: brick.y + 32, vx: 0, vy: -campaign.speed });
    campaign.hitBricks();
  }
  Object.assign(campaign.ball, { x: 320, y: 420, vx: 0, vy: 0 });
  campaign.advance(9);
  incoming(campaign);
  assert.deepEqual([campaign.explosiveCharges, campaign.timers.fireball, campaign.ball.vy], [0, 0, -campaign.speed]);
});

test('a replaced Lab effect cannot replay after the replacement expires; a new catch rearms the drill', () => {
  for (const mode of ['relaxed', 'arcade']) for (const [id, replacement] of [
    ['wide', 'shrink'], ['explosive', 'fireball'], ['fireball', 'explosive'], ['portal', 'courier'], ['laser', 'discharge']
  ]) {
    const { game } = serve(id, mode);
    const remaining = () => id === 'explosive' ? game.explosiveCharges : game.timers[id];
    game.advance(.3);
    assert.ok(remaining());
    game.collect({ type: replacement });
    assert.equal(remaining(), 0);
    Object.assign(game.ball, { y: 420, vx: 0, vy: 0 });
    game.advance(13);
    incoming(game);
    assert.equal(remaining(), 0, `${mode}: ${id} replaced by ${replacement}`);
    game.collect({ type: id });
    assert.ok(remaining());
    if (id === 'explosive') game.explosiveCharges = 0;
    else game.timers[id] = 0;
    incoming(game);
    assert.ok(remaining());
  }
});

test('one flip changes the first target, preserves speed and recharges only on a return', () => {
  const { game, events } = serve('switchback');
  const plain = serve('switchback');
  plain.game.advance(1.6);
  assert.equal(plain.game.score, 0);
  assert.deepEqual(plain.events, ['launch', 'wall']);
  game.advance(.72);
  const before = { ...game.ball };
  game.useAbility('switchback');
  game.useAbility('switchback');
  assert.deepEqual(game.ball, { ...before, vx: -before.vx });
  game.advance(.88);
  assert.equal(game.score, 400);
  assert.equal(game.abilities.switchback, 0);
  for (let i = 0; i < 3; i++) {
    Object.assign(game.ball, { x: game.x + 30, y: PADDLE_Y - RADIUS - 1, vx: 0, vy: game.speed });
    game.advance(.016);
    assert.equal(game.abilities.switchback, i + 1);
  }
  game.useAbility('switchback');
  assert.equal(events.filter(e => e === 'flip').length, 2);
});

test('a pinned catch fires from the live paddle, not the incoming lane', () => {
  const { game, events } = serve('relay', 'arcade');
  game.advance(.3, 0, 584);
  game.action();
  game.advance(.5, 0, 56);
  game.action();
  assert.equal(game.pad.x, 584);
  game.advance(1.1);
  assert.deepEqual(events, ['launch', 'pin', 'brick', 'relay']);
  assert.equal(game.pad, null);
  assert.deepEqual([game.ball.x, game.ball.vx, game.ball.vy], [56, 0, -game.speed]);
  game.advance(1);
  assert.equal(game.score, 500);
});

test('missing the pin still allows an aimed catch but cannot recall a lost ball', () => {
  const { game, events } = serve('relay');
  game.action();
  game.advance(2.55, 0, 584);
  assert.equal(events.at(-1), 'paddle');
  assert.equal(game.pad, null);
  assert.ok(game.ball.vx < 0 && game.ball.vy < 0);
  const lost = serve('relay');
  lost.game.advance(2.6);
  assert.ok(lost.game.ball.y > PADDLE_Y - RADIUS);
  lost.game.action();
  lost.game.advance(.25);
  assert.deepEqual(lost.events, ['launch', 'brick', 'miss']);
});

test('Lab misses and resets restore the whole drill without spending a campaign draw or life', () => {
  const campaign = new Game(() => {}, () => assert.fail('unexpected draw'));
  const original = JSON.stringify(campaign);
  for (const trial of experiments) {
    const game = new trial.rules(() => {}, trial);
    const fresh = JSON.stringify(game);
    for (let i = 0; i < 6; i++) {
      game.action();
      Object.assign(game.ball, { y: 647, vy: game.speed });
      game.advance(.02);
      assert.equal(game.reason, 'miss');
      assert.equal(game.score, 0);
      assert.equal(game.lives, 3);
      assert.equal(game.eligible('portal'), trial.id === 'portal');
    }
    game.restart();
    assert.equal(JSON.stringify(game), fresh);
  }
  assert.equal(JSON.stringify(campaign), original);
  assert.equal(BOARDS.length, 3);
});

test('Courier goes left before the first return; steering right or waiting does not deliver', () => {
  const early = serve('courier', 'arcade');
  const late = serve('courier', 'arcade');
  for (const { game } of [early, late]) {
    game.advance(.26);
    assert.ok(game.courier);
  }
  early.game.advance(.25, 0, 56 + Number.EPSILON);
  late.game.advance(1.5, 0, 584);
  late.game.advance(.25, 0, 56);
  assert.equal(early.game.score, 500);
  assert.ok(!early.game.courier && early.game.phase === 'playing');
  assert.equal(early.events.filter(name => name === 'deliver').length, 1);
  assert.ok(!late.events.includes('deliver') && late.events.includes('parcel-late'));
});

test('a Lab shard rebuilds its source without repaying the same damage', () => {
  const { game, events } = serve('backfill');
  const brick = game.bricks.find(b => b.type === 'backfill');
  for (let i = 0; i < 3; i++) {
    game.damage(brick);
    assert.ok(!game.bricks.includes(brick));
    Object.assign(game.shards[0], { x: game.x, y: 569.9, vx: 0 });
    game.advance(.01);
    assert.ok(game.bricks.includes(brick));
  }
  assert.equal(game.score, 100);
  assert.equal(game.shards.length, 0);
  assert.equal(events.filter(name => name === 'rebuild').length, 3);
});

test('a cut in a wire stops the fuse before the next intact section', () => {
  const { game } = serve('fuse');
  const arrow = game.bricks.find(b => b.fuse === -1);
  const row = game.bricks.filter(b => b.row === arrow.row);
  game.damage(row[2]);
  game.damage(arrow);
  assert.deepEqual(game.bricks.filter(b => b.row === arrow.row), row.slice(0, 2));
});

test('the Explosive drill catches and spends a regular power-up, not a manual action', () => {
  const { game, events } = serve('explosive');
  game.advance(.26);
  assert.equal(game.explosiveCharges, 2);
  game.action();
  assert.equal(game.explosiveCharges, 2);
  game.advance(1.1);
  assert.equal(game.explosiveCharges, 1);
  assert.equal(events.filter(e => e === 'impact-blast').length, 1);
  assert.ok(game.bricks.some(brick => brick.type === 'reinforced' && brick.hp === 2));
  incoming(game);
  assert.equal(game.explosiveCharges, 1);
  const brick = game.bricks.find(b => b.type === 'reinforced' && b.hp === 2);
  Object.assign(game.ball, { x: brick.x + 24, y: brick.y + 32, vx: 0, vy: -game.speed });
  game.hitBricks();
  assert.equal(game.explosiveCharges, 0);
  const points = game.score;
  incoming(game);
  assert.deepEqual([game.explosiveCharges, game.score], [2, points]);
  assert.equal(events.filter(e => e === 'catch').length, 1);
});

test('Cash Out pays once above the line, not on a last-second miss', () => {
  const early = serve('cash');
  const late = serve('cash');
  early.game.advance(1.4);
  early.game.action();
  early.game.action();
  late.game.advance(2.2);
  late.game.action();
  for (const { game } of [early, late]) game.advance(2);
  assert.equal(early.game.lastScore, 200);
  assert.equal(late.game.lastScore, 100);
  assert.deepEqual(late.events, ['launch', 'brick', 'miss']);
});
