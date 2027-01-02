const ORIGIN = 'https://fontstay.dev';
const ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

// the site's locales with their script code points, checked against the site by a unit test
const LOCALES = {
  en: 0,
  ru: 0x430,
  ar: 0x627,
  es: 0,
  pt: 0,
  vi: 0x1ea1,
  th: 0xe01,
  el: 0x3b1,
  zh: [0x7684, 0x4e00, 0x662f, 0x5728, 0x4e0d, 0x4e86, 0x6709, 0x548c, 0x4eba, 0x8fd9],
  ja: [0x3042, 0x3044, 0x3046, 0x3048, 0x304a, 0x30a2, 0x30a4, 0x30a6],
  he: 0x5d0,
  hi: 0x905,
  bn: 0x985,
  ta: 0xb85,
  ko: [0xc774, 0xb2e4, 0xb294, 0xc5d0, 0xc758, 0xac00, 0xc744, 0xd558, 0xace0, 0xd55c],
  'zh-Hant': [0x7684, 0x4e00, 0x662f, 0x5728, 0x4e0d, 0x4e86, 0x6709, 0x548c, 0x4eba, 0x9019],
  km: 0x1780,
  te: 0xc05,
  gu: 0xa85,
  pa: 0xa05,
  kn: 0xc85,
  ml: 0xd05,
  si: 0xd85,
  am: 0x1200,
  hy: 0x561,
  lo: 0xe81,
  uk: 0x430,
};

function pickLocale(tag) {
  const lowered = tag.toLowerCase();
  const names = Object.keys(LOCALES);
  const traditional = /^zh-(hant|tw|hk|mo)(-|$)/.test(lowered) ? 'zh-hant' : lowered;
  for (const wanted of [lowered, traditional, lowered.split('-')[0]]) {
    const match = names.find((name) => name.toLowerCase() === wanted);
    if (match) return match;
  }
  return 'en';
}

const makeToken = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(24)), (byte) => ALPHABET[byte % 62]).join('');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function whenComplete(tabId) {
  for (let attempt = 0; attempt < 80; attempt++) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.status === 'complete') return;
    await sleep(250);
  }
}

let generation = 0;

async function setStatus(text, title) {
  try {
    await chrome.action.setBadgeText({ text });
    await chrome.action.setTitle({ title });
  } catch {}
}

async function deliver(tabId, token, payload, mine) {
  await whenComplete(tabId);
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      await chrome.tabs.sendMessage(tabId, { type: 'fontstay:payload', token, payload });
      return;
    } catch {
      await sleep(250);
    }
  }
  if (mine === generation) {
    await setStatus(
      '!',
      'Could not send this page to fontstay.dev. Click the button on the page to try again.',
    );
  }
}

async function sendTab(tab) {
  const mine = ++generation;
  await setStatus('', 'Send this page to fontstay');
  if (tab.id === undefined || !/^https?:/.test(tab.url ?? '')) return;
  const locale = pickLocale(chrome.i18n.getUILanguage());
  let payload;
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (point) => {
        globalThis.fontstayScriptPoint = point;
      },
      args: [LOCALES[locale]],
    });
    const [injection] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['collect-run.js'],
    });
    payload = injection?.result;
  } catch {
    await setStatus('!', 'Could not read this page.');
    return;
  }
  if (!payload) {
    await setStatus('!', 'Could not read this page.');
    return;
  }
  const token = makeToken();
  const created = await chrome.tabs.create({
    url: `${ORIGIN}/${locale}/import/#t=${token}&via=ext`,
  });
  if (created.id !== undefined) await deliver(created.id, token, payload, mine);
}

self.fontstaySend = sendTab;
chrome.action.onClicked.addListener(sendTab);
