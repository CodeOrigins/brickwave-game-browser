import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createContext, runInContext } from 'node:vm';

const core = resolve(import.meta.dirname, '..', '..', '..', 'core');
const snapshot = join(import.meta.dirname, 'reviewed-english.json');

export function loadContent() {
  const context = createContext({});
  const load = path => runInContext(readFileSync(join(core, path), 'utf8'), context, { filename: path });
  load('content/locales/languages.js');
  load('content/docs/guide.js');
  const tags = runInContext('Object.keys(languageNames)', context);
  for (const path of ['content/locales', 'content/docs']) {
    const filename = path.endsWith('locales') ? 'messages.js' : 'guide.js';
    const folders = readdirSync(join(core, path), { withFileTypes: true })
      .filter(entry => entry.isDirectory()).map(entry => entry.name);
    for (const tag of [...new Set([...tags, ...folders])]) {
      if (folders.includes(tag)) load(`${path}/${tag}/${filename}`);
    }
  }
  return JSON.parse(runInContext(
    'JSON.stringify({ languageNames, messagesByLanguage, guideByLanguage, GUIDE, TOUCH_GUIDE_TOPICS })', context));
}

const signatures = value => [...value.matchAll(/\{([a-zA-Z]\w*)\}/g)].map(([, name]) => name).sort().join(',');
const nonempty = value => typeof value === 'string' && !!value.trim() && !value.includes('\ufffd');

function sourceEntries(content) {
  const sections = {
    messages: content.messagesByLanguage.en,
    help: Object.fromEntries(Object.entries(content.guideByLanguage.en).filter(([key]) => key !== 'touch')),
    touch: content.guideByLanguage.en.touch
  };
  return Object.fromEntries(Object.entries(sections).flatMap(([group, entries]) =>
    Object.keys(entries).sort().map(key => [`${group}.${key}`,
      createHash('sha256').update(JSON.stringify(entries[key])).digest('hex').slice(0, 16)])));
}

export function checkContent(content, reviewed, launchers = ['index.html', '../develop/index.html']
  .map(path => [path, readFileSync(join(core, path), 'utf8')])) {
  const { languageNames, messagesByLanguage, guideByLanguage, GUIDE, TOUCH_GUIDE_TOPICS } = content;
  const tags = Object.keys(languageNames);
  const errors = [];
  function keys(expected, data, where) {
    const actual = Object.keys(data ?? {});
    for (const key of expected) if (!actual.includes(key)) errors.push(`${where}.${key}: missing`);
    for (const key of actual) if (!expected.includes(key)) errors.push(`${where}.${key}: unexpected`);
  }
  keys(tags, messagesByLanguage, 'messages');
  keys(tags, guideByLanguage, 'help');
  const cards = Object.values(GUIDE).flat();
  for (const tag of tags) {
    const messages = messagesByLanguage[tag] ?? {};
    const help = guideByLanguage[tag] ?? {};
    const address = `${tag}:`;
    keys(Object.keys(messagesByLanguage.en), messages, `${address}messages`);
    keys([...cards, 'touch'], help, `${address}help`);
    keys(TOUCH_GUIDE_TOPICS, help.touch, `${address}help.touch`);
    const categories = new Intl.PluralRules(tag).resolvedOptions().pluralCategories;
    for (const [key, source] of Object.entries(messagesByLanguage.en)) {
      const value = messages[key];
      const location = `${address}messages.${key}`;
      if (typeof source === 'string') checkTemplate(source, value, location);
      else {
        keys(categories, value, location);
        for (const form of categories) checkTemplate(source[form] ?? source.other, value?.[form], `${location}.${form}`);
      }
    }
    for (const key of cards) checkCard(guideByLanguage.en[key], help[key], `${address}help.${key}`, messages, key);
    for (const key of TOUCH_GUIDE_TOPICS) {
      checkCard(guideByLanguage.en.touch[key], help.touch?.[key], `${address}help.touch.${key}`, messages, key, help[key]);
    }
  }
  for (const [path, html] of launchers) {
    const requests = [...html.matchAll(/<script\s+defer\s+src="([^"]+)"/g)]
      .map(([, url]) => url.replace(/^\.\.\/core\//, ''));
    for (const [folder, file] of [['locales', 'messages.js'], ['docs', 'guide.js']]) {
      const expected = tags.map(tag => `content/${folder}/${tag}/${file}`);
      for (const script of expected) {
        if (requests.filter(url => url === script).length !== 1) {
          errors.push(`${path}: expected exactly one deferred ${script}`);
        }
      }
      const loaded = requests.filter(url => expected.includes(url));
      if (loaded.some((url, i) => url !== expected[i])) errors.push(`${path}: ${folder} scripts not in registry order`);
    }
  }
  if (reviewed) {
    for (const [path, revision] of Object.entries(sourceEntries(content))) {
      if (reviewed[path] !== revision) errors.push(`${tags.filter(tag => tag !== 'en').join(',')}: ${path} needs English source review`);
    }
    keys(Object.keys(sourceEntries(content)), reviewed, 'reviewed source');
  }
  return { tags, messageCount: Object.keys(messagesByLanguage.en).length, cards: cards.length,
    touchCards: TOUCH_GUIDE_TOPICS.length, errors };

  function checkTemplate(source, value, where) {
    if (!nonempty(value)) errors.push(`${where}: expected nonempty text`);
    else if (!nonempty(source) || signatures(source) !== signatures(value) ||
      /[{}]/.test(value.replace(/\{[a-zA-Z]\w*\}/g, ''))) errors.push(`${where}: placeholder mismatch`);
  }

  function checkCard(source, value, where, messages, key, base) {
    if (Array.isArray(source)) {
      if (!Array.isArray(value) || value.length !== 2 || !value.every(nonempty)) {
        errors.push(`${where}: expected a heading and body`);
      }
    } else if (!nonempty(value) || (!Array.isArray(base) && !nonempty(messages[key]))) {
      errors.push(`${where}: expected a body and a shared heading`);
    }
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== '--record-source')) {
    throw new Error('Usage: node check.mjs [--record-source]');
  }
  const content = loadContent();
  const record = args.length === 1;
  const result = checkContent(content, record ? null : JSON.parse(readFileSync(snapshot, 'utf8')));
  if (result.errors.length) {
    console.error(result.errors.join('\n'));
    process.exitCode = 1;
  } else {
    if (record) writeFileSync(snapshot, JSON.stringify(sourceEntries(content), null, 2) + '\n');
    console.log(`${result.tags.length} languages, ${result.messageCount} messages, ${result.cards} illustrated topics, ${result.touchCards} touch variants`);
  }
}
