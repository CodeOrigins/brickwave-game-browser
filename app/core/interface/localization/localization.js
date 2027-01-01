'use strict';

const DEFAULT_LANGUAGE = 'en';
const LANGUAGE_KEY = 'brickwave.language.v1';
let language = DEFAULT_LANGUAGE;
let plurals = new Intl.PluralRules(language);
let numbers = new Map();
let percents = new Intl.NumberFormat(language, { style: 'percent', signDisplay: 'always' });

function supportsLanguage(tag) {
  return Object.hasOwn(languageNames, tag) && Object.hasOwn(messagesByLanguage, tag) &&
    Object.hasOwn(guideByLanguage, tag);
}

function setLanguage(tag) {
  language = supportsLanguage(tag) ? tag : DEFAULT_LANGUAGE;
  document.documentElement.lang = language;
  plurals = new Intl.PluralRules(language);
  numbers = new Map();
  percents = new Intl.NumberFormat(language, { style: 'percent', signDisplay: 'always' });
}

function signedPercent(value) {
  return percents.format(value);
}

function number(value, digits = 1, useGrouping = true) {
  const key = `${digits}:${useGrouping}`;
  if (!numbers.has(key)) {
    numbers.set(key, new Intl.NumberFormat(language, { minimumIntegerDigits: digits, useGrouping }));
  }
  return numbers.get(key).format(value);
}

function formatMessage(template, values) {
  return template.replace(/\{([a-zA-Z]\w*)\}/g, (_, name) => {
    if (!values || !Object.hasOwn(values, name)) throw new Error(`Missing message value: ${name}`);
    return values[name];
  });
}

function text(key, values = undefined, count = undefined) {
  const local = messagesByLanguage[language][key];
  const english = messagesByLanguage.en[key];
  const message = count === undefined ? local ?? english :
    local?.[plurals.select(count)] ?? english?.[englishPlurals.select(count)] ?? english?.other;
  if (typeof message !== 'string') {
    console.error(`Unknown message: ${key}`);
    return '';
  }
  return formatMessage(message, count === undefined ? values : { ...values, count: number(count) });
}

const englishPlurals = new Intl.PluralRules(DEFAULT_LANGUAGE);

function guideText(id, touch) {
  const local = guideByLanguage[language];
  const english = guideByLanguage.en;
  const base = local[id] ?? english[id];
  const entry = touch ? local.touch?.[id] ?? english.touch[id] ?? base : base;
  if (Array.isArray(entry)) return entry;
  return [Array.isArray(base) ? base[0] : text(id), entry];
}

function languageChoices() {
  const displayNames = typeof Intl.DisplayNames === 'function' ?
    new Intl.DisplayNames(language, { type: 'language', languageDisplay: 'standard', fallback: 'none' }) : null;
  const dialectNames = displayNames && new Intl.DisplayNames(language, { type: 'language', fallback: 'none' });
  const collator = new Intl.Collator(language);
  return Object.entries(languageNames).filter(([tag]) => supportsLanguage(tag)).map(([tag, [english, native]]) => {
    let name = (tag === 'zh-Hans' ? dialectNames : displayNames)?.of(tag) ?? english;
    const first = String.fromCodePoint(name.codePointAt(0));
    name = first.toLocaleUpperCase(language) + name.slice(first.length);
    return { tag, name, label: `${name} (${native})` };
  }).sort((a, b) => collator.compare(a.name, b.name) || collator.compare(a.tag, b.tag));
}

function localizeMarkup() {
  for (const element of document.querySelectorAll('[data-text], [data-label], [data-title], [data-placeholder]')) {
    if (element.dataset.text) element.textContent = text(element.dataset.text);
    for (const [property, attribute] of [['label', 'aria-label'], ['title', 'title'], ['placeholder', 'placeholder']]) {
      if (element.dataset[property]) element.setAttribute(attribute, text(element.dataset[property]));
    }
  }
}
