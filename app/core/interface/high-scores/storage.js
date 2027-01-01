'use strict';

const SCORE_KEY = 'brickwave.scores.v1';
const USER_NAME_KEY = 'brickwave.user-name.v1';
const RANK_SIZE = 10;
const SCORE_MODES = ['relaxed', 'arcade'];
const SCORE_NAME_LENGTH = 24;

function cleanUserName(value) {
  return value.trim().slice(0, SCORE_NAME_LENGTH);
}

function readUserName(storage) {
  try {
    return { name: cleanUserName(storage().getItem(USER_NAME_KEY) ?? '') };
  } catch (error) {
    if (!(error instanceof DOMException)) throw error;
    return { name: '', error: 'nameRead' };
  }
}

function saveUserName(storage, name) {
  try {
    storage().setItem(USER_NAME_KEY, name);
  } catch (error) {
    if (!(error instanceof DOMException)) throw error;
    return 'nameWrite';
  }
}

function emptyRankings() {
  return { relaxed: [], arcade: [] };
}

function readRankings(storage) {
  let raw;
  try {
    raw = storage().getItem(SCORE_KEY);
  } catch (error) {
    if (!(error instanceof DOMException)) throw error;
    return { error: 'scoreRead' };
  }
  if (raw === null) return { rankings: emptyRankings() };
  const invalid = { error: 'scoreInvalid' };
  let rankings;
  try {
    rankings = JSON.parse(raw);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return invalid;
  }
  if (!rankings || !SCORE_MODES.every(mode => {
    const table = rankings[mode];
    return Array.isArray(table) && table.length <= RANK_SIZE && table.every((entry, i) =>
      entry && typeof entry.name === 'string' && entry.name === cleanUserName(entry.name) &&
      Number.isSafeInteger(entry.score) && entry.score >= 0 &&
      (!i || table[i - 1].score >= entry.score));
  })) return invalid;
  return { rankings };
}

function saveScore(storage, mode, name, score) {
  const { rankings, error } = readRankings(storage);
  if (error) return { key: error };
  const table = rankings[mode];
  const nextLower = table.findIndex(entry => entry.score < score);
  const index = nextLower === -1 ? table.length : nextLower;
  if (index >= RANK_SIZE) return { key: 'scoreLow' };
  table.splice(index, 0, { name: cleanUserName(name), score });
  table.length = Math.min(table.length, RANK_SIZE);
  try {
    storage().setItem(SCORE_KEY, JSON.stringify(rankings));
  } catch (error) {
    if (!(error instanceof DOMException)) throw error;
    return { key: 'scoreWrite' };
  }
  return { key: 'scoreSaved', rank: index + 1 };
}

if (typeof module !== 'undefined') module.exports = { readRankings, saveScore, SCORE_KEY, readUserName, saveUserName, USER_NAME_KEY };
