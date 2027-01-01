'use strict';

function labExperiments({ Game, SIZE, RADIUS, PADDLE_Y, BRICK_W, BRICK_H, EFFECT_OBJECTS }) {
  class Trial extends Game {
    constructor(cue, board) {
      super(cue, () => board.draw ?? .5, board.next ? [board, board.next] : [board]);
    }

    get canChooseMode() {
      return this.phase === 'ready';
    }

    ready(reason) {
      super.ready(reason);
      this.lastScore = 0;
      for (const { type, x = SIZE / 2, y = 535 } of this.boards[this.level].opening ?? []) {
        this.spawn(x, y, type);
      }
    }

    action() {
      if (this.phase === 'ready') {
        this.reason = 'start';
        this.lastScore = 0;
      }
      super.action();
    }

    finish(reason, from) {
      if (reason === 'escape') return super.finish(reason, from);
      const points = this.score;
      this.restart();
      this.reason = reason;
      this.lastScore = points;
      this.cue(reason, from);
    }
  }

  class RepeatPower extends Trial {
    ready(reason) {
      super.ready(reason);
      this.replay = null;
    }

    collect(drop) {
      super.collect(drop);
      if (drop.type === 'discharge') this.replay = null;
      if (drop.type === this.boards[this.level].id) this.replay = drop.type;
    }

    replaceEffect(type) {
      if (type !== this.replay && EFFECT_OBJECTS[type] && EFFECT_OBJECTS[type] === EFFECT_OBJECTS[this.replay]) {
        this.replay = null;
      }
      super.replaceEffect(type);
    }
    hitPaddle(ball) {
      // A portal still open on approach closes on this return, not the next one.
      const type = this.replay;
      const spent = type && !(type === 'explosive' ? this.explosiveCharges : this.timers[type]);
      if (!super.hitPaddle(ball)) return false;
      if (spent) this.activateEffect(type);
      return true;
    }
  }

  class RelayPad extends Trial {
    ready(reason) {
      super.ready(reason);
      this.pad = null;
    }

    action() {
      if (this.phase !== 'playing') return super.action();
      if (this.pad || this.ball.y > PADDLE_Y - RADIUS) return;
      this.pad = { x: this.x, y: PADDLE_Y, width: this.width };
      this.cue('pin', this.pad);
    }

    hitPaddle(ball) {
      const pad = this.pad;
      this.pad = null;
      if (!pad || Math.abs(ball.x - pad.x) > pad.width / 2 + RADIUS) return super.hitPaddle(ball);
      ball.x = this.x;
      ball.y = PADDLE_Y - RADIUS;
      this.aim(0, ball);
      this.cue('relay', { x: ball.x, y: ball.y, fromX: pad.x });
      return true;
    }

    get status() {
      return this.pad ? 'Pad pinned' : 'Pin ready';
    }
  }

  class Spotter extends Trial {
    ready(reason) {
      super.ready(reason);
      this.lift = true;
    }

    get spotter() {
      return this.lift ? { x: this.x, y: 222, radius: 16 } : null;
    }

    moveBall(ball, dt) {
      super.moveBall(ball, dt);
      const ghost = this.spotter;
      if (this.phase !== 'playing' || !ghost || ball.vy >= 0 ||
          Math.hypot(ball.x - ghost.x, ball.y - ghost.y) > ghost.radius + RADIUS) return;
      this.lift = false;
      this.aim(0, ball);
      this.cue('lift', ball);
    }

    hitPaddle(ball) {
      if (!super.hitPaddle(ball)) return false;
      this.lift = true;
      return true;
    }

    get status() {
      return this.lift ? 'Lift ready' : 'Lift used';
    }
  }

  class Bullseye extends Trial {
    ready(reason) {
      super.ready(reason);
      this.sweet = 16;
      this.drilled = null;
    }

    hitPaddle(ball) {
      if (!super.hitPaddle(ball)) return false;
      this.drilled = null;
      if (Math.abs(ball.x - this.x) <= this.sweet) {
        const hits = this.bricks.filter(b => b.hp && ball.x >= b.x && ball.x <= b.x + BRICK_W);
        this.drilled = hits.length;
        this.cue('lightning', { hits });
        for (const brick of hits) this.damage(brick);
      }
      return true;
    }

    get status() {
      return this.drilled === null ? 'Aim center' : `Drilled: ${this.drilled}`;
    }
  }

  class CashOut extends Trial {
    ready(reason) {
      super.ready(reason);
      this.line = 400;
      this.streak = this.pot = 0;
    }

    damage(brick) {
      this.pot += 100 * ++this.streak;
      super.damage(brick);
    }

    action() {
      if (this.phase !== 'playing') return super.action();
      if (!this.pot || this.ball.y > this.line) return;
      this.score += this.pot;
      this.streak = this.pot = 0;
      this.cue('bank', this.ball);
    }

    finish(reason, from) {
      if (reason === 'clear') this.score += this.pot;
      super.finish(reason, from);
    }

    get status() {
      return `Bonus: ${this.pot}`;
    }
  }

  const empty = '...........';
  const field = (bottom = '.......#...', above = empty) => ['..#........', empty, empty, above, bottom];
  const splash = field('......23#3.');
  const feature = (id, name, how, task, setup = {}) =>
    ({ list: 'features', id, name, how, task, rows: field(), rules: Trial, ...setup });
  const pickup = (id, name, how, task, setup = {}) =>
    feature(id, name, how, task, { opening: [{ type: id }], ...setup });
  const repeatable = (id, name, how, task, setup) => {
    const hint = id === 'explosive' ? 'After both blasts, your next paddle return reloads both.' :
      'Once it ends, your next paddle return restores it in full.';
    return pickup(id, name, how, `${task} ${hint}`, { rules: RepeatPower, ...setup });
  };
  const ghost = type => ({ ghosts: [{ type, x: 346, y: 306, vx: 76 }] });
  const features = [
    repeatable('wide', 'Wide', 'Widens the paddle temporarily.', 'Stay at center to catch the green pickup.'),
    repeatable('slow', 'Slow', 'Slows the ball temporarily.', 'Compare the rise before and after the center catch.'),
    repeatable('pierce', 'Pierce', 'Passes through only on the last hit.', 'Catch at center. Strip the bands, then aim back through both rows.',
      { rows: field('.......2...', '.......#...') }),
    pickup('multiball', 'Multiball', 'Splits a ball up to a total of three.', 'Stay centered for the pickup. Keep at least one ball live.'),
    repeatable('laser', 'Laser', 'Click or Space fires two shots while active.', 'Catch at center, then fire at the two center columns.',
      { rows: field('....#.#...#', '....#.#....') }),
    repeatable('magnet', 'Magnet', 'Holds a return. Move to aim; click or Space releases.', 'Catch at center, then follow the ball right.'),
    repeatable('shield', 'Shield', 'A temporary floor rebounds a missed ball.', 'Catch at center and let the ball miss the paddle.'),
    repeatable('fireball', 'Fireball', 'For 8s, ignite only the brick struck. Damage at 2s and 5s.', 'Catch at center. Watch the rebound, then count the bars.',
      { rows: splash }),
    pickup('lightning', 'Lightning', 'Strikes up to four breakable targets.', 'Stay centered for the pickup; watch four columns flash.',
      { rows: field('..#.#.#.##.') }),
    pickup('life', 'Extra Life', 'Adds a heart, up to five.', 'Stay centered from Launch and watch the life count increase.'),
    repeatable('portal', 'Escape Portal', 'The right exit closes on return or timeout.',
      'Catch at center, then steer all the way right.',
      { next: { name: 'Safe landing', rows: field() } }),
    pickup('courier', 'Courier', 'Deliver at the left hatch before the next return for bonus points.',
      'Catch at center, steer hard left, then race back to defend the return.'),
    repeatable('explosive', 'Explosive', 'Two blasts hit the target and neighbours, then speed up the ball.',
      'Catch at center. Watch the cluster.', { rows: splash }),
    pickup('shrink', 'Shrink', 'Temporarily narrows the paddle.', 'Stay centered to catch the red drop. Try a return with the narrow paddle.'),
    pickup('accelerate', 'Accelerate', 'Temporarily speeds up the ball.', 'Catch the red drop at center. Watch the ball speed up.'),
    pickup('discharge', 'Discharge', 'Strips beneficial rally effects.', 'Catch both drops at center. Watch Wide disappear.',
      { opening: [{ type: 'wide', y: 550 }, { type: 'discharge', y: 504 }] }),
    feature('ordinary', 'Ordinary', 'One hit breaks a plain brick. Paddle edges aim returns.', 'Serve center. Break the brick and try Repeat.',
      { rows: [empty, empty, empty, empty, '.......#...'] }),
    feature('armored', 'Armored', 'The silver bands take one hit before the brick can break.', 'Serve center and watch the bands come off.',
      { rows: field('.......2...') }),
    feature('reinforced', 'Reinforced', 'Each normal hit removes one of three layers.', 'Serve center and count the bars after impact.',
      { rows: field('.......3...') }),
    feature('indestructible', 'Indestructible', 'X barriers rebound the ball without taking damage.', 'Serve center into the X, then aim around it.',
      { rows: field('.......X...') }),
    feature('explosive-brick', 'Explosive Brick', 'A broken explosive brick can chain through nearby bricks.',
      'Serve center into the marked brick and watch the chain, without a pickup.', { rows: field('......**3..') }),
    feature('regenerating', 'Regenerating', 'If not finished in time, its lost layer grows back.',
      'Serve center; keep the ball live without hitting the same brick for seven seconds.', { rows: field('.......R...') }),
    feature('teleporter', 'Teleporter', 'A ball entering one mouth exits the paired mouth.',
      'Serve center into the right mouth. Track the ball on the left.', { rows: field('..T....T...') }),
    feature('descending', 'Descending Bricks', 'Every paddle contact moves the marked bricks down a row. At the striped line they cost a life and reset.',
      'Serve from center to break the target. To try the penalty, serve from the far left and keep returning straight off the X bricks.',
      { rows: [...Array(12).fill(empty), 'XXXX..#....'], descending: [{ row: 12, col: 6 }] }),
    feature('mystery', 'Mystery', 'Every mystery brick offers a pickup.', 'Serve center into the question mark and catch the drop.',
      { rows: field('.......?...') }),
    feature('fuse', 'Fuse Wire', 'Hit an arrow to burn along its row. Gaps stop the flame.',
      'Serve center to burn left. On reset try a shot that cuts the wire first.',
      { rows: ['...>####...', empty, empty, empty, '.######<...'] }),
    feature('backfill', 'Backfill (Single)', 'Catch a red shard to restore its brick. Dodge to keep the damage.',
      'Serve center, then follow the shard once. On reset, defend the return instead.', { rows: field('.......B...') }),
    feature('backfill-multi', 'Backfill (Multi)', 'Any shard restores all three layers, even after destruction.',
      'Serve center to chip it. Then steer under the shard and watch all bars refill.', { rows: field('.......Q...') }),
    feature('horizontal', 'Horizontal Travel', 'A travelling brick keeps its normal damage rules.',
      'Launch and watch the banded brick slide sideways; aim at its moving face.',
      { rows: field('.......2...'), motion: [{ row: 4, col: 7, axis: 'x', speed: -56 }] }),
    feature('vertical', 'Vertical Travel', 'Brick travel can also be vertical.',
      'Launch and watch the banded brick move up from its initial row.',
      { rows: field('.......2...'), motion: [{ row: 4, col: 7, axis: 'y', speed: -56 }] }),
    feature('expanding', 'Expanding Travel', 'A cleared blocker gives the slider more room.',
      'Serve center to break the plain blocker. Watch the banded brick move into its lane.',
      { rows: field('.....X2#...'), motion: [{ row: 4, col: 6, axis: 'x', speed: 64 }] }),
    feature('moving-barrier', 'Moving Barrier', 'A moving X can block and deflect a shot.',
      'Serve center into the path of the X, then try a bank shot.',
      { rows: field('........X..'), motion: [{ row: 4, col: 8, axis: 'x', speed: -48 }] }),
    feature('moving-teleporters', 'Moving Paired Teleporters', 'The ball exits where the partner is now.',
      'Serve center and track both moving mouths and the exit point.',
      { rows: field('..T.....T..'), motion: [{ row: 4, col: 2, axis: 'x', speed: 54 },
        { row: 4, col: 8, axis: 'x', speed: -48 }] }),
    feature('drifter', 'Drifter', 'Contact deflects and briefly speeds up the ball; the ghost disappears.',
      'Serve center into its path. Get ready for the faster return.', ghost('drifter')),
    feature('carrier', 'Carrier', 'Like Drifter, but contact guarantees a beneficial drop.',
      'Serve center into its path. Follow the pickup if you can still make the return.', ghost('carrier')),
    feature('switchback', 'Switchback', 'X or right-click reverses horizontal motion. Three returns recharge it.',
      'Serve, then flip at any height. Make three returns and flip again.',
      { switchback: true, rows: ['..#..#..#..', '.#*.#*#.*#.', '..#.....#..', empty, '...X...X...'] }),
    feature('step', 'Side Step', 'Two returns earn a shift. C or middle-click moves the left shutter.',
      'Return two shots into the wall. Open it and aim through the left gap; try closing and reopening it.',
      { sideStepRow: 2, rows: ['.#.#.......', empty, 'DDXXXXXXXXX'] })
  ];
  const proposals = [
    {
      id: 'relay', name: 'Relay Pad', rules: RelayPad,
      how: 'Click or Space pins a pad. Its catch fires up from your paddle.',
      task: 'Launch from center. Pin far right, then race far left.',
      rows: ['##...#...##', '*#..#*#..#*', '...........', '...#...#...']
    },
    {
      id: 'spotter', name: 'Spotter', rules: Spotter,
      how: 'Your ghost lifts rising shots straight up.',
      task: 'Serve center. Slide the ghost under the right star.',
      rows: ['..##..#*#..', '..*#.......']
    },
    {
      id: 'bullseye', name: 'Bullseye', rules: Bullseye,
      how: 'Catch on the gold center to drill the column above.',
      task: 'Serve center. Line up just short of the right wall.',
      rows: ['..#......#.', '.........#.', '...#.....#.', '...........', '.......#...']
    },
    {
      id: 'cash', name: 'Cash Out', rules: CashOut,
      how: 'Hits grow a bonus. A miss loses it. A clear banks it.',
      task: 'After a hit, click or Space above gold to bank early.',
      rows: ['...#...#...', '....#.#....', '...........', '...#...#...']
    }
  ];
  return [...features, ...proposals.map(proposal => ({ ...proposal, list: 'proposals' }))];
}

if (typeof module !== 'undefined') module.exports = labExperiments(require('../../core/logic/engine/game.js'));
