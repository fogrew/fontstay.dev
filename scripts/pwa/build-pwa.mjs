import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../../dist/', import.meta.url));
const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));

const EXCLUDED = new Set(['sw.js', 'version.json', '_headers', '_redirects']);
const NOT_PRECACHED = new Set(['og.png', 'robots.txt', 'sitemap.xml']);
const { locales } = JSON.parse(
  readFileSync(new URL('../../project.inlang/settings.json', import.meta.url), 'utf8'),
);
const LOCALE_PATH = /^(?:_astro\/([^/.]+)\.[\w-]+\.(?:js|json)$|([^/]+)\/)/;

function walk(dir) {
  const files = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) files.push(...walk(full));
    else files.push(full);
  }
  return files;
}

const entries = walk(dist)
  .map((file) => relative(dist, file).split(sep).join('/'))
  .filter((path) => !EXCLUDED.has(path) && !path.endsWith('.map'))
  .sort();

const hash = createHash('sha256');
for (const path of entries) {
  hash.update(path);
  hash.update(readFileSync(join(dist, path)));
}
const build = hash.digest('hex').slice(0, 16);

const toUrl = (path) => {
  if (path === 'index.html') return '/';
  if (path.endsWith('/index.html')) return `/${path.slice(0, -'index.html'.length)}`;
  return `/${path}`;
};

const shell = [];
const byLocale = Object.fromEntries(locales.map((locale) => [locale, []]));
for (const path of entries) {
  if (NOT_PRECACHED.has(path)) continue;
  const match = LOCALE_PATH.exec(path);
  const locale = match?.[1] ?? match?.[2];
  (locales.includes(locale) ? byLocale[locale] : shell).push(toUrl(path));
}
for (const [locale, urls] of Object.entries(byLocale)) {
  if (!urls.includes(`/${locale}/`) || !urls.some((url) => url.endsWith('.json')))
    throw new Error(`service worker: no home page or message catalog for ${locale}`);
}

const template = readFileSync(new URL('./sw.template.js', import.meta.url), 'utf8');
const worker = template
  .replace('__VERSION__', () => pkg.version)
  .replace('__BUILD__', () => build)
  .replace('__SHELL__', () => JSON.stringify(shell))
  .replace('__LOCALES__', () => JSON.stringify(byLocale));
writeFileSync(join(dist, 'sw.js'), worker);
writeFileSync(join(dist, 'version.json'), `${JSON.stringify({ version: pkg.version, build })}\n`);
const perLocale = Math.max(...Object.values(byLocale).map((urls) => urls.length));
console.log(
  `service worker: ${shell.length} shell files and up to ${perLocale} per visited locale, version ${pkg.version}, build ${build}`,
);
