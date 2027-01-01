'use strict';

const languageNames = {
  en: ['English', 'English'],
  pl: ['Polish', 'Polski'],
  'zh-Hans': ['Simplified Chinese', '简体中文'],
  es: ['Spanish', 'Español'],
  hi: ['Hindi', 'हिन्दी'],
  fr: ['French', 'Français'],
  'pt-PT': ['Portuguese (Portugal)', 'Português (Portugal)'],
  id: ['Indonesian', 'Bahasa Indonesia'],
  de: ['German', 'Deutsch'],
  ja: ['Japanese', '日本語'],
  vi: ['Vietnamese', 'Tiếng Việt'],
  it: ['Italian', 'Italiano'],
  tr: ['Turkish', 'Türkçe'],
  'nl-NL': ['Dutch (Netherlands)', 'Nederlands (Nederland)'],
  'nl-BE': ['Dutch (Belgium)', 'Nederlands (België)'],
  da: ['Danish', 'Dansk'],
  et: ['Estonian', 'Eesti'],
  fi: ['Finnish', 'Suomi'],
  is: ['Icelandic', 'Íslenska'],
  nb: ['Norwegian Bokmål', 'Norsk bokmål'],
  nn: ['Norwegian Nynorsk', 'Norsk nynorsk'],
  sv: ['Swedish', 'Svenska']
};
const messagesByLanguage = Object.create(null);
const guideByLanguage = Object.create(null);
