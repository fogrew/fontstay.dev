const VERSION = '__VERSION__';
const BUILD = '__BUILD__';
const SHELL = __SHELL__;
const LOCALES = __LOCALES__;
const PREFIX = 'fontstay-';
const CACHE = `${PREFIX}${BUILD}`;
const MARKER = '/__locale/';
const filling = new Map();

function localeOf(url) {
  const segment = new URL(url).pathname.split('/')[1];
  return Object.hasOwn(LOCALES, segment) ? segment : undefined;
}

async function download(path) {
  const response = await fetch(path, { cache: 'reload' });
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response;
}

function mark(cache, locale) {
  return cache.put(`${MARKER}${locale}`, new Response(''));
}

async function wantedLocales() {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const wanted = new Set(windows.map((client) => localeOf(client.url)));
  for (const key of await caches.keys()) {
    if (!key.startsWith(PREFIX)) continue;
    for (const request of await (await caches.open(key)).keys()) {
      const { pathname } = new URL(request.url);
      if (pathname.startsWith(MARKER)) wanted.add(pathname.slice(MARKER.length));
    }
  }
  return [...wanted].filter((locale) => Object.hasOwn(LOCALES, locale));
}

async function isDeployed() {
  const response = await fetch('/version.json', { cache: 'no-store' });
  return response.ok && (await response.json()).build === BUILD;
}

async function fillLocale(locale) {
  const cache = await caches.open(CACHE);
  if (await cache.match(`${MARKER}${locale}`)) return;
  if (!(await isDeployed())) return;
  const files = await Promise.all(
    LOCALES[locale].map(async (path) => {
      const response = await download(path);
      return [path, new Response(await response.blob(), response)];
    }),
  );
  // A deploy during the download would mix two builds in one cache.
  if (!(await isDeployed())) return;
  await Promise.all(files.map(([path, response]) => cache.put(path, response)));
  await mark(cache, locale);
}

function cacheLocale(locale) {
  if (!filling.has(locale)) {
    filling.set(
      locale,
      fillLocale(locale).finally(() => filling.delete(locale)),
    );
  }
  return filling.get(locale);
}

async function install() {
  const locales = await wantedLocales();
  const cache = await caches.open(CACHE);
  await Promise.all(
    [...SHELL, ...locales.flatMap((locale) => LOCALES[locale])].map(async (path) =>
      cache.put(path, await download(path)),
    ),
  );
  await Promise.all(locales.map((locale) => mark(cache, locale)));
}

self.addEventListener('install', (event) => {
  event.waitUntil(install());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(PREFIX) && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
  if (event.data === 'VERSION' && event.source)
    event.source.postMessage({ version: VERSION, build: BUILD });
  if (event.data === 'CACHE_LOCALE' && event.source) {
    const locale = localeOf(event.source.url);
    if (locale) event.waitUntil(cacheLocale(locale).catch(() => undefined));
  }
});

function lookup(url) {
  const path = url.pathname;
  const candidates = path.endsWith('/') ? [`${path}index.html`, path] : [path];
  return caches.open(CACHE).then(async (cache) => {
    for (const candidate of candidates) {
      const hit = await cache.match(candidate);
      if (hit) return hit;
    }
    return undefined;
  });
}

async function offlineHome(url) {
  const cache = await caches.open(CACHE);
  for (const locale of new Set([localeOf(url), 'en', ...Object.keys(LOCALES)])) {
    if (locale && (await cache.match(`${MARKER}${locale}`))) {
      return lookup(new URL(`/${locale}/`, self.location.origin));
    }
  }
  return undefined;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === '/sw.js' || url.pathname === '/version.json') return;
  event.respondWith(
    lookup(url).then(
      (hit) =>
        hit ||
        fetch(request).catch(async () => {
          if (request.mode === 'navigate') {
            const fallback = await offlineHome(url);
            if (fallback) return fallback;
          }
          return new Response('Offline', { status: 503, statusText: 'Offline' });
        }),
    ),
  );
});
