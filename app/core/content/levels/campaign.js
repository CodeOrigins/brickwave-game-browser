'use strict';

const CAMPAIGN_BOARDS = [
  {
    id: 'first-light',
    rows: [
      '.#.>####...',
      '.?##**###?.',
      '##2#####2##',
      '.##w#p#s##.',
      '..##...##..',
      '...c...#...'
    ]
  },
  {
    id: 'crosswinds',
    switchback: true,
    sideStepRow: 2,
    ghosts: [{ type: 'drifter', x: 100, y: 308, vx: 90 }],
    motion: [
      { row: 4, col: 5, axis: 'x', speed: -56 },
      { row: 6, col: 5, axis: 'x', speed: 72 }
    ],
    rows: [
      '.3.#.......',
      '#b..#......',
      'DDXXXXXXXXX',
      '..w2#p#2s..',
      '.###.X.###.',
      '##..#m#..l#',
      'e....?....#'
    ]
  },
  {
    id: 'nightfall',
    switchback: true,
    descending: [{ row: 6, col: 4 }, { row: 6, col: 6 }],
    ghosts: [
      { type: 'carrier', x: 140, y: 306, vx: 108 },
      { type: 'drifter', x: 560, y: 366, vx: -84 }
    ],
    motion: [
      { row: 3, col: 5, axis: 'x', speed: 72 },
      { row: 5, col: 0, axis: 'y', speed: -32 },
      { row: 5, col: 10, axis: 'y', speed: 32 }
    ],
    rows: [
      '###.#X#.###',
      '#R#..3..#R#',
      '.?..#p#..?.',
      '#.**.*.**.#',
      '.#2.BQe.2#.',
      'Ts#..2..#wT',
      '.f..h.l..m.'
    ]
  }
];

if (typeof module !== 'undefined') module.exports = CAMPAIGN_BOARDS;
