'use strict';

const LAB_CUES = {
  retro: {
    pin: [[0, .11, 380, 155, 'square', .07], [.064, .11, 255, 255, 'triangle', .16]],
    relay: [[0, .13, 330, 660, 'triangle', .22], [.07, .12, 990, 990, 'square', .065],
            [.14, .14, 1320, 1980, 'triangle', .18]],
    lift: [[0, .16, 265, 1840, 'triangle', .26], [.064, .09, 860, 1720, 'square', .052]],
    bank: [[0, .12, 1046, 1046, 'square', .073], [.064, .24, 1568, 1568, 'triangle', .21]]
  },
  modern: typeof MODERN_CUES === 'undefined' ? null : {
    pin: [ring(185, .19, .18, 0, 330), ring(555, .09, .12, .022)],
    relay: [drop(660, .16, .18, 0, 165), ...chime(.075, 1319, .23, .115)],
    lift: [drop(1420, .18, .22, 0, 530), drop(2130, .07, .2, 0, 795)],
    bank: [...chime(0, 784, .18, .135), ...chime(.064, 1175, .28, .12)]
  },
  realistic: typeof REALISTIC_CUES === 'undefined' ? null : {
    pin: [knock(244), ...strike(754, .093, .12, .018)],
    relay: [...strike(577, .118, .16), ...strike(1154, .104, .22, .077)],
    lift: [...strike(1348, .118, .15), ...strike(2019, .083, .145, .059)],
    bank: [...strike(932, .11, .19), ...strike(1397, .105, .23, .085)]
  },
  'tech-noir': typeof TECH_NOIR_CUES === 'undefined' ? null : {
    pin: [...girder(613, 0, .102, .088), ...piston(158, .047, .142)],
    relay: [...girder(381, 0, .085), ...girder(572, .063, .093), coil(143, 284, .147, .006)],
    lift: [steamJet(3270, .19, .217), coil(125, 651, .176), ...piston(137, .134)],
    bank: [...girder(792), ...plantHorn(392, .048, .237)]
  }
};

function drawExperiment(ctx, game) {
  const retro = display.art === RETRO;
  const { gold, ink, box, cap } = display.art.feature;
  const cyan = getComputedStyle(document.body).getPropertyValue('--aqua');
  ctx.save();
  ctx.lineWidth = 4;
  if (cap === 'round') ctx.lineCap = ctx.lineJoin = 'round';
  if (game.pad) {
    const { x, y, width } = game.pad;
    const left = x - width / 2;
    if (display.art === REALISTIC || display.art === TECH_NOIR) {
      ctx.save();
      ctx.translate(0, y - PADDLE_Y);
      display.art.drawPaddle(ctx, { x, width, timers: { magnet: 1 } });
      ctx.restore();
    } else if (retro) {
      rect(ctx, '#7e48cd', left, y, width, PADDLE_H);
      for (let i = 0; i < width; i += 8) rect(ctx, '#f7c3ff', left + i, y, 5, 5);
    } else {
      rounded(ctx, '#9961e6', left, y, width, PADDLE_H, 8);
      rounded(ctx, '#efcbff', left + 7, y + 1, width - 14, 4, 2);
    }
    ctx.strokeStyle = '#d7a0ff';
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    ctx.moveTo(x, y + 30);
    ctx.lineTo(game.x, y + 30);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(left + 2, y + 14);
    ctx.lineTo(left + 2, y + 23);
    ctx.lineTo(left + width - 2, y + 23);
    ctx.lineTo(left + width - 2, y + 14);
    ctx.moveTo(game.x - 9, y - 21);
    ctx.lineTo(game.x, y - 30);
    ctx.lineTo(game.x + 9, y - 21);
    ctx.stroke();
  }
  const ghost = game.spotter;
  if (ghost) {
    display.art.drawGhost(ctx, ghost, 0);
    waveArrow(ctx, ghost.x, ghost.y - 33, 0, cyan);
  }
  if (game.sweet) {
    box(ctx, gold, game.x - game.sweet, PADDLE_Y - 6, game.sweet * 2, 6, 3);
    waveArrow(ctx, game.x, PADDLE_Y + 35, 0, gold);
  }
  if (game.line && game.phase === 'playing') {
    ctx.setLineDash([12, 10]);
    ctx.strokeStyle = gold;
    ctx.beginPath();
    ctx.moveTo(0, game.line);
    ctx.lineTo(SIZE, game.line);
    ctx.stroke();
    box(ctx, ink, 9, game.line - 15, 130, 30, 9);
    sign(ctx, `SAFE ${game.score}`, 74, game.line + 1, cyan, retro ? '14px Wave' : 'bold 18px system-ui');
  }
  ctx.restore();
}
