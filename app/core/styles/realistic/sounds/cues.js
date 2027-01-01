'use strict';

// An impact excites short, inharmonic modes; the lowest one rings longest.
function strike(hz, gain, length, at = 0, ratio = 2.71) {
  return [
    [at, length, hz * 1.04, hz, 'sine', gain, .001, .008],
    [at, length * .62, hz * ratio, hz * ratio, 'sine', gain * .58, .001],
    [at, length * .31, hz * 4.19, hz * 4.1, 'sine', gain * .31, .0008]
  ];
}

function grit(at, hz, length, gain) {
  return [at, length, hz, hz * .32, 'noise', gain, .001];
}

function knock(hz, at = 0, gain = .16) {
  return [at, .12, hz * 2.8, hz, 'sine', gain, .001, .022];
}

const REALISTIC_CUES = {
  launch: [knock(237), ...strike(1117, .09, .16, .009), grit(0, 5300, .039, .13)],
  wall: [...strike(1241, .074, .069), ...strike(286, .029, .041)],
  paddle: [knock(121, 0, .203), ...strike(598, .081, .104), grit(0, 3500, .034, .1)],
  armor: [...strike(918, .118, .24), ...strike(1432, .048, .115), grit(0, 6100, .038, .096)],
  brick: [knock(412, 0, .101), grit(0, 2690, .085, .18), ...strike(2123, .041, .047, .012),
    grit(.022, 3800, .079, .108)],
  catch: [...strike(1888, .095, .062), knock(351, .082, .109), ...strike(974, .093, .244, .082)],
  drifter: [[0, .23, 318, 702, 'triangle', .147], ...strike(1204, .06, .098, .04)],
  carrier: [...strike(866, .117, .2), ...strike(1298, .108, .27, .092)],
  blast: [[0, .32, 155, 47, 'sine', .205, .002, .085], grit(0, 1330, .24, .23), grit(.016, 5120, .151, .084)],
  'impact-blast': [knock(87), [0, .28, 109, 52, 'sine', .105, .004, .061],
    grit(.003, 1780, .177, .196), ...strike(269, .067, .21, .035)],
  'fire-burst': [grit(0, 6800, .13, .18), [0, .216, 542, 128, 'sine', .148], grit(.063, 2100, .166, .132)],
  fuse: [grit(0, 3800, .16, .16), [0, .192, 420, 1880, 'triangle', .126]],
  flip: [...strike(1168, .103, .092), ...strike(584, .123, .166, .058)],
  slide: [knock(216), grit(.007, 2860, .176, .15), ...strike(325, .12, .113, .108)],
  descend: [knock(91, .075), ...strike(602, .069, .18, .091)],
  deliver: [...strike(698, .135, .21), ...strike(1046, .139, .24, .094), ...strike(1397, .115, .29, .19)],
  'parcel-late': [knock(183), ...strike(271, .094, .24, .046)],
  rebuild: [...strike(487, .09, .14), ...strike(965, .096, .19, .062), grit(.023, 3410, .09, .092)],
  warp: [[0, .163, 2180, 380, 'sine', .124], ...strike(1613, .095, .24, .081)],
  repair: [...strike(813, .11, .14), ...strike(1218, .094, .19, .082)],
  laser: [[0, .09, 3870, 1107, 'sine', .096], grit(0, 4910, .03, .082)],
  hold: [knock(321), ...strike(568, .09, .21, .019)],
  shield: [...strike(738, .119, .24), ...strike(1476, .055, .205, .053)],
  lightning: [grit(0, 6750, .171, .19), knock(177), ...strike(2504, .054, .116, .014)],
  hazard: [knock(125), ...strike(261, .117, .227), ...strike(196, .129, .257, .112)],
  open: [...strike(998, .117, .182), ...strike(1496, .119, .268, .104)],
  warning: [...strike(1822, .099, .114), ...strike(1822, .099, .114, .152), ...strike(1358, .102, .11, .304)],
  close: [knock(205), ...strike(395, .108, .153, .036)],
  escape: [knock(198), ...strike(784, .118, .21, .06), ...strike(1175, .12, .242, .148), ...strike(1568, .112, .311, .28)],
  miss: [[0, .241, 263, 79, 'triangle', .145], ...strike(366, .079, .141, .077)],
  clear: [...strike(784, .114, .221), ...strike(988, .117, .248, .103), ...strike(1568, .115, .282, .215)],
  loss: [...strike(494, .104, .32), ...strike(392, .101, .28, .14), ...strike(247, .13, .4, .32), knock(106, .32)],
  win: [...strike(784, .113, .21), ...strike(1175, .126, .22, .12), ...strike(1568, .103, .261, .21),
    ...strike(1319, .105, .25, .32), ...strike(1976, .095, .43, .5), ...strike(988, .091, .475, .5)]
};
