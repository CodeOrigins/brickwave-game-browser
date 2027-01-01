'use strict';

const SCORING = {
  scoreLayer(brick) {
    // Repairs restore hit points, not awards for layers already removed.
    if (brick.layerPaid || (brick.type === 'backfill' && brick.hp > brick.bestHp)) return;
    this.score += 50;
    if (brick.type === 'regenerating') brick.layerPaid = true;
  },

  scoreBreak(firstBreak) {
    if (firstBreak) this.score += 100;
  },

  scorePickup(hazard) {
    if (!hazard) this.score += 100;
  },

  scoreDelivery() {
    const points = 400;
    this.score += points;
    return points;
  }
};

if (typeof module !== 'undefined') module.exports = SCORING;
