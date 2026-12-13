import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const CORPORA = {
  ru: {
    sha256: '0ae33a4bbda12697e2eb0a32af4971bda73af5852c8521744a974a316c02bab5',
    letters: '\u0400-\u04ff',
  },
  el: {
    sha256: '5cc9ca2876872d87e8d5f6ee2bcd40151617f6aa92a406a94474fdfc341e243f',
    letters: '\u0370-\u03ff',
  },
  ar: {
    sha256: 'befc6dd18b5b8803644ae8208e2e5f52c0957a36437627c05110914ec42281a3',
    letters: '\u0600-\u06ff',
  },
  th: {
    sha256: '0eeeaf5cf4352df2fe0b7f114e29d5ab5c1f54476faf64e99313de14d588a31b',
    letters: '\u0e00-\u0e7f',
  },
  vi: {
    sha256: '1df180722db99b724f7368aca50597133bee28606de3394cd8d12a57da89978d',
    letters: 'A-Za-z\u00c0-\u01b0\u1ea0-\u1ef9',
  },
  ka: {
    sha256: '3db2b2ec574b01bc5880b6603cece9aaad52d7f625db6d3275768645dea00b5a',
    letters: '\u10d0-\u10ff',
  },
  hy: {
    sha256: 'ff3a446b751d56668a9e40ce8490d297b62fc31164ccf94e8baea10f87697987',
    letters: '\u0531-\u058a',
  },
  ja: {
    sha256: '7ac51383189bdf5513102f9f8ac7ee1b967d5449f8c2dc1a9108fa21a8f1a688',
    letters: '\u3000-\u30ff\u4e00-\u9fff\uff00-\uffef',
    top: 500,
  },
  zh: {
    sha256: 'afa9d230acde5173c779d9a1b270a1da0c2174df47fbc74151c4c9958d113d02',
    letters: '\u3000-\u303f\u4e00-\u9fff\uff00-\uffef',
    top: 700,
  },
  'zh-Hant': {
    sha256: 'e49c17c615b3492073825a5c2abcd68b5087d58686db0f314553ba103d3c65e9',
    letters: '\u3000-\u303f\u4e00-\u9fff\uff00-\uffef',
    top: 700,
  },
};
const SHARED = '\u0020-\u0040\u005b-\u0060\u007b-\u007e';

const [capsizeFile, ...corpusFiles] = process.argv.slice(2);
if (!capsizeFile || corpusFiles.length !== Object.keys(CORPORA).length)
  throw new Error(
    `Expected the Capsize unpack weightings module and the corpora: ${Object.keys(CORPORA)}`,
  );
const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const capsize = readFileSync(capsizeFile, 'utf8');
if (sha256(capsize) !== '5ca69373ed87a373946ac1c8a582f1a000c52c001bd4fc3319fce96d14ff7650')
  throw new Error('Unexpected Capsize unpack version');
const marker = 'var weightings_default = ';
if (!capsize.includes(marker)) throw new Error('Missing Capsize weightings');
const start = capsize.indexOf(marker) + marker.length;
const end = capsize.indexOf('\n};', start) + 2;
if (end <= start) throw new Error('Incomplete Capsize weightings');
const latin = JSON.parse(capsize.slice(start, end).replace(/([:\s])\.(\d)/g, '$10.$2')).latin;

const entries = (weights) =>
  Object.entries(weights)
    .map(([char, weight]) => ({ codePoint: char.codePointAt(0), weight }))
    .sort((a, b) => a.codePoint - b.codePoint);

const output = { en: entries(latin) };
for (const [index, [language, { sha256: expected, letters, top }]] of Object.entries(
  CORPORA,
).entries()) {
  const corpus = readFileSync(corpusFiles[index], 'utf8');
  if (sha256(corpus) !== expected) throw new Error(`Unexpected ${language} corpus version`);
  const wanted = new RegExp(`[${letters}${SHARED}]`, 'u');
  const counts = new Map();
  let sentences = 0;
  for (const line of corpus.split('\n')) {
    const match = /^# text = ?(.*)$/.exec(line.trimEnd());
    if (!match) continue;
    sentences++;
    // the Vietnamese treebank writes punctuation as separate tokens
    const text = language === 'vi' ? match[1].replace(/ (?=[,.:;!?])/g, '') : match[1];
    for (const char of text.normalize('NFC')) {
      if (wanted.test(char)) counts.set(char, (counts.get(char) ?? 0) + 1);
    }
  }
  const kept = top ? new Map([...counts].sort((a, b) => b[1] - a[1]).slice(0, top)) : counts;
  output[language] = entries(Object.fromEntries(kept));
  console.log(JSON.stringify({ language, sentences, characters: output[language].length }));
}
const { ja, zh, 'zh-Hant': zhHant, ...eager } = output;
const write = (name, data) =>
  writeFileSync(
    new URL(`../src/modules/fallback-fit/lib/${name}`, import.meta.url),
    `${JSON.stringify(data, null, 2)}\n`,
  );
write('frequencies.json', eager);
write('frequencies-cjk.json', { ja, zh, 'zh-Hant': zhHant });
