'use strict';

function steamJet(hz, length, gain, at = 0) {
  return [at, length, hz, hz * .23, 'noise', gain, .002, length * .56];
}

// The ram bottoms out before the valve has finished venting.
function piston(hz, at = 0, gain = .16) {
  return [
    [at, .128, hz * 1.84, hz, 'sine', gain, .001, .019],
    [at, .067, hz * 3.52, hz * 2.61, 'triangle', gain * .49, .0008, .008],
    steamJet(3270, .083, gain * .89, at + .003)
  ];
}

// Short flange chatter above a slower, slightly flexing steel web.
function girder(hz, at = 0, gain = .098, length = .14) {
  return [
    [at, length, hz * .982, hz, 'triangle', gain, .0007, .015],
    [at, length * .7, hz * 1.53, hz * 1.53, 'sine', gain * .76, .001],
    [at, length * .34, hz * 3.87, hz * 3.81, 'sine', gain * .46, .0006],
    steamJet(5700, .032, gain, at)
  ];
}

function coil(start, end, length, at = 0, gain = .105) {
  return [at, length, start, end, 'sawtooth', gain, .002, length * .31];
}

function plantHorn(hz, at, length, gain = .12) {
  return [
    [at, length, hz * .89, hz, 'triangle', gain, .013, .032],
    [at, length, hz * .95, hz * 1.014, 'sawtooth', gain * .36, .018, .043],
    [at, length * .8, hz * 1.49, hz * 1.5, 'sine', gain * .62, .011, .027],
    steamJet(2280, length * .5, gain * .65, at)
  ];
}

const INDUSTRIAL_CUES = {
  launch: [...piston(132), steamJet(5930, .167, .18), coil(87, 224, .118, .021, .069),
    ...girder(625, .036, .073, .102)],
  wall: [...girder(957, 0, .077, .074)],
  paddle: [...piston(86, 0, .198), ...girder(373, .003, .083, .093)],
  armor: [...girder(473, 0, .133, .248), ...piston(141, .006, .116)],
  brick: [...girder(742, 0, .083, .072), coil(246, 107, .063, 0, .085), steamJet(3910, .067, .109, .011)],
  catch: [...girder(543, 0, .096, .095), ...piston(149, .081), ...plantHorn(294, .082, .246, .089)],
  drifter: [coil(235, 73, .186), steamJet(3780, .19, .14), ...girder(316, .083, .079)],
  carrier: [...girder(681), ...plantHorn(392, .054, .243)],
  blast: [...piston(64, 0, .212), steamJet(1660, .294, .28), ...girder(187, .027, .104, .295),
    steamJet(5220, .166, .124, .071)],
  'impact-blast': [...girder(329, 0, .109, .173), steamJet(6800, .122, .17), ...piston(74, .016, .189)],
  'fire-burst': [steamJet(4860, .273, .27), coil(145, 69, .234, .006, .113), steamJet(1710, .192, .195, .052)],
  fuse: [steamJet(7100, .177, .176), coil(192, 891, .158, .008)],
  flip: [...girder(563, 0, .1, .089), ...girder(849, .056, .101, .105), coil(189, 428, .122, .012, .07)],
  slide: [...piston(116), steamJet(2700, .221, .182), coil(99, 161, .152, .02, .072), ...girder(291, .126)],
  descend: [...piston(75, .075, .187), ...girder(252, .093, .102, .187)],
  deliver: [...girder(389), ...plantHorn(247, .045, .237), ...plantHorn(370, .207, .301)],
  'parcel-late': [coil(244, 77, .236), ...piston(109, .131)],
  rebuild: [...girder(377, 0, .089, .073), ...girder(489, .045, .093, .102), ...piston(144, .104)],
  warp: [steamJet(4680, .23, .18), coil(113, 1150, .102), coil(1130, 124, .169, .077), ...piston(91, .141)],
  repair: [...girder(712), ...girder(1068, .072, .084, .197), steamJet(2710, .119, .124, .085)],
  laser: [coil(1530, 147, .078, 0, .098), steamJet(7270, .071, .149)],
  hold: [...piston(104), coil(312, 118, .212, .012, .082)],
  shield: [...girder(289), ...plantHorn(330, .032, .234)],
  lightning: [steamJet(8130, .145, .217), coil(2310, 235, .11), steamJet(4730, .131, .176, .04), ...piston(92, .06)],
  hazard: [...piston(79), ...plantHorn(139, .018, .192), ...plantHorn(104, .148, .25)],
  open: [steamJet(2180, .26, .211), coil(72, 194, .204), ...girder(527, .134)],
  warning: [...plantHorn(349, 0, .127), ...plantHorn(349, .155, .127), ...plantHorn(262, .31, .163)],
  close: [coil(179, 58, .15), steamJet(3080, .121, .164), ...piston(71, .073, .19)],
  escape: [...girder(426), steamJet(3600, .256, .189), ...plantHorn(220, .074, .236), ...plantHorn(440, .249, .293)],
  miss: [coil(291, 57, .263), steamJet(1710, .189, .18), ...piston(73, .105)],
  clear: [...piston(127), ...girder(493, .031), ...plantHorn(196, .095, .237), ...plantHorn(294, .248, .318)],
  loss: [...piston(88), ...plantHorn(147, .036, .331), ...plantHorn(98, .224, .441), coil(92, 41, .315, .42)],
  win: [...girder(586), ...plantHorn(196, .036, .295), ...plantHorn(247, .175, .274),
    ...plantHorn(294, .318, .266), ...plantHorn(392, .486, .412), steamJet(3420, .234, .142, .49)]
};
