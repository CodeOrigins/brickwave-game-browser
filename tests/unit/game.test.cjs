const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Game, RADIUS, PADDLE_Y, BRICK_H, SHIELD_Y, BOARDS, makeBricks } = require('../../app/core/logic/engine/game.js');

function rally(mode, cues) {
  const game = new Game(name => cues.push(name));
  game.mode = mode;
  game.action();
  return game;
}

for (const mode of ['relaxed', 'arcade']) {
  test(`${mode}: left, center and right returns stay aimed across a delayed frame`, () => {
    for (const offset of [-1, 0, 1]) {
      const cues = [];
      const game = rally(mode, cues);
      const x = game.x + offset * game.width / 2;
      Object.assign(game.ball, { x, y: PADDLE_Y - 30, vx: 0, vy: game.speed });
      game.advance(0.15);
      const { vx, vy } = game.ball;
      assert.deepEqual(cues, ['launch', 'paddle']);
      assert.ok(vy < 0);
      assert.ok(Math.abs(Math.hypot(vx, vy) - game.speed) < 0.001);
      assert.ok(offset ? offset * vx > 0.85 * game.speed : Math.abs(vx) < 1);
    }
  });
}

test('a ball just outside the edge cannot be rescued from below', () => {
  const cues = [];
  const game = rally('arcade', cues);
  Object.assign(game.ball, {
    x: game.x + game.width / 2 + RADIUS + 1, y: PADDLE_Y - 15, vx: 0, vy: game.speed
  });
  game.advance(0.06);
  game.advance(0.2, 1);
  assert.deepEqual(cues, ['launch', 'miss']);
  assert.equal(game.lives, 2);
  assert.equal(game.phase, 'ready');
});

test('fast approach chips armor once, separates and scores the second impact', () => {
  const cues = [];
  const game = rally('arcade', cues);
  const armor = game.bricks.find(b => b.hp === 2);
  game.bricks = [armor, game.bricks[0]];
  for (const expected of [50, 150]) {
    Object.assign(game.ball, { x: armor.x + 20, y: armor.y + BRICK_H + 20, vy: -game.speed, vx: 0 });
    game.advance(0.13);
    assert.ok(game.ball.vy > 0);
    assert.equal(game.score, expected);
  }
  assert.deepEqual(cues, ['launch', 'armor', 'brick']);
  assert.ok(!game.bricks.includes(armor));
});

test('Pierce rebounds off armor, then clears consecutive last layers without double counting', () => {
  const cues = [];
  const game = rally('arcade', cues);
  const armor = game.bricks.find(b => b.hp === 2);
  game.bricks = [game.bricks[0], { ...armor, y: armor.y - 32, hp: 1 }, armor];
  game.timers.pierce = 1;
  Object.assign(game.ball, { x: armor.x + 20, y: armor.y + BRICK_H + RADIUS, vx: 0, vy: -game.speed });
  game.hitBricks();
  game.hitBricks(); // Still touching, now separating.
  assert.deepEqual([armor.hp, game.ball.vy, game.score, cues], [1, game.speed, 50, ['launch', 'armor']]);
  Object.assign(game.ball, { x: armor.x + 20, y: armor.y + 80, vx: 0, vy: -game.speed });
  game.advance(0.2);
  assert.equal(game.score, 250);
  assert.equal(game.bricks.length, 1);
  assert.ok(game.ball.vy < 0);
  assert.deepEqual(cues, ['launch', 'armor', 'brick', 'brick']);
});

test('Lightning destroying the last armored brick preserves its bands for the outgoing scene', () => {
  const events = [];
  const game = new Game((name, item) => events.push({ name, item }));
  game.action();
  const armor = game.bricks.find(b => b.hp === 2);
  game.bricks = [armor];
  game.collect({ type: 'lightning' });
  assert.deepEqual(events.map(e => e.name), ['launch', 'catch', 'brick', 'clear']);
  assert.equal(game.score, 250);
  assert.equal(events[2].item.hp, 1);
  assert.equal(events[3].item.brick.hp, 2);
});

test('a miss reports the departing Wide paddle even though the next serve is already ready', () => {
  const events = [];
  const game = new Game((name, from) => events.push({ name, from }));
  const bricks = game.bricks;
  for (const lives of [2, 1, 0]) {
    game.action();
    game.timers.wide = 1;
    game.x = game.width / 2;
    const width = game.width;
    Object.assign(game.ball, { x: 500, y: 647, vx: 0, vy: game.speed });
    game.advance(.05);
    const { name, from } = events.at(-1);
    assert.equal(name, lives ? 'miss' : 'loss');
    assert.deepEqual([from.paddle.x, from.paddle.width], [width / 2, width]);
    assert.ok(from.paddle.timers.wide > 0);
    assert.equal(game.lives, lives);
    assert.equal(game.bricks, bricks);
    assert.equal(game.phase, lives ? 'ready' : 'lost');
    if (lives) assert.ok(game.x > width && game.width < width);
  }
  game.action();
  assert.equal(game.phase, 'ready');
  assert.deepEqual(events.map(e => e.name), ['launch', 'miss', 'launch', 'miss', 'launch', 'loss']);
});

test('each last hit reports its own board, impact and paddle without delaying progression', () => {
  const events = [];
  const game = new Game((name, from) => events.push({ name, from }));
  for (const level of [0, 1, 2]) {
    game.action();
    const brick = game.bricks.find(b => b.power);
    game.bricks = [brick];
    game.x = 470;
    game.drops = [{ x: 50, y: 300, type: 'slow' }];
    Object.assign(game.ball, { x: brick.x + 12, y: brick.y + BRICK_H + RADIUS + 1, vx: 0, vy: -game.speed });
    game.advance(.05);
    const { name, from } = events.at(-1);
    assert.equal(name, level === 2 ? 'win' : 'clear');
    assert.equal(events.at(-2).name, 'brick');
    assert.equal(from.level, level);
    assert.deepEqual(from.brick, brick);
    assert.deepEqual(from.drops.map(drop => drop.type), ['slow']);
    assert.equal(from.ball.x, brick.x + 12);
    assert.equal(from.paddle.x, 470);
    assert.equal(game.score, (level + 1) * 100);
    assert.equal(game.lives, 3);
    assert.deepEqual([game.phase, game.level], level === 2 ? ['won', 2] : ['ready', level + 1]);
  }
  game.action();
  assert.deepEqual([game.phase, game.level, game.score], ['ready', 0, 0]);
  assert.deepEqual(events.map(e => e.name), ['launch', 'brick', 'clear', 'launch', 'brick', 'clear', 'launch', 'brick', 'win']);
});

function fixture(level = 0, draws = []) {
  const events = [];
  const game = new Game((name, item) => events.push({ name, item }), () => draws.shift() ?? .99);
  game.restart(level);
  game.mode = 'arcade';
  game.action();
  const park = () => Object.assign(game.ball, { x: 320, y: 450, vx: 0, vy: 0 });
  const collect = type => {
    game.drops.push({ type, x: game.x, y: PADDLE_Y });
    game.moveDrops(.001);
  };
  const hit = b => {
    Object.assign(game.ball, { x: b.x + 24, y: b.y + BRICK_H + RADIUS + 1, vx: 0, vy: -game.speed });
    game.advance(.012);
  };
  park();
  return { game, park, collect, hit, events, names: () => events.map(e => e.name) };
}

function returnBall(game) {
  Object.assign(game.ball, { x: game.x, y: PADDLE_Y - RADIUS - .5, vx: 0, vy: game.speed });
  game.advance(.004);
}

test('Nightfall descends a full row on a caught return, not on launch, wall, shield or release', () => {
  for (const mode of ['relaxed', 'arcade']) {
    const events = [];
    const game = new Game(name => events.push(name));
    game.mode = mode;
    game.restart(2);
    const formation = game.bricks.filter(b => b.row === 6 && ['shield', 'laser'].includes(b.power));
    assert.equal(formation.length, 2);
    const positions = () => formation.map(b => b.y);
    const start = positions();
    game.advance(1);
    game.action();
    Object.assign(game.ball, { x: 8.5, y: 482, vx: -game.speed, vy: 0 });
    game.advance(.03);
    game.timers.shield = 1;
    Object.assign(game.ball, { x: 35, y: SHIELD_Y - RADIUS - 1, vx: 0, vy: game.speed });
    game.advance(.01);
    assert.deepEqual(positions(), start);
    assert.ok(events.includes('wall') && events.includes('shield'));

    game.timers.magnet = 1;
    returnBall(game);
    assert.ok(game.ball.held);
    assert.deepEqual(positions(), start.map(y => y + 32));
    game.action();
    assert.ok(!game.ball.held);
    assert.deepEqual(positions(), start.map(y => y + 32));
    game.timers.magnet = 0;
    returnBall(game);
    assert.deepEqual(positions(), start.map(y => y + 64));
    assert.equal(events.filter(name => name === 'descend').length, 2);

    Object.assign(game.ball, { x: 35, y: PADDLE_Y - RADIUS - 1, vx: 0, vy: game.speed });
    game.timers.shield = 0;
    game.advance(.3);
    assert.equal(game.reason, 'miss');
    assert.equal(game.lives, 2);
    assert.deepEqual(positions(), start.map(y => y + 64));
    assert.equal(events.filter(name => name === 'descend').length, 2);
  }
});

const emptyRow = '...........';
function descentBoard(row = '....h22....', cols = [4, 5, 6]) {
  return {
    name: 'Descent fixture',
    rows: ['#..........', ...Array(12).fill(emptyRow), row],
    descending: cols.map(col => ({ row: 13, col }))
  };
}

test('simultaneous contacts breach once, with damage and earned rewards preserved through reset and defeat', () => {
  const events = [];
  const game = new Game((name, from) => events.push({ name, from }), () => .99, [descentBoard()]);
  const [pickup, chipped, intact] = game.bricks.filter(b => b.row === 13);
  const home = chipped.y;
  game.action();
  game.damage(pickup);
  game.damage(chipped);
  assert.deepEqual([game.score, game.drops.map(d => d.type), chipped.hp], [150, ['shield'], 1]);
  const incoming = () => ({ x: game.x, y: PADDLE_Y - RADIUS - .5, vx: 0, vy: game.speed });
  game.balls = [incoming(), incoming(), incoming()];
  game.advance(.004);
  assert.equal(game.lives, 2);
  assert.equal(game.reason, 'miss');
  assert.equal(game.phase, 'ready');
  assert.equal(game.missCause, 'descent');
  assert.deepEqual(game.bricks.filter(b => b.row === 13).map(b => [b.y, b.hp]), [[home, 1], [home, 2]]);
  assert.ok(!game.bricks.includes(pickup) && !game.drops.length);
  assert.deepEqual(events.slice(-5).map(e => e.name), ['paddle', 'descend', 'paddle', 'descend', 'miss']);
  assert.deepEqual(events.at(-1).from.bricks.filter(b => b.row === 13).map(b => b.y), [home + 64, home + 64]);
  assert.equal(events.at(-1).from.cause, 'descent');

  game.lives = 1;
  game.action();
  returnBall(game);
  returnBall(game);
  assert.deepEqual([game.lives, game.phase, game.score, game.missCause], [0, 'lost', 150, 'descent']);
  assert.deepEqual([chipped.y, intact.y, chipped.hp, events.at(-1).name], [home, home, 1, 'loss']);
  game.advance(2);
  assert.equal(events.filter(e => e.name === 'loss').length, 1);
});

test('a single descender does not hit a ball already in its new footprint; clearing it removes the threat', () => {
  const events = [];
  const game = new Game(name => events.push(name), () => .99, [descentBoard('......#....', [6])]);
  const brick = game.bricks.find(b => b.row === 13);
  game.action();
  game.timers.pierce = 5;
  const other = { x: brick.x + 24, y: brick.y + 38, vx: 0, vy: game.speed };
  game.balls.push(other);
  returnBall(game);
  assert.ok(game.bricks.includes(brick));
  assert.equal(brick.y, 502);
  assert.equal(game.score, 0);
  game.advance(.095);
  assert.ok(other.y > brick.y + BRICK_H + RADIUS);
  assert.ok(game.bricks.includes(brick));
  Object.assign(other, { y: brick.y + BRICK_H + RADIUS + 1, vy: -game.speed });
  game.advance(.01);
  assert.ok(!game.bricks.includes(brick));
  assert.equal(game.score, 100);
  for (let i = 0; i < 3; i++) returnBall(game);
  assert.equal(game.lives, 3);
  assert.equal(events.filter(name => name === 'descend').length, 1);
});

test('descending layouts reject fixed and travelling obstructions in the reserved path', () => {
  const open = descentBoard('....#......', [4]);
  assert.doesNotThrow(() => makeBricks(0, [open]));
  for (const [lower, motion] of [
    ['....X......', []],
    ['..X........', [{ row: 14, col: 2, axis: 'x', speed: 40 }]]
  ]) {
    assert.throws(() => makeBricks(0, [{ ...open, rows: [...open.rows, lower], motion }]),
      /Blocked descent lane/);
  }
});

function lanes(rows, motion, draws) {
  const setup = fixture(1, draws);
  setup.game.ghosts = [];
  BOARDS.push({ name: 'Lane test', rows, motion });
  try {
    setup.game.bricks = makeBricks(BOARDS.length - 1);
  } finally {
    BOARDS.pop();
  }
  return setup;
}

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} != ${expected}`);
}

test('Crosswinds: a ball opens just the left side of the X during the rally', () => {
  const { game, hit, park, names } = fixture(1);
  const wall = game.bricks.find(b => b.type === 'indestructible' && b.motion);
  const left = game.bricks.find(b => b.row === 4 && b.col === 3);
  game.advance(60 / 56);
  close(wall.x, left.x + 48);
  hit(left);
  park();
  close(wall.x, 236 + 56 * .012);
  game.advance(120 / 56 - .012);
  close(wall.x, 356);
  game.advance(174 / 56);
  close(wall.x, 182);
  assert.deepEqual([names(), game.phase, game.score], [['launch', 'brick'], 'playing', 100]);
});

test('a chip still blocks; removing both outer rows keeps the original vertical band', () => {
  const { game, names } = lanes(['..#', '..2', '#.X', '..#', '.', '.', '..#'],
    [{ row: 2, col: 2, axis: 'y', speed: -50 }]);
  const [top, armor, , wall, lower, bottom] = game.bricks;
  game.damage(armor);
  game.advance(.79);
  close(wall.y, 110.5);
  assert.equal(armor.hp, 1);
  for (const b of [armor, top, lower, bottom]) game.damage(b);
  game.advance(56.5 / 50);
  close(wall.y, 54);
  game.advance(192 / 50);
  close(wall.y, 246);
  game.advance(.1);
  close(wall.y, 241);
  assert.deepEqual([names(), game.score], [['launch', 'armor', 'brick', 'brick', 'brick', 'brick'], 450]);
});

test('opposing, following, crossing and grazing movers agree across step sizes and brick order', () => {
  for (const [axis, a, b, x, end] of [
    ['x', 40, -20, 170, 224], ['x', 72, 12, 198.8, 255.2],
    ['y', 60, 40, 188, 130], ['y', 60, 8, 188, 93.2],
    ['y', 60, 55.999, 188, 147.5989], ['y', 60, 56.001, 200, 147.6011]
  ]) for (const reverse of [false, true]) for (const frame of [.01, .04, 1.1]) {
    const { game, names } = lanes(['#', axis === 'y' ? '....X' : '.', axis === 'y' ? '..X' : '..X.X', '#'], [
      { row: 2, col: 2, axis: 'x', speed: a }, { row: axis === 'y' ? 1 : 2, col: 4, axis, speed: b }
    ]);
    const first = game.bricks.find(t => t.col === 2), second = game.bricks.find(t => t.col === 4);
    if (reverse) game.bricks.reverse();
    for (let left = 1.1; left > 1e-9; left -= frame) {
      game.advance(Math.min(left, frame));
      assert.ok(Math.abs(first.x - second.x) >= 48 - 1e-7 || Math.abs(first.y - second.y) >= 24 - 1e-7);
    }
    close(first.x, x);
    close(second[axis], end);
    assert.deepEqual([names(), game.score], [['launch'], 0]);
  }
});

test('packed movers wait without oscillating, then leave together when the stopper breaks', () => {
  for (const reverse of [false, true]) {
    const { game, names } = lanes(['#', '.XXX#'], [
      { row: 1, col: 2, axis: 'x', speed: 56 }, { row: 1, col: 3, axis: 'x', speed: -56 }
    ]);
    const [, , a, b, stopper] = game.bricks;
    a.x = 128;
    b.x = 176;
    stopper.x = 224;
    if (reverse) game.bricks.reverse();
    for (const dt of [.01, 1, .3]) {
      game.advance(dt);
      assert.deepEqual([a.x, b.x, a.vx, b.vx], [128, 176, 0, 0]);
    }
    game.damage(stopper);
    game.advance(.5);
    close(a.x, 156);
    close(b.x, 204);
    assert.deepEqual([names(), game.score], [['launch', 'brick'], 100]);
  }
});

test('a pinned mover restarts exactly when a crossing face clears its path', () => {
  for (const dt of [.01, .125, 1.25]) {
    const { game } = lanes(['#', '...X', '.XX', '#', '#'], [
      { row: 2, col: 2, axis: 'x', speed: 60 }, { row: 1, col: 3, axis: 'y', speed: 42 }
    ]);
    const [, crossing, , pinned] = game.bricks;
    pinned.x = 128;
    Object.assign(crossing, { x: 176, y: 100 });
    for (let t = 0; t < 1.25 - 1e-9; t += dt) game.advance(dt);
    close(crossing.y, 152.5);
    close(pinned.x, 143);
  }
});

test('a faster follower pinned to the edge keeps its own speed once its leader is gone', () => {
  const { game } = lanes(['#', 'X#'], [
    { row: 1, col: 0, axis: 'x', speed: 72 }, { row: 1, col: 1, axis: 'x', speed: -32 }
  ]);
  const [, a, b] = game.bricks;
  a.x = 0;
  b.x = 48;
  game.advance(1);
  close(a.x, 32);
  close(b.x, 80);
  game.damage(b);
  game.advance(1.5);
  close(a.x, 140);
});

test('destroying the stopper on the contact step opens the path immediately and pays once', () => {
  for (const reverse of [false, true]) {
    const { game, names } = fixture(1);
    const wall = game.bricks.find(b => b.type === 'indestructible' && b.motion);
    wall.x = 236 + 56 * .002;
    game.shots = [{ x: 212, y: 207.6 }];
    Object.assign(game.ball, { x: 212, y: 214.7, vy: -game.speed });
    game.balls.push({ ...game.ball });
    if (reverse) game.bricks.reverse();
    game.advance(.04);
    close(wall.x, 236 - 56 * .038);
    assert.deepEqual([names(), game.score, game.shots], [['launch', 'brick'], 100, []]);
  }
});

test('a sliding face keeps its layers, repair, score and drop at the impact position', () => {
  const path = { row: 2, col: 4, axis: 'x', speed: 72 };
  for (const [cell, type, hp, power] of [
    ['#', 'ordinary', 1], ['2', 'armored', 2], ['3', 'reinforced', 3],
    ['R', 'regenerating', 2], ['*', 'explosive', 1], ['?', 'mystery', 1, 'slow'],
    ['f', 'ordinary', 1, 'fireball']
  ]) {
    const rows = ['#', '.', `....${cell}`];
    for (const moving of [false, true]) {
      const { game, park, hit, names } = lanes(rows, moving ? [path] : [], [.2]);
      const b = game.bricks[1];
      const start = b.x;
      game.advance(.5);
      assert.equal(b.type, type);
      assert.ok(Math.abs(b.x - start - (moving ? 36 : 0)) < .001, `${type}: x=${b.x} from ${start}`);
      if (moving) {
        Object.assign(game.ball, { x: start + 4, y: b.y + 34, vx: 0, vy: -game.speed });
        game.advance(.05);
        assert.equal(game.score, 0, 'no collision at the abandoned position');
      }
      if (cell === 'R') {
        hit(b);
        park();
        game.advance(6.95);
        assert.equal(b.hp, 1);
        game.advance(.06);
        assert.equal(b.hp, 2);
      }
      for (let left = hp; left > 0; left--) {
        assert.equal(b.hp, left);
        hit(b);
        assert.ok(game.ball.vy > 0);
      }
      assert.equal(game.score, 100 + (hp - 1) * 50);
      assert.equal(names().filter(n => n === 'brick').length, 1);
      assert.deepEqual(game.drops.map(d => d.type), power ? [power] : []);
      if (power) assert.equal(game.drops[0].x, b.x + 24);
    }
  }
});

test('a moving blast chains at contact, not at spawn, even with a laser and two balls', () => {
  const { game, names } = lanes(['#', '.', '..*.*?', '....3'],
    [{ row: 2, col: 2, axis: 'x', speed: 72 }], [.99, .99, .845, .99]);
  const b = game.bricks[1];
  game.advance(.7);
  game.shots.push({ x: b.x + 24, y: b.y + 25 });
  Object.assign(game.ball, { x: b.x + 24, y: b.y + 33, vy: -game.speed });
  game.balls.push({ ...game.ball });
  game.advance(.02);
  assert.deepEqual([game.score, game.bricks.length, game.shots.length], [500, 1, 0]);
  assert.deepEqual(game.drops.map(d => d.type), ['portal']);
  assert.equal(names().filter(n => n === 'brick').length, 4);
  assert.equal(names().filter(n => n === 'blast').length, 2);
});

test('both axes of a moving wall can catch a slow glancing ball and separate it once', () => {
  for (const axis of ['x', 'y']) for (const sign of [-1, 1]) {
    const { game, names } = lanes(['#', '.', '.....X', '#'],
      [{ row: 2, col: 5, axis, speed: sign * 72 }]);
    const b = game.bricks[1];
    game.timers.slow = game.timers.pierce = game.timers.fireball = 1;
    const tangent = Math.sqrt(game.speed ** 2 - 20 ** 2);
    Object.assign(game.ball, axis === 'x'
      ? { x: b.x + 24 + sign * 32.2, y: b.y + 12, vx: sign * 20, vy: -tangent }
      : { x: b.x + 24, y: b.y + 12 + sign * 20.2, vx: tangent, vy: sign * 20 });
    game.advance(.04);
    assert.deepEqual(names(), ['launch', 'wall']);
    assert.ok(sign * game.ball[`v${axis}`] * game.rate(game.ball) > 72);
    assert.ok(Math.abs(Math.hypot(game.ball.vx, game.ball.vy) - game.speed) < .001);
    assert.deepEqual([game.score, game.drops, game.bricks.length], [0, [], 3]);
  }
});

test('just inside and outside a real turnaround in all four directions', t => {
  for (const axis of ['x', 'y']) for (const sign of [-1, 1]) for (const extra of [.08, .2]) {
    const { game, names } = lanes(['#', '.', '.....X'], [{ row: 2, col: 5, axis, speed: sign * 72 }]);
    const [stopper, b] = game.bricks;
    if (axis === 'x') Object.assign(stopper, { x: b.x + sign * 48.14, y: b.y + 22 });
    else b.y = sign < 0 ? 54.14 : 117.86;
    Object.assign(game.ball, axis === 'x'
      ? { x: b.x + 24 + sign * (32 + extra), y: b.y + 12, vx: 0, vy: -game.speed }
      : { x: b.x + 24, y: b.y + 12 + sign * (20 + extra), vx: -game.speed, vy: 0 });
    const approach = { ...game.ball };
    game.advance(.04);
    t.diagnostic(JSON.stringify({ axis, sign, extra, approach, ms: 40, ball: game.ball, events: names() }));
    assert.deepEqual(names(), extra < .14 ? ['launch', 'wall'] : ['launch']);
    assert.equal(sign * game.ball[`v${axis}`] > 0, extra < .14);
    assert.ok(b[`v${axis}`] * sign < 0);
  }
});

test('a fast corner graze chips once, but passing outside the swept corner does not', () => {
  for (const moving of [false, true]) for (const extra of [6, 8.1]) {
    const path = { row: 2, col: 5, axis: 'x', speed: -56 };
    const { game, names } = lanes(['#', '.', '.....2'], moving ? [path] : []);
    const b = game.bricks[1];
    game.timers.accelerate = 1;
    Object.assign(game.ball, { x: b.x + 48 + extra, y: b.y + 35, vx: 0, vy: -game.speed, boost: 1 });
    game.advance(.04);
    const hit = extra === 6;
    assert.deepEqual(names(), hit ? ['launch', 'armor'] : ['launch']);
    assert.equal(game.ball.vy > 0, hit);
    assert.equal(game.score, hit ? 50 : 0);
  }
});

test('one or both mouths can move: two boosted balls use the live partner in either direction', () => {
  const left = { row: 2, col: 2, axis: 'x', speed: 72 };
  const right = { row: 2, col: 8, axis: 'y', speed: -48 };
  for (const paths of [[left], [right], [left, right]]) for (const side of [0, 1]) {
    const { game, names } = lanes(['#', '.', '..T.....T'], paths);
    const entry = game.bricks[1 + side], exit = game.bricks[2 - side];
    const home = { x: exit.x, y: exit.y };
    game.advance(.5);
    const warps = [];
    const cue = game.cue;
    game.cue = (name, item) => {
      if (name === 'warp') warps.push([item.x, item.y, exit.x, exit.y]);
      cue(name, item);
    };
    game.timers.accelerate = 1;
    Object.assign(game.ball, { x: entry.x + 24, y: entry.y + 33, vy: -game.speed, boost: 1 });
    game.balls.push({ ...game.ball });
    game.advance(.12);
    assert.deepEqual(names(), ['launch', 'warp', 'warp']);
    for (const [x, y, ex, ey] of warps) {
      assert.deepEqual([x, y], [ex + 24, ey + BRICK_H + RADIUS + 1]);
      if (paths.includes(side ? left : right)) assert.ok(Math.hypot(ex - home.x, ey - home.y) > 20);
    }
    assert.ok(game.balls.every(b => b.vy > 0));
    assert.deepEqual([game.x, game.score, game.lives, game.portal, game.level], [320, 0, 3, null, 1]);
  }
});

test('a descending receiver cannot swallow its own near-horizontal Slow return', () => {
  const { game, names } = lanes(['#', '.', '..T.....T', '#'],
    [{ row: 2, col: 8, axis: 'y', speed: 72 }]);
  const [, entry, exit] = game.bricks;
  game.timers.slow = 1;
  Object.assign(game.ball, { x: entry.x - 9, y: entry.y + 12, vx: game.speed, vy: -1 });
  game.advance(.08);
  assert.deepEqual(names(), ['launch', 'warp']);
  assert.ok(exit.vy > 0);
  assert.ok(game.ball.y > exit.y + BRICK_H + RADIUS);
  assert.ok(game.ball.vx > 0 && game.ball.vy > 0);
});

test('a blocked moving receiver releases into open space, not a brick or its partner', () => {
  for (const side of [0, 1]) {
    const { game, names, events } = fixture(2);
    game.ghosts = [];
    const gates = game.bricks.filter(b => b.type === 'teleporter');
    const entry = gates[side], exit = gates[1 - side];
    const obstacle = { ...game.bricks[0], x: exit.x, y: exit.y + 35 };
    game.bricks = [entry, exit, obstacle];
    Object.assign(game.ball, { x: entry.x + 24, y: entry.y + 33, vy: -game.speed });
    game.advance(.04);
    const { x, y } = events.find(e => e.name === 'warp').item;
    assert.equal(x, exit.x + 24);
    assert.ok(y > obstacle.y + BRICK_H + RADIUS && game.ball.y > y);
    game.advance(.3);
    assert.deepEqual([names(), game.score, game.lives, game.x], [['launch', 'warp'], 0, 3, 320]);
  }
});

test('permanent stops below both mouths cannot send a ball straight back into a warp loop', () => {
  for (const side of [0, 1]) for (const gap of [22, 60, 96]) {
    const { game, names } = fixture(2);
    game.ghosts = [];
    const gates = game.bricks.filter(b => b.type === 'teleporter');
    const wall = game.bricks.find(b => b.type === 'indestructible');
    game.bricks = [...gates, ...gates.map(b => ({ ...wall, x: b.x, y: b.y + BRICK_H + gap }))];
    Object.assign(game.ball, { x: gates[side].x + 24, y: gates[side].y + 33, vy: -game.speed, boost: 1 });
    game.advance(.32);
    assert.deepEqual(names(), ['launch', 'warp']);
    assert.ok(game.ball.y > 214 + 2 * BRICK_H + gap + RADIUS && game.ball.vy > 0);
    close(Math.hypot(game.ball.vx, game.ball.vy), game.speed);
  }
});

test('closing permanent faces release a pinched ball across the lane in one contact', () => {
  for (const axis of ['x', 'y']) {
    const { game, names } = lanes(['#', '..X', '...X', '#'], [
      { row: 1, col: 2, axis, speed: 56 }, { row: 2, col: 3, axis, speed: -56 }
    ]);
    const [, a, b] = game.bricks;
    if (axis === 'x') {
      Object.assign(b, { x: a.x + 64.2, y: a.y });
      Object.assign(game.ball, { x: a.x + 56.1, y: a.y + 12, vx: game.speed, vy: 1 });
    } else {
      Object.assign(b, { x: a.x, y: a.y + 40.2 });
      Object.assign(game.ball, { x: a.x + 24, y: a.y + 32.1, vx: 1, vy: game.speed });
    }
    game.advance(.2);
    assert.deepEqual(names(), ['launch', 'wall']);
    assert.ok(axis === 'x' ? game.ball.y > a.y + 32 : game.ball.x > a.x + 56);
  }
});

test('the moving X cannot squeeze a ball outside the field or buzz against the edge', () => {
  for (const side of [-1, 1]) {
    const { game, names } = fixture(1);
    const wall = game.bricks.find(b => b.type === 'indestructible' && b.motion);
    game.bricks = [game.bricks[0], wall];
    Object.assign(wall, { x: side < 0 ? 16.2 : 575.8, vx: side * 56 });
    Object.assign(game.ball, { x: side < 0 ? 8.1 : 631.9, y: wall.y + 12, vx: -side * game.speed, vy: 2 });
    for (let i = 0; i < 10; i++) {
      game.advance(.02);
      assert.ok(game.ball.x >= RADIUS && game.ball.x <= 640 - RADIUS);
    }
    assert.ok(Math.abs(game.ball.y - wall.y - 12) > 20);
    assert.deepEqual(names(), ['launch', 'wall']);
  }
});

test('reinforced faces, active-time repair and no scoring loop for repeated chips', () => {
  const { game, park, hit, names } = fixture(2);
  const strong = game.bricks.find(b => b.type === 'reinforced');
  const regen = game.bricks.find(b => b.type === 'regenerating');
  for (const hp of [2, 1]) {
    hit(strong);
    assert.equal(strong.hp, hp);
    assert.ok(game.ball.vy > 0);
  }
  hit(strong);
  assert.ok(!game.bricks.includes(strong));
  assert.equal(game.score, 200);
  hit(regen);
  park();
  game.advance(6.95);
  game.pause();
  game.advance(60);
  assert.equal(regen.hp, 1);
  game.action();
  game.advance(.05);
  assert.equal(regen.hp, 2);
  hit(regen);
  assert.equal(game.score, 250);
  hit(regen);
  assert.equal(game.score, 350);
  assert.deepEqual(names(), ['launch', 'armor', 'armor', 'brick', 'armor', 'repair', 'armor', 'brick']);
});

test('both moving limits turn in bounds and a side swipe deflects at full boosted Arcade speed', () => {
  for (const sign of [-1, 1]) {
    const { game, names } = fixture(1);
    const b = game.bricks.find(b => b.hp && b.motion);
    game.bricks = [game.bricks[0], b];
    b.x = sign < 0 ? 0 : 592;
    b.vx = 72 * sign;
    game.advance(.01);
    assert.ok(b.x > b.motion.min && b.x < b.motion.max && b.vx * sign < 0);
    game.advance(1.5);
    close(b.x, sign < 0 ? 108.72 : 483.28);
    Object.assign(game.ball, {
      x: b.x + 24 + sign * 40, y: b.y + 12, vx: -game.speed * sign, vy: 0, boost: 1
    });
    game.timers.accelerate = 1;
    game.advance(.12);
    assert.ok(game.ball.vx * sign > 0);
    assert.deepEqual([names(), game.score], [['launch', 'brick'], 100]);
  }
  const { game } = fixture(1);
  const b = game.bricks.find(b => b.hp && b.motion);
  Object.assign(game.ball, { x: b.x + 56.5, y: b.y + 19, vx: 0, vy: -game.speed });
  game.advance(.02);
  assert.ok(game.ball.vx > 0 && !game.bricks.includes(b));
});

test('campaign movers turn at live limits and freeze between rallies, on pause and before launch', () => {
  for (const level of [1, 2]) {
    const { game, park } = fixture(level);
    game.restart(level);
    const positions = () => game.bricks.filter(b => b.motion).map(b => [b.x, b.y, b.vx, b.vy]);
    const start = positions();
    const bounds = level === 1 ? [[236, 356], [74, 518]] : [[236, 356], [174, 246], [174, 246]];
    const seen = bounds.map(() => [Infinity, -Infinity]);
    assert.equal(start.length, bounds.length);
    game.advance(2);
    assert.deepEqual(positions(), start);
    game.action();
    park();
    for (let frame = 1; frame <= 400; frame++) {
      game.advance(.025);
      for (const [i, b] of game.bricks.filter(b => b.motion).entries()) {
        const { axis } = b.motion;
        const [min, max] = bounds[i];
        assert.ok(b[axis] >= min && b[axis] <= max);
        assert.ok(!game.bricks.some(other => other !== b &&
          Math.abs(b.x - other.x) < 48 && Math.abs(b.y - other.y) < BRICK_H));
        seen[i][0] = Math.min(seen[i][0], b[axis]);
        seen[i][1] = Math.max(seen[i][1], b[axis]);
      }
    }
    for (const [i, ends] of seen.entries()) {
      for (const [side, value] of ends.entries()) assert.ok(Math.abs(value - bounds[i][side]) < 1);
    }
    game.advance(.37);
    const paused = positions();
    assert.notDeepEqual(paused, start);
    game.pause();
    game.advance(5);
    assert.deepEqual(positions(), paused);
    game.action();
    Object.assign(game.ball, { y: 647, vy: game.speed });
    game.advance(.02);
    const missed = positions();
    assert.equal(game.reason, 'miss');
    assert.notDeepEqual(missed, paused);
    game.advance(.5);
    assert.deepEqual(positions(), missed);
    game.restart(level);
    assert.deepEqual(positions(), start);
  }
});

test('permanent faces resist Pierce and Fireball; both gates eject once without steering the paddle', () => {
  for (const i of [0, 1]) {
    const { game, hit, names } = fixture(2);
    const wall = game.bricks.find(b => b.type === 'indestructible');
    const gates = game.bricks.filter(b => b.type === 'teleporter');
    game.bricks = [game.bricks[0], wall, ...gates];
    game.timers.pierce = game.timers.fireball = 2;
    hit(wall);
    assert.ok(game.ball.vy > 0 && game.bricks.includes(wall));
    hit(gates[i]);
    game.advance(.08);
    assert.deepEqual([game.ball.x, game.x, game.score], [gates[1 - i].x + 24, 320, 0]);
    assert.ok(game.ball.vy > 0);
    assert.deepEqual(names(), ['launch', 'wall', 'warp']);
  }
});

test('each possible last target can be cleared by aimed paddle returns with permanent objects left', t => {
  for (const mode of ['relaxed', 'arcade']) for (const [level, board] of BOARDS.entries()) {
    const layout = makeBricks(level);
    const targets = layout.filter(b => b.hp);
    let total = 0;
    for (const target of targets) {
      // Direct, from the back, or banked past either shoulder of a blocker.
      const returns = [false, true].flatMap(back => [0, 16, 1264].flatMap(bank =>
        [24, -20, 68].flatMap(dx => [320, 145, 495, 240, 400, 85, 110, 530].map(x => ({ x, dx, back, bank })))));
      const reached = returns.some(({ x, dx, back, bank }) => {
        const { game } = fixture(level);
        game.mode = mode;
        game.ghosts = [];
        const last = { ...target };
        game.bricks = game.bricks.filter(b => !b.hp).concat(last);
        if (board.sideStepRow !== undefined && target.row < board.sideStepRow) {
          for (let n = 0; n < 2; n++) {
            Object.assign(game.ball, { x: 320, y: 571, vx: 0, vy: game.speed });
            game.advance(.01);
          }
          game.useAbility('sideStep');
          assert.ok(game.sideOpen);
        }
        const aim = bank ? bank - target.x - dx : target.x + dx;
        const height = back ? 24 - target.y : target.y + 32;
        const angle = Math.atan2(aim - x, 572 - height) * 180 / Math.PI;
        game.x = x - angle * 56 / 64;
        if (game.x < 56 || game.x > 584 || Math.abs(angle) > 64) return false;
        for (let n = 0; n < target.hp && game.phase === 'playing'; n++) {
          Object.assign(game.ball, { x, y: 571, vx: 0, vy: game.speed });
          const before = last.hp;
          for (let f = 0; f < 180 && game.phase === 'playing' && game.bricks.includes(last) && last.hp === before; f++) {
            game.advance(.02);
          }
        }
        if (game.shards.length && !game.bricks.includes(last) && game.phase === 'playing') {
          const edge = target.x < 320 ? 640 : 0;
          game.advance(1.48, 0, edge);
        }
        if (!(game.reason === 'clear' || game.phase === 'won') || game.lives !== 3) return false;
        assert.equal(game.score, 100 + 50 * (target.hp - 1));
        total += game.score;
        return true;
      });
      assert.ok(reached, `${mode} ${board.name}: ${target.type} at ${target.x},${target.y}`);
    }
    assert.equal(total, targets.reduce((points, target) => points + 100 + (target.hp - 1) * 50, 0));
    t.diagnostic(`${mode} ${board.name}: ${targets.length} last targets reached without drops, ${total} points`);
  }
});

test('two laser hits, two balls and overlapping blasts only destroy, pay and drop once', () => {
  const { game, collect, names } = fixture(0, [.99, .99, .84, .99]);
  const [a, b] = game.bricks.filter(b => b.type === 'explosive');
  const mystery = game.bricks.find(b => b.type === 'mystery');
  Object.assign(mystery, { x: a.x, y: a.y - 32 });
  const strong = { ...a, x: b.x + 54, hp: 3, type: 'reinforced' };
  game.bricks = [a, b, mystery, strong, game.bricks.at(-1)];
  collect('laser');
  game.x = a.x + 51;
  game.action();
  game.action();
  assert.equal(game.shots.length, 2);
  game.shots.forEach(s => { s.y = a.y + 25; });
  Object.assign(game.ball, { x: a.x + 24, y: a.y + 33, vy: -game.speed });
  game.balls.push({ ...game.ball });
  game.advance(.02);
  assert.deepEqual(game.drops.map(d => d.type), ['portal']);
  assert.deepEqual([game.score, game.bricks.length, game.shots.length], [600, 1, 1]);
  assert.equal(names().filter(n => n === 'brick').length, 4);
  assert.equal(names().filter(n => n === 'blast').length, 2);
});

test('an impact blast hits once; Lightning samples remaining targets, never walls or stale neighbors', () => {
  const { game, hit, collect, names } = fixture(2, [.99, .99, 0, .99, .999, .99]);
  const [a, b, c, d] = game.bricks;
  const wall = game.bricks.find(t => !t.hp);
  game.bricks = [a, b, c, wall, d];
  collect('explosive');
  hit(a);
  assert.deepEqual(game.bricks, [c, wall, d]);
  assert.ok(game.ball.vy > 0);
  collect('lightning');
  assert.deepEqual([game.phase, game.score, game.bricks, game.ghosts.length], ['won', 600, [wall], 2]);
  assert.deepEqual(names().slice(-4), ['catch', 'brick', 'brick', 'win']);
});

for (const type of ['drifter', 'carrier']) {
  test(`${type}: one simultaneous strike, reversal, measured boost, pause, recovery and drop rule`, t => {
    const { game, names } = fixture(2, [.9999]);
    const g = game.ghosts.find(g => g.type === type);
    const start = { ...g };
    game.advance(.2);
    assert.ok(g.x !== start.x && g.y !== start.y);
    game.ghosts = [g];
    Object.assign(game.ball, { x: g.x, y: g.y + 25, vx: 0, vy: -game.speed });
    game.balls.push({ ...game.ball });
    game.advance(.01);
    assert.deepEqual([game.ghosts.length, names()], [0, ['launch', type]]);
    assert.ok(game.ball.vy > 0 && game.balls[1].vy < 0 && !game.balls[1].boost);
    assert.deepEqual(game.drops.map(d => d.type), type === 'carrier' ? ['life'] : []);
    const speed = () => {
      const { x, y } = game.ball;
      game.advance(.05);
      return Math.hypot(game.ball.x - x, game.ball.y - y) / .05;
    };
    const boosted = speed();
    const left = game.ball.boost;
    game.pause();
    game.advance(5);
    assert.equal(game.ball.boost, left);
    game.action();
    game.balls.length = 1;
    game.drops.length = 0;
    game.bricks = [game.bricks[0]];
    Object.assign(game.ball, { x: 320, y: 440, vx: 0, vy: 0 });
    game.advance(2.36);
    game.aim(20);
    const recovered = speed();
    t.diagnostic(JSON.stringify({ type, incoming: -game.speed, boosted, left, recovered }));
    close(boosted, 562.5);
    close(recovered, 450);
  });
}

test('drop chance is separate from weighted contents, guarantees, limits and final exclusions', () => {
  const { game, hit } = fixture(0, [.1, .099999, .18, .84999]);
  const [a, b] = game.bricks.filter(brick => brick.type === 'ordinary' && !brick.power && !brick.fuse);
  hit(a);
  hit(b);
  hit(game.bricks.find(b => b.type === 'mystery'));
  hit(game.bricks.find(b => b.power === 'wide'));
  assert.deepEqual(game.drops.map(d => d.type), ['slow', 'portal', 'wide']);
  const odds = { wide: 18, slow: 14, pierce: 10, multiball: 8, laser: 8, magnet: 8, shield: 7,
    fireball: 5, lightning: 4, life: 2, portal: 1, shrink: 6, accelerate: 5, discharge: 4 };
  for (const capped of [false, true]) for (const final of [false, true]) for (const carrier of [false, true]) {
    game.restart(final ? 2 : 0);
    if (capped) {
      game.lives = 5;
      game.balls.push({ ...game.ball }, { ...game.ball });
    }
    const expected = Object.entries(odds).filter(([name]) =>
      !(carrier && ['shrink', 'accelerate', 'discharge'].includes(name)) &&
      !(capped && ['multiball', 'life'].includes(name)) && !(final && name === 'portal'))
      .flatMap(([name, count]) => Array(count).fill(name));
    for (const [i, type] of expected.entries()) {
      game.random = () => (i + .5) / expected.length;
      assert.equal(game.roll(carrier), type);
    }
  }
  game.action();
  game.spawn(320, 570, 'portal');
  game.collect({ type: 'portal' });
  assert.deepEqual([game.drops, game.portal, game.timers.portal, game.score], [[], null, 0, 0]);
  assert.ok(!makeBricks(2).some(b => b.power === 'portal'));
});

test('Nightfall excludes Escape from actual ordinary, Mystery and Carrier drops', () => {
  for (const source of ['ordinary', 'mystery', 'carrier']) {
    const draws = source === 'ordinary' ? [.05, .845] : source === 'mystery' ? [.845] : [.995];
    const { game, hit } = fixture(2, draws);
    if (source === 'carrier') {
      const ghost = game.ghosts.find(g => g.type === source);
      Object.assign(game.ball, { x: ghost.x, y: ghost.y + 25, vx: 0, vy: -game.speed });
      game.advance(.01);
      assert.ok(!game.ghosts.includes(ghost));
    } else {
      const brick = game.bricks.find(b => b.type === source && !b.power);
      game.bricks = [brick, game.bricks.at(-1)];
      hit(brick);
    }
    assert.deepEqual(game.drops.map(drop => drop.type), ['life'], source);
  }
});

test('Lightning uses four distinct choices without replacement even with repeated draws', () => {
  const { game, collect, events } = fixture(0, [.99, .99, 0, .99, .5, .99, .5, .99]);
  const row = game.bricks.slice(0, 6);
  game.bricks = [...row];
  collect('lightning');
  assert.deepEqual(events.at(-1).item.hits, [row[5], row[0], row[3], row[2]]);
  assert.deepEqual(game.bricks, [row[1], row[4]]);
  assert.equal(game.score, 500);
});

test('uncaught hazards leave the rally alone and Slow scales a ghost boost without replacing it', () => {
  const { game, collect, names } = fixture();
  collect('slow');
  Object.assign(game.ball, { vx: game.speed, boost: 1 });
  for (const type of ['shrink', 'accelerate', 'discharge']) game.spawn(25, 560, type);
  game.advance(.7);
  assert.deepEqual([game.drops, game.width, game.score, names()], [[], 112, 100, ['launch', 'catch']]);
  assert.ok(Math.abs(game.ball.x - 320 - .7 * game.speed * .72 * 1.25) < .001);
  game.advance(.31);
  assert.equal(game.rate(game.ball), .72);
});

test('refreshed durations, life cap, shield rescue and Discharge of a held split', () => {
  const { game, collect, names } = fixture();
  for (let i = 0; i < 3; i++) collect('life');
  assert.equal(game.lives, 5);
  collect('wide');
  collect('shrink');
  assert.deepEqual([game.width, game.timers.wide], [76, 0]);
  collect('wide');
  collect('accelerate');
  assert.deepEqual([game.width, game.timers.shrink, game.rate(game.ball)], [164, 0, 1.25]);
  collect('slow');
  game.advance(3);
  collect('slow');
  assert.deepEqual([game.rate(game.ball), game.timers.accelerate, game.timers.slow], [.72, 0, 10]);
  collect('shield');
  Object.assign(game.ball, { x: 50, y: SHIELD_Y - 10, vy: game.speed });
  game.advance(.02);
  assert.ok(game.ball.vy < 0 && names().includes('shield'));
  for (const type of ['multiball', 'magnet', 'portal']) collect(type);
  assert.equal(game.balls.length, 3);
  for (const b of game.balls) Object.assign(b, { x: game.x, y: 570, vx: 0, vy: game.speed });
  game.advance(.02);
  assert.ok(game.balls.every(b => b.held));
  collect('accelerate');
  assert.equal(game.balls.length, 1);
  assert.ok(game.ball.held);
  collect('portal');
  collect('discharge');
  assert.deepEqual([game.shots.length, game.balls.length, game.portal, game.width, game.lives], [0, 1, null, 112, 5]);
  assert.ok(!game.ball.held && game.ball.vy < 0 && game.timers.accelerate);
  assert.deepEqual(Object.keys(game.timers).filter(k => game.timers[k]), ['accelerate']);
  game.restart();
  assert.ok(Object.values(game.timers).every(v => !v));
});

test('Magnet re-aims a split, fires on action or timeout, and only the final loss consumes a life', () => {
  const { game, collect, names } = fixture();
  collect('magnet');
  Object.assign(game.ball, { y: 571, vy: game.speed });
  game.advance(.01);
  collect('multiball');
  assert.ok(game.ball.held && game.balls[1].vx < 0 && game.balls[2].vx > 0);
  game.advance(.08, 1);
  game.action();
  assert.ok(game.ball.vx > 0 && game.ball.vy < 0 && !game.ball.held);
  for (const ball of game.balls) Object.assign(ball, { x: 20, y: 647, vy: game.speed });
  Object.assign(game.ball, { x: game.x, y: 571 });
  game.advance(.03);
  assert.ok(game.ball.held && game.balls.length === 1 && game.lives === 3);
  game.advance(2.41);
  assert.ok(!game.ball.held && game.ball.y < 572);
  collect('multiball');
  for (const ball of game.balls) Object.assign(ball, { y: 647, vy: game.speed });
  game.advance(.05);
  assert.deepEqual([game.phase, game.lives, game.balls.length, game.drops, game.shots], ['ready', 2, 1, [], []]);
  assert.equal(names().filter(n => n === 'miss').length, 1);
  assert.ok(Object.values(game.timers).every(v => !v));
});

test('expired powers restore the paddle in bounds and release a catch without another action', () => {
  const { game, collect } = fixture();
  for (const type of ['slow', 'magnet', 'shield']) collect(type);
  game.advance(9.9);
  Object.assign(game.ball, { y: 570, vy: game.speed });
  game.advance(.03);
  assert.ok(game.ball.held);
  game.advance(.1);
  assert.ok(!game.ball.held && game.ball.vy < 0 && !game.timers.magnet && !game.timers.shield);
  collect('shrink');
  Object.assign(game.ball, { y: 450, vy: 0 });
  game.advance(.5, -1);
  assert.equal(game.x, 38);
  game.advance(7.51);
  assert.deepEqual([game.width, game.x, game.rate(game.ball)], [112, 56, 1]);
  assert.ok(Object.values(game.timers).every(v => !v));
});

test('both doors require steering, not a ball, queued input, collection or already touching the edge', () => {
  for (const [type, side] of [['courier', -1], ['portal', 1]]) {
    const { game, collect, names } = fixture();
    game.x = side < 0 ? 56 : 584;
    collect(type);
    Object.assign(game.ball, { x: side < 0 ? 9 : 631, vx: 400 * side });
    game.advance(.08, side);
    assert.equal(game.phase, 'playing');
    game.advance(.15, -side);
    game.advance(.16, side);
    assert.deepEqual([game.level, game.phase, game.score, game.lives, game.escaped, game[type]],
      type === 'portal' ? [1, 'ready', 100, 3, true, null] : [0, 'playing', 500, 3, false, null]);
    assert.deepEqual(names(), type === 'portal' ? ['launch', 'open', 'wall', 'escape'] : ['launch', 'catch', 'wall', 'deliver']);
    if (type === 'portal') {
      assert.equal(game.reason, 'escape');
      game.advance(10);
      assert.equal(game.phase, 'ready');
      game.action();
      assert.equal(game.phase, 'playing');
    }
  }
  const { game } = fixture();
  game.drops.push({ x: game.x, y: PADDLE_Y, type: 'portal' });
  game.advance(.6, 0, 640);
  assert.ok(game.portal && game.x === 584);
  game.advance(.1, 0, 400);
  game.advance(.2, 0, 640);
  assert.equal(game.reason, 'escape');
});

test('four active seconds: pause, imminent closure and expiry beat a late arrival', () => {
  const { game, collect, names } = fixture();
  collect('portal');
  game.advance(2.99);
  assert.equal(game.portal.warning, false);
  game.pause();
  game.advance(30, 1);
  assert.equal(game.x, 320);
  game.action();
  game.advance(.02);
  assert.equal(game.portal.warning, true);
  game.advance(.98);
  game.x = 572;
  game.advance(.1, 1);
  assert.deepEqual([game.portal, game.phase, game.level, game.lives], [null, 'playing', 0, 3]);
  assert.deepEqual(names(), ['launch', 'open', 'warning', 'close']);
});

test('a stationary edge command cannot walk through the door as Wide expires', () => {
  const events = [];
  const game = new Game(name => events.push(name), () => .85);
  game.action();
  game.timers.wide = .06;
  game.x = 558;
  game.spawn(game.x, PADDLE_Y, 'portal');
  for (const [dt, target] of [[.01, 640], [.01, 630], [.03, 630], [.08, 630]]) {
    game.advance(dt, 0, target);
  }
  assert.deepEqual([game.x, game.width, game.level, game.phase, events], [584, 112, 0, 'playing', ['launch', 'open']]);
  game.advance(.1, 0, 500);
  game.advance(.1, 0, 630);
  assert.deepEqual([game.level, game.phase, events.at(-1)], [1, 'ready', 'escape']);
});

test('a simultaneous last hit beats a miss and entry; otherwise a miss closes the exit', () => {
  for (const outcome of ['miss', 'clear']) {
    const { game, collect, names } = fixture();
    collect('portal');
    game.x = 583;
    game.bricks = [game.bricks[0]];
    Object.assign(game.ball, { y: 647, vy: game.speed });
    if (outcome === 'clear') game.shots = [{ x: game.bricks[0].x + 24, y: game.bricks[0].y + 25 }];
    game.advance(.1, 1);
    assert.equal(game.portal, null);
    assert.deepEqual([game.reason, game.escaped, game.level, game.lives, game.score],
      outcome === 'clear' ? ['clear', false, 1, 3, 200] : ['miss', false, 0, 2, 100]);
    assert.deepEqual(names().filter(n => ['escape', 'miss', 'clear'].includes(n)), [outcome]);
  }
});

test('Crosswinds earns a shift on solid rebounds and will not trap any ball above its shutter', () => {
  const { game, names } = fixture(1);
  game.ghosts = [];
  const shutter = game.boards[1].sideStepRow;
  game.bricks = game.bricks.filter(b => b.row <= shutter);
  const gates = game.bricks.filter(b => b.slide);
  const positions = gates.map(b => b.x);
  const returns = () => {
    for (let i = 0; i < 2; i++) {
      // A center shot hits the sealed rail, then reaches the paddle normally.
      Object.assign(game.ball, { x: 320, y: 160, vx: 0, vy: -game.speed });
      game.advance(1.05);
    }
  };
  game.useAbility('sideStep');
  assert.equal(game.sideOpen, false);
  returns();
  assert.equal(game.score, 0);
  assert.equal(names().filter(name => name === 'paddle').length, 2);
  Object.assign(game.ball, { x: 25, y: gates[0].y + BRICK_H + 6 });
  game.useAbility('sideStep');
  assert.equal(game.abilities.sideStep, 2);
  assert.deepEqual(gates.map(b => b.x), positions);
  game.ball.y = 220;
  game.useAbility('sideStep');
  assert.ok(game.sideOpen && gates.every(b => b.x + 48 < 0));

  returns();
  const second = { x: 80, y: 100, vx: 0, vy: game.speed };
  game.balls.push(second);
  game.useAbility('sideStep');
  assert.ok(game.sideOpen && game.abilities.sideStep === 2);
  game.advance(.22);
  assert.ok(second.y > gates[0].y + BRICK_H + RADIUS);
  game.useAbility('sideStep');
  assert.equal(game.sideOpen, false);
  assert.deepEqual(gates.map(b => b.x), positions);
  returns();
  game.useAbility('sideStep');
  assert.ok(game.sideOpen && game.score === 0);
});

test('Switchback flips every free sideways ball without spending a Magnet or Laser action', () => {
  const { game, collect, names } = fixture(1);
  const free = game.ball;
  const falling = { x: 405, y: 430, vx: -61, vy: 420 };
  const held = { x: 320, y: 572, vx: 50, vy: -410, held: { offset: 0, anchor: 320, left: 2 } };
  Object.assign(free, { x: 320, y: 300, vx: 120, vy: -416 });
  game.balls = [free, falling, held];
  collect('magnet');
  const before = game.balls.map(ball => ({ ...ball }));
  game.useAbility('switchback');
  game.useAbility('switchback');
  assert.deepEqual(game.balls, [{ ...before[0], vx: -120 }, { ...before[1], vx: 61 }, before[2]]);
  assert.deepEqual([game.shots.length, game.abilities.switchback], [0, 0]);
  game.action();
  assert.deepEqual([game.shots.length, game.abilities.switchback, !!held.held], [0, 0, false]);
  for (let i = 0; i < 3; i++) {
    free.x = game.x;
    assert.equal(game.hitPaddle(free), true);
    game.action(); // Release does not recharge a second time.
    assert.equal(game.abilities.switchback, i + 1);
  }
  assert.equal(names().filter(name => name === 'flip').length, 1);
  free.vx = falling.vx = held.vx = 0;
  game.useAbility('switchback');
  assert.equal(game.abilities.switchback, 3, 'a vertical shot cannot spend the charge');
  collect('laser');
  free.vx = 100;
  game.useAbility('switchback');
  assert.deepEqual([free.vx, game.shots.length, game.abilities.switchback], [-100, 0, 0]);
  game.action();
  assert.equal(game.shots.length, 2);
});

test('campaign Fuse Wire breaks only through a connected row, without a pickup or an action', () => {
  for (const cut of [false, true]) {
    const { game, names, hit } = fixture();
    const arrow = game.bricks.find(brick => brick.fuse);
    const run = game.bricks.filter(b => b.row === arrow.row && b.col >= arrow.col);
    game.bricks = [game.bricks.at(-1), ...run];
    if (cut) hit(run[2]);
    hit(arrow);
    assert.deepEqual(game.bricks.filter(b => b.fuse || b.row === arrow.row), cut ? run.slice(3) : []);
    assert.equal(game.score, cut ? 300 : 500);
    assert.equal(names().filter(n => n === 'fuse').length, 1);
  }
});

test('only the latest passage survives; pause, off-paddle descent and Discharge behave normally', () => {
  const { game, collect, names } = fixture();
  collect('courier');
  collect('portal');
  game.pause();
  game.advance(15, 1);
  assert.deepEqual([game.x, game.timers.portal, game.timers.courier, game.courier], [320, 4, 0, null]);
  game.action();
  Object.assign(game.ball, { x: 40, y: 571.5, vy: game.speed });
  game.advance(.01, 1);
  assert.deepEqual([game.courier, game.portal, game.level, game.score, game.phase], [null, null, 0, 200, 'playing']);
  assert.equal(names().at(-1), 'close');
  assert.ok(!names().includes('parcel-late'));
  collect('portal');
  collect('courier');
  assert.deepEqual([game.portal, game.timers.portal, game.timers.courier], [null, 0, 4]);
  collect('wide');
  collect('discharge');
  assert.deepEqual([game.courier, game.portal, game.width], [null, null, 112]);
  assert.equal(game.score, 500);
});

test('Nightfall Backfill restores all layers repeatedly, including outstanding shards after destruction', () => {
  const { game, hit, park, names } = fixture(2);
  game.ghosts = [];
  const brick = game.bricks.find(b => b.fullHp === 3);
  game.bricks = [brick];
  brick.power = 'wide';
  const resolve = (index, catchIt = true) => {
    const shard = game.shards[index];
    Object.assign(shard, { x: catchIt ? game.x : 10, y: 569.9, vx: 0 });
    park();
    game.advance(.01);
  };
  hit(brick);
  hit(brick);
  assert.deepEqual([game.shards.length, brick.hp, game.score], [2, 1, 100]);
  for (let i = 0; i < 3; i++) {
    resolve(1);
    assert.deepEqual([brick.hp, game.score, game.shards.length], [3, 100, 1]);
    hit(brick);
    if (i < 2) assert.equal(brick.hp, 2);
  }
  hit(brick);
  hit(brick);
  assert.deepEqual([game.phase, game.bricks.length, game.score, game.drops.length], ['playing', 0, 200, 1]);
  resolve(0);
  assert.deepEqual([game.bricks.length, brick.hp, game.score], [1, 3, 200]);
  resolve(1); // Older damage from a previous life of the brick is still valid.
  assert.deepEqual([game.bricks.length, brick.hp], [1, 3]);
  hit(brick);
  hit(brick);
  hit(brick);
  assert.deepEqual([game.phase, game.bricks.length, game.score, game.drops.length], ['playing', 0, 200, 1]);
  while (game.shards.length) resolve(0, false);
  assert.equal(game.phase, 'won');
  assert.equal(names().filter(name => name === 'win').length, 1);
  assert.equal(names().filter(name => name === 'rebuild').length, 5);
});

test('an indirect Backfill hit reserves a moving neighbour lane, and restoration does not hit an overlapping ball', () => {
  const { game, park, names } = lanes(['#', '..XB'], [{ row: 1, col: 2, axis: 'x', speed: 64 }]);
  const [, moving, brick] = game.bricks;
  game.shots = [{ x: brick.x + 24, y: brick.y + 25 }];
  game.advance(.01);
  assert.deepEqual([game.bricks.includes(brick), game.shards.length, game.score], [false, 1, 100]);
  game.advance(.3);
  assert.ok(moving.x + 48 <= brick.x + 1e-8);
  Object.assign(game.shards[0], { x: game.x, y: 569.9, vx: 0 });
  Object.assign(game.ball, { x: brick.x + 24, y: brick.y + 30, vx: 0, vy: -game.speed });
  game.advance(.09);
  assert.ok(game.bricks.includes(brick) && game.ball.vy < 0);
  assert.equal(names().filter(n => n === 'brick').length, 1);
  park();
  game.restart();
  assert.equal(game.shards.length, 0);
});

test('Fireball rebounds, never spreads or stacks and burns only at +2 and +5 playing seconds', () => {
  const { game, collect, park, names } = lanes(['#', '....#32X'], []);
  const [, plain, tough, neighbour, wall] = game.bricks;
  collect('fireball');
  const touch = brick => {
    Object.assign(game.ball, { x: brick.x + 24, y: brick.y + BRICK_H + RADIUS, vx: 0, vy: -game.speed });
    game.hitBricks();
    assert.equal(game.ball.vy, game.speed);
    park();
  };
  touch(plain);
  touch(tough);
  touch(wall);
  assert.deepEqual([game.score, tough.hp, neighbour.burn, wall.burn], [100, 3, undefined, undefined]);
  game.advance(1);
  game.pause();
  game.advance(10);
  game.pause();
  touch(tough);
  game.advance(.999);
  assert.ok(game.bricks.includes(plain) && tough.hp === 3);
  game.advance(.001);
  assert.ok(!game.bricks.includes(plain) && tough.hp === 2 && tough.burn);
  assert.equal(game.score, 250);
  touch(tough);
  game.advance(2.999);
  assert.equal(tough.hp, 2);
  game.advance(.001);
  assert.deepEqual([tough.hp, tough.burn, neighbour.hp, game.score], [1, undefined, 2, 300]);
  game.advance(5);
  assert.equal(game.score, 300);
  assert.equal(names().filter(n => n === 'fire-burst').length, 2);
});

test('a late ignition outlasts Fireball, scores both layers once and clears the last target', () => {
  const { game, collect, hit, park, names } = lanes(['...2X'], []);
  const [brick, wall] = game.bricks;
  collect('fireball');
  game.advance(7.95);
  hit(brick);
  park();
  game.advance(.05);
  assert.ok(!game.timers.fireball && brick.burn && brick.hp === 2);
  game.advance(1.95);
  assert.deepEqual([game.score, brick.hp, game.phase], [150, 1, 'playing']);
  game.advance(3);
  assert.deepEqual([game.level, game.reason, game.phase, game.score], [2, 'clear', 'ready', 250]);
  assert.deepEqual(names(), ['launch', 'catch', 'fire-burst', 'armor', 'brick', 'clear']);
  assert.ok(!game.bricks.includes(wall));
  game.action();
  park();
  game.advance(6);
  assert.equal(game.score, 250);
});

test('removal cancels a pending burn even if a shard restores the same brick', () => {
  const { game, collect, hit, park, names } = lanes(['#', '....Q'], []);
  const brick = game.bricks[1];
  brick.power = 'wide';
  collect('fireball');
  hit(brick);
  park();
  game.advance(2);
  assert.equal(brick.hp, 2);
  game.damage(brick, true);
  assert.equal(game.drops.length, 1);
  Object.assign(game.shards[0], { x: game.x, y: 569.9, vx: 0 });
  game.advance(.01);
  assert.ok(game.bricks.includes(brick) && !brick.burn);
  game.advance(4, 1); // Dodge the released Wide pickup.
  assert.deepEqual([brick.hp, names().filter(n => n === 'brick').length, game.score], [3, 1, 300]);
});

test('queued burns do not follow a restart or an escape into another board', () => {
  for (const restart of [true, false]) {
    const { game, collect, hit, park, names } = fixture();
    collect('fireball');
    const brick = game.bricks.at(-1);
    hit(brick);
    assert.ok(brick.burn);
    if (restart) game.restart();
    else {
      collect('portal');
      game.advance(.45, 1);
      assert.equal(game.reason, 'escape');
    }
    game.action();
    park();
    game.advance(6);
    assert.equal(game.score, restart ? 0 : 200);
    assert.ok(!names().includes('brick') && !names().includes('armor'));
  }
});

test('Explosive hits stop at the neighbour boundary but a brick chain retains its own reach', () => {
  for (const companion of [false, true]) {
    const { game, collect, hit, names } = lanes(['#', '.....*3', '.......3', '......33'], []);
    const [spare, explosive, center, touch, bottom, outside] = game.bricks;
    Object.assign(touch, { x: center.x + 60, y: center.y + 40 });
    Object.assign(bottom, { x: center.x - 54, y: center.y + 30 }); // reached by both
    Object.assign(outside, { x: center.x - 105, y: center.y }); // chain only
    if (companion) collect('pierce');
    collect('explosive');
    hit(center);
    assert.deepEqual([center.hp, touch.hp, bottom.hp], [2, 2, 2]);
    assert.deepEqual(game.bricks, [spare, center, touch, bottom]);
    assert.ok(game.ball.vy > 0);
    assert.equal(names().filter(n => n === 'blast').length, 1);
    assert.equal(names().filter(n => n === 'impact-blast').length, 1);
    assert.equal(game.explosiveCharges, 1);
    assert.ok(game.ball.impactBoost);
    assert.equal(game.bricks.includes(explosive), false);
  }
});

test('two separate hits spend both charges; the impact boost recovers and resets on miss', () => {
  const { game, collect, hit, park } = lanes(['#', '......3'], []);
  const [, brick] = game.bricks;
  collect('explosive');
  hit(brick);
  assert.deepEqual([brick.hp, game.explosiveCharges], [2, 1]);
  game.ball.boost = .22;
  hit(brick);
  assert.deepEqual([brick.hp, game.explosiveCharges], [1, 0]);
  assert.ok(game.ball.vy > 0 && game.rate(game.ball) > 1.4);
  park();
  game.advance(.4);
  close(game.rate(game.ball), 1.16);
  game.advance(.56);
  close(game.rate(game.ball), 1);
  hit(brick);
  assert.ok(game.ball.vy > 0 && !game.bricks.includes(brick));
  collect('explosive');
  Object.assign(game.ball, { y: 647, vy: game.speed });
  game.advance(.016);
  assert.deepEqual([game.reason, game.explosiveCharges, game.ball.impactBoost], ['miss', 0, undefined]);
});

test('a solid wall does not splash or consume charges; Pierce replaces both charges and Fireball', () => {
  const { game, collect, hit, park, names } = lanes(['...X3', '.......#'], []);
  const [wall, brick] = game.bricks;
  collect('explosive');
  hit(wall);
  assert.deepEqual([brick.hp, game.explosiveCharges, game.ball.impactBoost, names().at(-1)], [3, 2, undefined, 'wall']);
  collect('fireball');
  assert.equal(game.explosiveCharges, 0);
  game.timers.fireball = .02;
  collect('pierce');
  park();
  game.advance(.03);
  hit(brick);
  assert.ok(game.bricks.includes(brick) && brick.hp === 2 && game.ball.vy > 0);
  hit(brick);
  assert.ok(brick.hp === 1 && game.ball.vy > 0);
  hit(brick);
  assert.ok(!game.bricks.includes(brick) && game.ball.vy < 0);
  assert.ok(!names().includes('fire-burst') && !names().includes('impact-blast'));
});

test('latest catch wins within each object, leaves the other objects active and does not affect falling drops', () => {
  const groups = [
    ['slow', 'accelerate', 'fireball', 'explosive', 'pierce', 'multiball'],
    ['magnet', 'laser', 'wide', 'shrink'],
    ['courier', 'portal']
  ];
  const active = game => [
    ...Object.keys(game.timers).filter(k => game.timers[k]),
    ...(game.explosiveCharges ? ['explosive'] : []),
    ...(game.balls.length > 1 ? ['multiball'] : [])
  ].sort();
  for (const mode of ['relaxed', 'arcade']) for (const [index, group] of groups.entries()) {
    const others = groups.filter((_, i) => i !== index).map(g => g[0]).concat('shield');
    for (const before of group) for (const after of group.filter(type => type !== before)) {
      const { game, collect } = fixture();
      game.mode = mode;
      others.forEach(collect);
      collect(before);
      game.spawn(30, 100, before);
      assert.deepEqual(active(game), [...others, before].sort(), `${mode}: ${before} before catch`);
      collect(after);
      assert.deepEqual(active(game), [...others, after].sort(), `${mode}: ${before} -> ${after}`);
      assert.deepEqual(game.drops.map(drop => drop.type), [before]);
    }
  }
});

test('paddle replacement releases a held ball, recenters width and stops the old laser shots', () => {
  const { game, collect, park } = fixture();
  collect('magnet');
  returnBall(game);
  assert.ok(game.ball.held);
  collect('wide');
  assert.ok(!game.ball.held && game.ball.vy < 0 && game.width === 164);
  park();
  collect('laser');
  game.action();
  assert.equal(game.shots.length, 2);
  game.x = 56;
  collect('shrink');
  assert.deepEqual([game.width, game.shots.length, game.reload], [76, 0, 0]);
  game.advance(8.01, -1);
  assert.deepEqual([game.width, game.x, game.timers.wide, game.timers.magnet, game.timers.laser], [112, 56, 0, 0, 0]);
});

test('a replaced Fireball stops new ignitions, not a burn already on a brick', () => {
  const { game, collect, hit, park } = lanes(['#', '...3...3'], []);
  const [, burning, fresh] = game.bricks;
  collect('fireball');
  hit(burning);
  assert.ok(burning.burn);
  collect('explosive');
  hit(fresh);
  assert.ok(game.ball.impactBoost && !fresh.burn && game.explosiveCharges === 1);
  collect('accelerate');
  assert.deepEqual([game.explosiveCharges, game.ball.impactBoost, game.timers.fireball], [0, undefined, 0]);
  park();
  game.advance(6.01);
  assert.deepEqual([burning.hp, fresh.hp, game.rate(game.ball)], [1, 2, 1]);
  hit(fresh);
  assert.ok(!fresh.burn && game.ball.vy > 0);
});
