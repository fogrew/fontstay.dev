import { countCovered, latinCoverage, stripCssComments } from '@/common/lib';
export const MAX_SHEETS = 6;
export const MAX_IMPORT_DEPTH = 2;
export const MAX_FACES = 64;
export const MAX_RULES = 256;
export const MAX_RANGE = 1500;
export const MAX_CSS = 3_000_000;
const MAX_STARTS = 5000;
const MAX_FACE_RULES = 4096;
const MAX_SCORED_RANGE = 4096;
const MAX_TAG = 2000;
const MAX_INLINE = 20;

const PRIVATE_SUFFIXES = [
  '.localhost',
  '.local',
  '.localdomain',
  '.internal',
  '.lan',
  '.home',
  '.corp',
  '.intranet',
  '.private',
  '.arpa',
  '.onion',
];

export function parsePublicUrl(raw: string): URL | null {
  const text = raw.trim();
  if (text.length === 0 || text.length > 2000 || /\s/.test(text)) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    return url;
  } catch {
    return null;
  }
}

export function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.+$/, '');
  if (host.includes(':') || host.startsWith('[')) return true;
  if (/^[\d.]+$/.test(host) || /\.(?:\d+|0x[\da-f]*)$/.test(host)) return true;
  if (!host.includes('.') || host === 'localhost') return true;
  return PRIVATE_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

export function resolveHttps(href: string, base: string): string {
  try {
    const url = new URL(href.trim(), base);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

const asciiLower = (text: string) => text.replace(/[A-Z]/g, (char) => char.toLowerCase());

function decodeAmp(value: string): string {
  return value.replace(/&amp;/gi, '&');
}

function attributes(tag: string): Map<string, string> {
  const result = new Map<string, string>();
  const pattern = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  for (const match of tag.matchAll(pattern)) {
    const name = (match[1] ?? '').toLowerCase();
    if (!result.has(name)) result.set(name, decodeAmp(match[2] ?? match[3] ?? match[4] ?? ''));
  }
  return result;
}

function withoutComments(html: string): string {
  let result = '';
  let position = 0;
  for (let count = 0; count < MAX_STARTS; count++) {
    const start = html.indexOf('<!--', position);
    if (start < 0) break;
    result += html.slice(position, start);
    const end = html.indexOf('-->', start + 4);
    if (end < 0) return result;
    position = end + 3;
  }
  return result + html.slice(position);
}

export interface PageScan {
  hrefs: string[];
  inline: string[];
  skipped: boolean;
}

export function scanPage(source: string, base: string): PageScan {
  const html = withoutComments(source);
  const lower = asciiLower(html);
  const hrefs: string[] = [];
  const inline: string[] = [];
  let skipped = false;

  let position = 0;
  for (let count = 0; count < MAX_STARTS; count++) {
    const start = lower.indexOf('<link', position);
    if (start < 0) break;
    position = start + 5;
    if (!/[\s/>]/.test(lower[position] ?? '')) continue;
    const length = lower.slice(position, position + MAX_TAG).indexOf('>');
    if (length < 0) continue;
    const attrs = attributes(html.slice(position, position + length));
    const rel = (attrs.get('rel') ?? '').toLowerCase().split(/\s+/);
    const href = attrs.get('href');
    if (!href || !rel.includes('stylesheet') || rel.includes('alternate')) continue;
    const resolved = resolveHttps(href, base);
    if (!resolved || hrefs.includes(resolved)) continue;
    if (hrefs.length < MAX_SHEETS) hrefs.push(resolved);
    else skipped = true;
  }

  position = 0;
  for (let count = 0; count < MAX_STARTS; count++) {
    const start = lower.indexOf('<style', position);
    if (start < 0) break;
    position = start + 6;
    if (!/[\s>]/.test(lower[position] ?? '')) continue;
    const open = lower.indexOf('>', position);
    if (open < 0) break;
    const close = lower.indexOf('</style', open);
    if (close < 0) break;
    if (inline.length < MAX_INLINE)
      inline.push(html.slice(open + 1, Math.min(close, open + 1 + MAX_CSS)));
    else skipped = true;
    position = close;
  }
  return { hrefs, inline, skipped };
}

export interface ScannedFace {
  family: string;
  weight: number;
  style: 'normal' | 'italic';
  url?: string;
}

export interface ScannedRule {
  family: string;
  weight: string;
  style: 'normal' | 'italic';
  unicodeRange?: string;
}

export interface ScannedPart {
  face: ScannedFace;
  latin: number;
  script?: number;
}

export interface ScannedCss {
  faces: ScannedPart[];
  rules: ScannedRule[];
  imports: string[];
  truncated: boolean;
  skipped: boolean;
  rulesCut: boolean;
}

const RANK: Record<string, number> = {
  woff2: 0,
  woff: 1,
  truetype: 2,
  opentype: 3,
  ttf: 2,
  otf: 3,
};

function declarations(block: string): Map<string, string> {
  const result = new Map<string, string>();
  let depth = 0;
  let quote = '';
  let start = 0;
  const flush = (end: number) => {
    const text = block.slice(start, end);
    const colon = text.indexOf(':');
    if (colon > 0) {
      result.set(text.slice(0, colon).trim().toLowerCase(), text.slice(colon + 1).trim());
    }
    start = end + 1;
  };
  for (let index = 0; index < block.length; index++) {
    const char = block[index];
    if (quote) {
      if (char === quote) quote = '';
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '(') depth++;
    else if (char === ')') depth = Math.max(0, depth - 1);
    else if (char === ';' && depth === 0) flush(index);
  }
  flush(block.length);
  return result;
}

const unquote = (value: string) => value.trim().replace(/^["']|["']$/g, '');

function weightOf(value: string): number {
  const number = Number.parseInt(value, 10);
  if (number >= 1 && number <= 1000) return number;
  return /bold/i.test(value) ? 700 : 400;
}

function bestUrl(source: string, base: string): string {
  const src = source.slice(0, 2000);
  const lower = asciiLower(src);
  let best = '';
  let bestRank = 99;
  let position = 0;
  for (let count = 0; count < 20; count++) {
    const start = lower.indexOf('url(', position);
    if (start < 0) break;
    const close = src.indexOf(')', start + 4);
    if (close < 0) break;
    position = close + 1;
    const raw = src
      .slice(start + 4, close)
      .trim()
      .replace(/^["']|["']$/g, '');
    const href = resolveHttps(raw, base);
    const format = /^\s{0,8}format\(\s{0,8}["']?([^"')]{1,30})/i.exec(
      src.slice(position, position + 80),
    );
    const kind = (format?.[1] ?? raw.split('?')[0]?.split('.').pop() ?? '').toLowerCase();
    const rank = Object.hasOwn(RANK, kind) ? (RANK[kind] ?? 50) : 50;
    if (href && rank < bestRank) {
      best = href;
      bestRank = rank;
    }
  }
  return best;
}

export function includesScript(
  value: {
    faces: readonly { family: string; weight: number; style: string; url?: string }[];
    rules?: readonly { family?: string; unicodeRange?: string }[];
    files: readonly unknown[];
  },
  scriptPoint?: number | number[],
): boolean {
  if (scriptPoint === undefined) return false;
  const sliced = Array.isArray(scriptPoint);
  const points = [scriptPoint].flat();
  const covering = (value.rules ?? []).filter(
    ({ unicodeRange }) =>
      unicodeRange &&
      (sliced || !latinCoverage(unicodeRange)) &&
      countCovered(unicodeRange, points) > 0,
  );
  const split = covering.length > 0;
  const scriptFamilies = new Set(covering.flatMap(({ family }) => family?.toLowerCase() ?? []));
  const sourced = new Set(
    value.faces.flatMap(({ family, url }) => (url ? family.toLowerCase() : [])),
  );
  const unsourced = [...scriptFamilies].some((family) => !sourced.has(family));
  const groups = new Map<string, (string | undefined)[]>();
  for (const { family, weight, style, url } of value.faces) {
    const key = `${family}|${weight}|${style}`;
    groups.set(key, [...(groups.get(key) ?? []), url]);
  }
  const pairs = [...groups.values()].filter((urls) => urls.length > 1);
  const urls = new Set(value.faces.flatMap(({ url }) => url ?? []));
  return (
    split &&
    !unsourced &&
    pairs.length > 0 &&
    pairs.every((pair) => pair.every(Boolean)) &&
    value.files.length >= urls.size
  );
}

export function scanCss(source: string, base: string, scriptPoint?: number | number[]): ScannedCss {
  const sliced = Array.isArray(scriptPoint);
  const points = scriptPoint === undefined ? [] : [scriptPoint].flat();
  const cut = source.length > MAX_CSS;
  const css = stripCssComments(source.slice(0, MAX_CSS).replace(/\r\n?|\f/g, '\n'));
  const lower = asciiLower(css);
  const faces: ScannedCss['faces'] = [];
  const rules: ScannedRule[] = [];
  const imports: string[] = [];
  let skipped = false;
  let rulesCut = false;

  let position = 0;
  for (let count = 0; count < MAX_STARTS && !skipped; count++) {
    const start = lower.indexOf('@import', position);
    if (start < 0) break;
    position = start + 7;
    // no two adjacent quantifiers may accept the same character
    const match =
      /\s*(?:url\(\s*(?:"([^"]*)"\s*\)|'([^']*)'\s*\)|([^\s"')][^"')]*)\))|"([^"]*)"|'([^']*)')/iy;
    const found = match.exec(css.slice(position, position + MAX_TAG));
    const href = found?.slice(1).find((group) => group !== undefined);
    const resolved = href ? resolveHttps(href, base) : '';
    if (!resolved || imports.includes(resolved)) continue;
    if (imports.length < MAX_SHEETS) imports.push(resolved);
    else skipped = true;
  }

  position = 0;
  for (let count = 0; count < MAX_STARTS && faces.length < MAX_FACE_RULES; count++) {
    const start = lower.indexOf('@font-face', position);
    if (start < 0) break;
    let cursor = start + 10;
    while (cursor < css.length && /\s/.test(css[cursor] ?? '')) cursor++;
    if (css[cursor] !== '{') {
      position = start + 10;
      continue;
    }
    let end = css.indexOf('}', cursor + 1);
    if (end < 0) {
      if (cut) break;
      end = css.length;
    }
    position = end + 1;
    const values = declarations(css.slice(cursor + 1, end));
    const family = unquote(values.get('font-family') ?? '').slice(0, 200);
    if (!family) continue;
    const fullRange = (values.get('unicode-range') ?? '').slice(0, MAX_SCORED_RANGE);
    const range = fullRange.slice(0, MAX_RANGE);
    const weight = (values.get('font-weight') ?? '').slice(0, 20);
    const style = /italic|oblique/i.test(values.get('font-style') ?? '') ? 'italic' : 'normal';
    if (rules.length < MAX_RULES && fullRange.length <= MAX_RANGE)
      rules.push({ family, weight, style, ...(range ? { unicodeRange: range } : {}) });
    else rulesCut = true;
    const url = bestUrl(values.get('src') ?? '', base);
    const latin = latinCoverage(fullRange);
    // a slice may hold Latin letters too, next to the Latin file
    const eligible = sliced ? Boolean(fullRange) : !latin;
    const score = eligible ? countCovered(fullRange, points) : 0;
    faces.push({
      face: { family, weight: weightOf(weight), style, ...(url ? { url } : {}) },
      latin,
      ...(score > 0 ? { script: score } : {}),
    });
  }
  const truncated = cut || lower.indexOf('@font-face', position) >= 0;
  return { faces, rules, imports, truncated, skipped, rulesCut };
}

export function mergeFaces(parts: ScannedCss['faces']): ScannedFace[] {
  return mergeAll(parts).faces;
}

export function mergeAll(parts: ScannedCss['faces']): { faces: ScannedFace[]; dropped: boolean } {
  const slots = new Map<string, number>();
  const result: ScannedPart[] = [];
  const extra = new Map<string, ScannedFace>();
  const keyOf = ({ face }: ScannedPart) =>
    `${face.family.toLowerCase()}|${face.weight}|${face.style}`;
  const based = new Set(parts.filter((part) => !part.script).map(keyOf));
  const best = new Map<string, ScannedPart>();
  let dropped = false;
  for (const part of parts) {
    if (part.script && part.script > (best.get(keyOf(part))?.script ?? 0))
      best.set(keyOf(part), part);
  }
  for (const part of parts) {
    const key = keyOf(part);
    if (part.script && best.get(key) !== part) continue;
    if (part.script && based.has(key)) {
      if (!extra.has(key) && extra.size < MAX_FACES) extra.set(key, part.face);
      else if (!extra.has(key)) dropped = true;
      continue;
    }
    const slot = slots.get(key);
    if (slot === undefined) {
      if (result.length >= MAX_FACES) {
        dropped = true;
        continue;
      }
      slots.set(key, result.length);
      result.push(part);
    } else if (part.latin > (result[slot]?.latin ?? 0)) {
      result[slot] = part;
    }
  }
  // script faces come last so they never displace the others from a cap
  const all = [...result.map((part) => part.face), ...extra.values()];
  return { faces: all.slice(0, MAX_FACES), dropped: dropped || all.length > MAX_FACES };
}
