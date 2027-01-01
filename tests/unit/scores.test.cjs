'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { readRankings, saveScore } = require('../../app/core/interface/high-scores/storage.js');

function storage(raw = null) {
  return { getItem: () => raw, setItem: (_, value) => { raw = value; } };
}

test('retains the best ten, ties in entry order, with separate difficulties', () => {
  const db = storage();
  for (let i = 0; i < 11; i++) saveScore(() => db, 'relaxed', `Player ${i}`, i);
  assert.deepEqual(saveScore(() => db, 'relaxed', 'Too late', 1), { key: 'scoreLow' });
  assert.deepEqual(saveScore(() => db, 'relaxed', ' Second 10 ', 10), { key: 'scoreSaved', rank: 2 });
  saveScore(() => db, 'arcade', '', 200);
  const { rankings } = readRankings(() => db);
  assert.equal(rankings.relaxed.length, 10);
  assert.deepEqual(rankings.relaxed.slice(0, 2), [
    { name: 'Player 10', score: 10 }, { name: 'Second 10', score: 10 }
  ]);
  assert.equal(rankings.relaxed.at(-1).score, 2);
  assert.deepEqual(rankings.arcade, [{ name: '', score: 200 }]);
});

test('preserves unreadable data and does not report a failed write as saved', () => {
  const db = storage('{"relaxed":[null],"arcade":[]}');
  assert.deepEqual(saveScore(() => db, 'relaxed', 'Tester', 1), { key: 'scoreInvalid' });
  assert.equal(db.getItem(), '{"relaxed":[null],"arcade":[]}');
  assert.deepEqual(saveScore(() => { throw new DOMException('Blocked', 'SecurityError'); }, 'relaxed', '', 1),
    { key: 'scoreRead' });
  const before = storage();
  before.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); };
  assert.deepEqual(saveScore(() => before, 'arcade', '', 1), { key: 'scoreWrite' });
  assert.deepEqual(readRankings(() => before).rankings, { relaxed: [], arcade: [] });
});
