import assert from 'node:assert/strict';

export const localeTags = 'en pl zh-Hans es hi fr pt-PT id de ja vi it tr nl-BE nl-NL da et fi is nb nn sv'.split(' ');

// This exercises the real Apply handler and Help renderer, not the OS input path.
export async function verifyLocalizedHelp(b) {
  const checks = await b.evaluate(`(() => {
    const original = language;
    const tags = [...languageSelect.options].map(option => option.value);
    const select = tag => {
      languageSelect.value = tag;
      document.querySelector('#apply-language').click();
      prepareGuide(display.art, display.motion);
    };
    const result = [];
    for (const tag of tags) {
      select(tag);
      const source = guideByLanguage[tag];
      const cards = [...guideCards].map(([id, [title, body]]) => {
        const raw = (touchMode ? source.touch?.[id] : undefined) ?? source[id];
        const heading = Array.isArray(raw) ? raw[0] :
          Array.isArray(source[id]) ? source[id][0] : messagesByLanguage[tag][id];
        return title.textContent === heading && body.textContent === (Array.isArray(raw) ? raw[1] : raw) &&
          guideScenes.get(id).getContext('2d').getImageData(0, 0, 206, 84).data.some(Boolean);
      });
      result.push([tag, language, cards.length, cards.filter(Boolean).length]);
    }
    select(original);
    return result;
  })()`);
  assert.deepEqual(checks.map(([tag]) => tag).sort(), [...localeTags].sort());
  for (const [tag, selected, count, rendered] of checks) assert.deepEqual([selected, count, rendered], [tag, 42, 42]);
  return checks.map(([tag]) => tag);
}
