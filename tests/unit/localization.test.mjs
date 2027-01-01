import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { checkContent, loadContent } from '../../app/develop/tools/localization/check.mjs';

const reviewed = JSON.parse(readFileSync(new URL('../../app/develop/tools/localization/reviewed-english.json',
  import.meta.url), 'utf8'));

test('all shipped translations and illustrated Help match the reviewed English source', () => {
  const { errors } = checkContent(loadContent(), reviewed);
  assert.deepEqual(errors, []);
});

test('detects stale wording, missing Help and broken values independently of English fallback', () => {
  const content = loadContent();
  content.messagesByLanguage.en.finalScore = 'Total points: {score}';
  content.messagesByLanguage.vi.finalScore = 'Tổng điểm: {points}';
  delete content.messagesByLanguage.pl.lives.few;
  delete content.guideByLanguage.ja.touch.action;
  const { errors } = checkContent(content, reviewed);
  assert.ok(errors.some(error => error.endsWith('messages.finalScore needs English source review')));
  assert.ok(errors.includes('vi:messages.finalScore: placeholder mismatch'));
  assert.ok(errors.includes('pl:messages.lives.few: missing'));
  assert.ok(errors.includes('ja:help.touch.action: missing'));
});
