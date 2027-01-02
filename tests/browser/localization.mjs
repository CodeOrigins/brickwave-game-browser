import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { entry, looks, withChrome } from './chrome.mjs';
import { pickLab } from './lab-ui.mjs';
import { localeTags as tags, verifyLocalizedHelp } from './localized-help.mjs';
import { center, emulate, tap, touch, touchPoint } from './touch-input.mjs';

const [directory, scope = 'journey'] = process.argv.slice(2);
assert.ok(directory && ['journey', 'matrix'].includes(scope),
  'Usage: node tests\\browser\\localization.mjs new-evidence-directory [journey|matrix]');
mkdirSync(directory);
const representative = ['de', 'pl', 'hi', 'vi', 'zh-Hans', 'ja'];
const report = { entry, scope, tags };
const capture = async (b, name) => writeFileSync(join(directory, `${name}.png`), await b.screenshot());
const active = b => b.evaluate('document.activeElement.id');
const domText = (b, selector) => b.evaluate(`document.querySelector(${JSON.stringify(selector)}).textContent`);
const settleLayout = b => b.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))');

async function until(b, expression) {
  for (let i = 0; i < 100; i++) {
    if (await b.evaluate(expression)) return;
    await wait(25);
  }
  throw new Error(`Browser condition not reached: ${expression}`);
}

async function tabTo(b, id) {
  for (let i = 0; i < 16; i++) {
    if (await active(b) === id) return;
    await b.press('Tab');
  }
  assert.fail(`Cannot reach ${id} by Tab`);
}

function checkResources(b) {
  assert.deepEqual(b.errors, []);
  assert.ok(b.resources.length && b.resources.every(r => r.protocol === 'file:' && r.finished && r.status === 200),
    'Expected successful local requests only');
}

async function choices(b, tag) {
  const state = await b.evaluate(`(() => {
    const entries = [...languageSelect.options].map(option => {
      const suffix = ' (' + languageNames[option.value][1] + ')';
      return { tag: option.value, label: option.text, hasNative: option.text.endsWith(suffix),
        name: option.text.slice(0, -suffix.length) };
    });
    const collator = new Intl.Collator(document.documentElement.lang);
    return { entries, selected: languageSelect.value, lang: document.documentElement.lang,
      sorted: entries.every((e, i) => !i || collator.compare(entries[i - 1].name, e.name) <= 0) };
  })()`);
  assert.deepEqual([state.lang, state.selected, state.sorted], [tag, tag, true]);
  assert.deepEqual(state.entries.map(x => x.tag).sort(), [...tags].sort());
  assert.ok(state.entries.every(x => x.hasNative) && new Set(state.entries.map(x => x.label)).size === tags.length);
  return state.entries;
}

async function revealChoice(b, tag) {
  const selector = `#player-language option[value="${tag}"]`;
  await b.evaluate('languageSelect.scrollIntoView({ block: "center", behavior: "instant" })');
  await b.evaluate(`(() => {
    const option = document.querySelector(${JSON.stringify(selector)});
    const row = option.getBoundingClientRect();
    const box = languageSelect.getBoundingClientRect();
    languageSelect.scrollTop += (row.top + row.height / 2) - (box.top + box.height / 2);
  })()`);
  await settleLayout(b);
  return selector;
}

async function mouseSelect(b, tag) {
  await b.evaluate('languageSelect.focus({ preventScroll: true })');
  const selector = await revealChoice(b, tag);
  const box = await b.rect(selector);
  const hit = await b.evaluate(`(() => {
    const el = document.elementFromPoint(${center(box).x}, ${center(box).y});
    return el?.matches('#player-language option') ? el.value : el?.outerHTML.slice(0, 100);
  })()`);
  assert.equal(hit, tag, `Mouse choice must be visible before clicking at ${box.x},${box.y}`);
  await b.click(selector);
  assert.equal(await b.evaluate('languageSelect.value'), tag, 'Mouse choice');
  await b.evaluate('document.querySelector("#apply-language").scrollIntoView({block:"nearest"})');
  await b.click('#apply-language');
  return choices(b, tag);
}

function preserved(b) {
  return b.evaluate(`({
    game: JSON.stringify(game), capture, locked: !!document.pointerLockElement,
    target, name: userName, mute: !sound.enabled, look: document.body.dataset.look,
    saved: [OPTIONS_KEY, USER_NAME_KEY, SCORE_KEY].map(key => localStorage.getItem(key))
  })`);
}

async function journey() {
  const profile = mkdtempSync(join(process.cwd(), '.playtest-language-'));
  const syntheticName = 'Test あ Ż';
  const scores = JSON.stringify({ relaxed: [], arcade: [
    { name: 'Earlier Test', score: 1234567 }, { name: 'Later Test', score: 1234567 }
  ] });
  try {
    await withChrome(async b => {
      report.browser = b.product;
      await b.resize(800, 600);
      await b.send('Network.setUserAgentOverride', {
        userAgent: await b.evaluate('navigator.userAgent'), acceptLanguage: 'de-DE,de'
      });
      await b.open();
      report.fresh = await b.evaluate('[location.protocol, navigator.onLine, navigator.language, language]');
      assert.deepEqual(report.fresh, ['file:', false, 'de-DE', 'en']);
      await tabTo(b, 'options-open');
      await b.press('Enter');
      const english = report.english = await choices(b, 'en');
      const labels = Object.fromEntries(english.map(e => [e.tag, e.label]));
      assert.equal(labels.en, 'English (English)');
      assert.equal(labels['zh-Hans'], 'Simplified Chinese (简体中文)');
      assert.match(labels['nl-BE'], /^Dutch \(Belgium\).*Nederlands \(België\)/);
      assert.match(labels['nl-NL'], /^Dutch \(Netherlands\).*Nederlands \(Nederland\)/);
      assert.equal(labels.nb, 'Norwegian Bokmål (Norsk bokmål)');
      assert.equal(labels.nn, 'Norwegian Nynorsk (Norsk nynorsk)');
      assert.ok(english.findIndex(e => e.tag === 'de') < english.findIndex(e => e.tag === 'es'));
      await tabTo(b, 'player-language');
      const beforeSelection = await preserved(b);
      await b.press('Home');
      for (let i = 0; i < english.findIndex(e => e.tag === 'pl'); i++) await b.press('ArrowDown');
      assert.deepEqual(await b.evaluate('[languageSelect.value, language]'), ['pl', 'en']);
      assert.deepEqual(await preserved(b), beforeSelection);
      await tabTo(b, 'apply-language');
      await b.press('Space');
      const polish = report.polish = await choices(b, 'pl');
      const spanish = polish.findIndex(e => e.label === 'Hiszpański (Español)');
      const german = polish.findIndex(e => e.label === 'Niemiecki (Deutsch)');
      assert.ok(spanish >= 0 && german > spanish);
      assert.deepEqual(await preserved(b), beforeSelection);
      assert.equal(await active(b), 'apply-language');
      report.plurals = await b.evaluate('[1, 2, 5, 1.5].map(count => text("lives", undefined, count))');
      assert.deepEqual(report.plurals, ['1 życie', '2 życia', '5 żyć', '1,5 życia']);
      await capture(b, 'polish-keyboard-list');
      await b.press('Escape');
      assert.equal(await active(b), 'options-open');

      await b.chooseOptions({ style: 'realistic', mode: 'arcade' });
      await b.click('#options-open');
      await b.click('#player-name');
      await b.send('Input.insertText', { text: syntheticName });
      await b.click('#options-dialog [autofocus]');
      await b.evaluate(`localStorage.setItem(SCORE_KEY, ${JSON.stringify(scores)})`);
      await b.press('KeyM');
      await b.press('Space');
      await until(b, 'game.phase === "playing"');
      await b.press('KeyP');
      await until(b, 'game.phase === "paused" && !document.pointerLockElement');
      const frozen = await preserved(b);
      assert.deepEqual([frozen.name, frozen.mute, frozen.look, frozen.saved[2]], [syntheticName, true, 'realistic', scores]);
      await b.click('#options-open');
      assert.ok(await b.evaluate('playerName.disabled && choices.every(button => button.disabled)'));
      const changed = await mouseSelect(b, 'hi');
      assert.ok(changed.find(e => e.tag === 'hi').label.endsWith('(हिन्दी)'));
      await b.press('KeyP');
      await b.press('KeyM');
      await b.press('KeyL');
      await b.click('#options-dialog [autofocus]');
      assert.equal(await b.evaluate('optionsDialog.open'), false, 'Done stays reachable after Apply');
      assert.equal(await active(b), 'board');
      assert.deepEqual(await preserved(b), frozen);
      assert.equal(await domText(b, '#message'), await b.evaluate('messagesByLanguage.hi.paused'));
      assert.equal(await b.evaluate('pauseButton.hasAttribute("data-resume")'), true);
      await capture(b, 'hindi-paused');
      await b.click('#scores-open');
      assert.equal(await b.evaluate('scoresDialog.open && scoreMode.value'), 'arcade');
      report.ranks = await b.evaluate(`[...document.querySelectorAll('#ranking-list li')].map(
        li => [...li.children].map(n => n.textContent))`);
      assert.deepEqual(report.ranks, [['Earlier Test', '12,34,567'], ['Later Test', '12,34,567']]);
      await capture(b, 'hindi-scores');
      await b.press('Escape');
      await b.click('#help-open');
      await b.click('#guide-nav button:nth-child(4)');
      assert.ok(await b.evaluate('guideScroll.scrollTop > 0'));
      await capture(b, 'hindi-paused-help');
      report.desktopHelp = await verifyLocalizedHelp(b);
      await b.press('Escape');
      assert.deepEqual(await preserved(b), frozen);
      await b.press('KeyP');
      await until(b, 'game.phase === "playing" && !document.pointerLockElement');
      checkResources(b);
      report.pausePreserved = true;
    }, { profile });

    await withChrome(async b => {
      await b.open();
      report.reopened = await b.evaluate(`[language, game.phase, game.level, game.score, game.lives,
        game.mode, document.body.dataset.look, userName, localStorage.getItem(SCORE_KEY)]`);
      assert.deepEqual(report.reopened, ['hi', 'ready', 0, 0, 3, 'arcade', 'realistic', syntheticName, scores]);
      await b.evaluate('localStorage.setItem(LANGUAGE_KEY, "pt-BR")');
    }, { profile });
    await withChrome(async b => {
      await b.resize(1024, 768);
      await b.open();
      report.invalid = await b.evaluate('[language, languageStorageStatus.textContent, localStorage.getItem(LANGUAGE_KEY)]');
      assert.deepEqual(report.invalid, ['en', 'The saved language is unsupported. Using English.', 'pt-BR']);
      report.controlledFallback = await b.evaluate(`(() => {
        applyLanguage('pl');
        const old = messagesByLanguage.pl.launch, lives = messagesByLanguage.pl.lives.few;
        const help = guideByLanguage.pl.aim;
        delete messagesByLanguage.pl.launch;
        delete messagesByLanguage.pl.lives.few;
        delete guideByLanguage.pl.aim;
        const values = [text('launch'), text('lives', undefined, 2), guideText('aim', false)[0]];
        messagesByLanguage.pl.launch = old;
        messagesByLanguage.pl.lives.few = lives;
        guideByLanguage.pl.aim = help;
        return values;
      })()`);
      assert.deepEqual(report.controlledFallback, ['Launch', '2 lives', 'Move, serve and aim']);
      if (entry === 'develop' && !process.env.BRICKWAVE_GAME_DIR) {
        await b.press('Digit2');
        assert.deepEqual(await b.evaluate('[game === preview, document.querySelector("#name").textContent]'),
          [true, await b.evaluate('messagesByLanguage.pl["board.crosswinds"]')]);
        await b.press('KeyL');
        assert.equal(await domText(b, '#lab-title'), 'Gameplay Lab');
        await pickLab(b, 'fireball', { collapse: false });
        const labRow = await b.evaluate(`[
          document.querySelector('[data-trial="fireball"] > span').textContent,
          document.querySelector('#name').textContent, document.querySelector('#lab-how').textContent]`);
        const fireball = await b.evaluate('messagesByLanguage.pl.fireball');
        assert.deepEqual(labRow, [fireball, fireball, 'For 8s, ignite only the brick struck. Damage at 2s and 5s.']);
        report.labSharedAndTools = labRow;
        await capture(b, 'polish-lab');
      }
      checkResources(b);
    }, { profile });
  } finally {
    rmSync(profile, { recursive: true, maxRetries: 6, retryDelay: 150 });
  }

  await withChrome(async b => {
    await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `
      Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('fixture', 'SecurityError'); } });
    ` });
    await b.open();
    report.denied = await b.evaluate('[language, languageStorageStatus.textContent]');
    assert.deepEqual(report.denied, ['en', 'Could not load the saved language. Using English.']);
    await b.click('#options-open');
    await mouseSelect(b, 'vi');
    report.deniedSwitch = await b.evaluate('[language, languageStorageStatus.textContent]');
    assert.deepEqual(report.deniedSwitch, ['vi', await b.evaluate('messagesByLanguage.vi.languageWrite')]);
    await capture(b, 'vietnamese-storage-denied');
    checkResources(b);
  });

  await withChrome(async b => {
    await emulate(b, 360, 640);
    await b.open();
    await tap(b, '#accept-touch');
    await tap(b, '#options-open');
    const selector = await revealChoice(b, 'nl-BE');
    await tap(b, selector);
    assert.equal(await b.evaluate('languageSelect.value'), 'nl-BE');
    await b.evaluate('document.querySelector("#apply-language").scrollIntoView({block:"nearest"})');
    await tap(b, '#apply-language');
    const dutch = await choices(b, 'nl-BE');
    assert.ok(dutch.find(e => e.tag === 'nl-BE').label.endsWith('(Nederlands (België))'));
    await b.evaluate('languageSelect.scrollIntoView({ block: "nearest" })');
    await settleLayout(b);
    const box = await b.rect('#player-language');
    const start = touchPoint(1, { x: center(box).x, y: box.bottom - 18 });
    const scrolled = await b.evaluate('languageSelect.scrollTop');
    await b.evaluate(`window.languageScrollFinished = false;
      languageSelect.addEventListener('scrollend', () => { window.languageScrollFinished = true; }, { once: true });`);
    await touch(b, 'touchStart', start);
    for (const dy of [22, 48, 80]) await touch(b, 'touchMove', { ...start, y: start.y - dy });
    await touch(b, 'touchEnd');
    await until(b, `languageScrollFinished && languageSelect.scrollTop > ${scrolled}`);
    report.touchListScrolled = await b.evaluate('languageSelect.scrollTop');
    await capture(b, 'dutch-touch-list');
    await tap(b, '#options-dialog [autofocus]');
    assert.equal(await b.evaluate('optionsDialog.open'), false, 'Done closes Options after the list stops scrolling');
    assert.deepEqual(await b.evaluate('[language, touchMode, game.phase]'), ['nl-BE', true, 'ready']);
    await tap(b, '#touch-action');
    await until(b, 'game.phase === "playing"');
    await tap(b, '#touch-pause');
    await until(b, 'game.phase === "paused"');
    const frozen = await preserved(b);
    await tap(b, '#help-open');
    assert.match(await domText(b, '[data-example="aim"] h4'), /duim/i);
    const pane = await b.rect('#guide-scroll');
    const point = touchPoint(1, { x: center(pane).x, y: pane.bottom - 40 });
    await touch(b, 'touchStart', point);
    await touch(b, 'touchMove', { ...point, y: point.y - 160 });
    await touch(b, 'touchEnd');
    await until(b, 'guideScroll.scrollTop > 30');
    await capture(b, 'dutch-touch-help');
    report.touchHelp = await verifyLocalizedHelp(b);
    await tap(b, '#help-dialog [autofocus]');
    assert.deepEqual(await preserved(b), frozen);
    checkResources(b);
  });
}

function renderFixture(tag, style, mode, controls) {
  restart();
  campaign.restart(1);
  game.mode = mode;
  selectStyle(style);
  applyLanguage(tag);
  const $ = selector => document.querySelector(selector);
  const rect = node => {
    const { x, y, width, height } = node.getBoundingClientRect();
    return [x, y, width, height];
  };
  const boxes = Object.fromEntries(controls.map(selector => [selector, rect($(selector))]));
  const promptControls = touchMode ? [] : ['#action', '#restart'];
  const promptBoxes = () => Object.fromEntries(promptControls.map(selector => [selector, rect($(selector))]));
  const states = { ready: promptBoxes() };
  const issues = [];
  function verifyText(selector) {
    for (const item of document.querySelectorAll(selector)) {
      if (!item.getClientRects().length || !item.textContent.trim()) continue;
      const { left, right } = item.getBoundingClientRect();
      const verticalBounds = item.id === 'message' ? item.closest('#prompt') :
        item.id === 'options-current' ? item.parentElement : item;
      const { top, bottom } = verticalBounds.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(item);
      if ([...range.getClientRects()].some(r => r.width > 0 &&
          (r.left < left - 1 || r.right > right + 1 || r.top < top - 4 || r.bottom > bottom + 4))) {
        issues.push(`${item.id || item.className || item.tagName}: ${item.textContent}`);
      }
    }
  }
  if (!touchMode) {
    const restart = $('#restart').getBoundingClientRect(), abilities = $('#abilities').getBoundingClientRect();
    if (restart.width && abilities.width && restart.right > abilities.left) issues.push('Restart overlaps abilities');
    if (abilities.left < $('#arena').getBoundingClientRect().left) issues.push('Abilities outside arena');
  }
  verifyText('#action, #restart, #abilities button, .player-tools button, #options-current, #touch-controls button');
  const court = rect($('#board'));
  game.action();
  game.lives = 5;
  game.score = 1234567;
  game.drops = ['shrink', 'fireball', 'multiball', 'wide', 'discharge', 'accelerate'].map((type, i) =>
    ({ type, x: 82 + 89 * i, y: 250 + 36 * (i % 2) }));
  game.timers = { fireball: POWER_TIME.fireball * .53, wide: POWER_TIME.wide * .8, shield: POWER_TIME.shield * .15 };
  game.phase = 'paused';
  updatePanel();
  display.draw(game, 0, 0);
  states.paused = promptBoxes();
  for (const button of document.querySelectorAll('.player-tools button')) {
    const { x, y, width, height } = button.getBoundingClientRect();
    if (document.elementFromPoint(x + width / 2, y + height / 2) !== button) issues.push(`Obscured ${button.id}`);
  }
  verifyText('#message, #detail, #action, #falling-heading, #active-heading, #rally-status li strong, #touch-controls button');
  if (document.documentElement.scrollWidth > innerWidth) issues.push('Horizontal page scroll');
  if (touchMode) {
    for (const selector of controls.filter(x => x.startsWith('#touch-'))) {
      const [, y, width, height] = boxes[selector];
      if (width < 44 || height < 44 || y + height > innerHeight - 15) issues.push(`${selector}: size or bottom margin`);
    }
  }
  return { boxes, court, issues, states, labels: [
    $('#action span').textContent, $('#lives').ariaLabel, $('#name').textContent,
    ...[...$('#active-list').querySelectorAll('li:not([hidden]) strong')].map(n => n.textContent)
  ] };
}

function outcomeFixture() {
  const result = {};
  const issues = [];
  const $ = selector => document.querySelector(selector);
  const bounds = $('#board').getBoundingClientRect();
  for (const reason of ['miss', 'descent', 'clear', 'escape', 'loss', 'win']) {
    restart();
    game.restart(reason === 'win' || reason === 'descent' ? 2 : 0);
    game.score = 1234567;
    game.finish(reason === 'descent' ? 'miss' : reason, game.rallyEnd());
    if (reason === 'descent') game.missCause = 'descent';
    updatePanel();
    const controls = result[reason] = {};
    for (const selector of ['#message', '#detail', '#action', '#restart', '#prompt .hint']) {
      const item = $(selector);
      if (!item.getClientRects().length) continue;
      const rect = item.getBoundingClientRect();
      if (rect.left < bounds.left - 1 || rect.right > bounds.right + 1 ||
          rect.top < bounds.top - 1 || rect.bottom > bounds.bottom + 1) issues.push(`${reason}: ${selector} outside court`);
      if (selector === '#action' || selector === '#restart') controls[selector] = rect.toJSON();
    }
  }
  return { controls: result, issues };
}

async function matrix() {
  const desktop = ['#board', '#cabinet', '#options-open', '#help-open', '#scores-open', '#sound', '#pause', '#action'];
  const phone = ['#touch-switchback', '#touch-side-step', '#touch-pause', '#touch-action', '#touch-restart', '#touch-steer'];
  report.views = {};
  const viewports = [['wide', 1440, 900], ['desktop', 800, 600], ['compact', 320, 620], ['touch', 320, 568]];
  for (const [view, width, height] of viewports) {
    const cases = report.views[view] = {};
    await withChrome(async b => {
      report.browser = b.product;
      if (view === 'touch') await emulate(b, width, height);
      else await b.resize(width, height);
      await b.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.requestAnimationFrame = () => 0' });
      await b.open();
      if (view === 'touch') await tap(b, '#accept-touch');
      const controls = view === 'touch' ? desktop.concat('.player-current', phone) :
        view === 'compact' ? desktop.concat('.player-current') : desktop;
      for (const tag of tags) {
        for (const style of looks) {
          for (const mode of ['relaxed', 'arcade']) {
            const key = `${tag}/${style}/${mode}`;
            const row = cases[key] = await b.evaluate(`document.fonts.ready.then(() => (${renderFixture})(
              ${JSON.stringify(tag)}, ${JSON.stringify(style)}, ${JSON.stringify(mode)}, ${JSON.stringify(controls)}))`);
            const matched = cases['en/retro/relaxed'];
            if (JSON.stringify(row.boxes) !== JSON.stringify(matched.boxes)) row.issues.push('Control bounds shifted');
            if (JSON.stringify(row.court) !== JSON.stringify(matched.court)) row.issues.push('Court bounds shifted');
            if (JSON.stringify(row.states) !== JSON.stringify(matched.states)) row.issues.push('Paused control bounds shifted');
            if (view !== 'desktop' && mode === 'relaxed' && representative.includes(tag) && style === 'retro') {
              await capture(b, `${view}-${tag}-pause`);
              if (view !== 'wide') {
                await b.evaluate('helpButton.click()');
                await capture(b, `${view}-${tag}-help`);
                if (tag === 'de' && view === 'touch') {
                  const fireball = await domText(b, '[data-example="fireball"] h4');
                  const prose = await domText(b, '[data-example="fireball"] p');
                  assert.ok(row.labels.includes(fireball) && prose.startsWith(`Der ${fireball} `));
                  await b.evaluate('document.querySelector(\'[data-example="fireball"]\').scrollIntoView({ block: "center" })');
                  await capture(b, 'touch-de-fireball-help');
                  report.wording = { term: fireball, prose };
                }
                await b.evaluate('helpDialog.close()');
              }
            }
            const outcomes = await b.evaluate(`(${outcomeFixture})()`);
            row.outcomes = outcomes.controls;
            row.issues.push(...outcomes.issues);
            if (JSON.stringify(row.outcomes) !== JSON.stringify(matched.outcomes)) row.issues.push('Outcome control bounds shifted');
          }
        }
      }
      checkResources(b);
    });
  }
  const issues = Object.entries(report.views).flatMap(([view, cases]) =>
    Object.entries(cases).filter(([, row]) => row.issues.length).map(([key, row]) => `${view}/${key}: ${row.issues.join('; ')}`));
  assert.equal(issues.length, 0, `${issues.length} rendered cases with issues:\n${issues.slice(0, 12).join('\n')}`);
}

try {
  await (scope === 'matrix' ? matrix() : journey());
  console.log(`${entry}: ${scope === 'matrix' ? `${Object.values(report.views).flatMap(Object.keys).length} rendered locale/look/difficulty cases` :
    `${tags.length} languages, keyboard/mouse/portrait selection, saved and unavailable storage, paired Help`} offline`);
} catch (error) {
  report.failure = error.message;
  throw error;
} finally {
  writeFileSync(join(directory, 'localization.json'), JSON.stringify(report, null, 2) + '\n');
}
