import {
  type ImportedFile,
  type LimitCode,
  type SiteImport,
  sanitizeImport,
} from '@/modules/import-receiver';
import {
  isPrivateHost,
  MAX_CSS,
  MAX_IMPORT_DEPTH,
  MAX_SHEETS,
  mergeAll,
  parsePublicUrl,
  type ScannedCss,
  type ScannedRule,
  scanCss,
  scanPage,
} from './scan';

const MAX_HTML = 2_000_000;
const MAX_FILES = 8;
const MAX_FILE = 10 * 1024 * 1024;
const MAX_TOTAL = 30 * 1024 * 1024;
const TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 5;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export type DirectFailure =
  | 'invalid'
  | 'blocked'
  | 'unreachable'
  | 'status'
  | 'stylesheets'
  | 'too-large'
  | 'no-fonts';

export type DirectResult = { ok: true; value: SiteImport } | { ok: false; reason: DirectFailure };

export interface DirectOptions {
  fetcher?: typeof fetch;
  signal?: AbortSignal;
  scriptPoint?: number | number[] | undefined;
}

class Failure extends Error {
  constructor(readonly reason: DirectFailure) {
    super(reason);
  }
}

class TooLarge extends Failure {
  constructor(reason: DirectFailure = 'unreachable') {
    super(reason);
  }
}

interface Loaded {
  bytes: ArrayBuffer;
  url: string;
  type: string;
}

async function readBounded(response: Response, limit: number, budget?: { left: number }) {
  if (Number(response.headers.get('content-length')) > limit) throw new TooLarge();
  const reader = response.body?.getReader();
  if (!reader) {
    const buffer = await response.arrayBuffer();
    if (budget) budget.left -= buffer.byteLength;
    if (buffer.byteLength > limit || (budget && budget.left < 0)) throw new TooLarge();
    return buffer;
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (budget) budget.left -= value.byteLength;
    if (size > limit || (budget && budget.left < 0)) {
      await reader.cancel();
      throw new TooLarge();
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes.buffer;
}

const discard = (response: Response) => response.body?.cancel().catch(() => undefined);

async function fetchChecked(
  url: string,
  options: DirectOptions,
  timeout: AbortSignal,
): Promise<{ response: Response; url: string }> {
  const fetcher = options.fetcher ?? fetch;
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  const request = (target: string, redirect: RequestRedirect) =>
    fetcher(target, {
      mode: 'cors',
      credentials: 'omit',
      redirect,
      referrerPolicy: 'no-referrer',
      signal,
    });
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const target = parsePublicUrl(current);
    if (!target || isPrivateHost(target.hostname)) throw new Failure('blocked');
    let response: Response;
    try {
      response = await request(current, 'manual');
      if (response.type === 'opaqueredirect') {
        await discard(response);
        response = await request(current, 'follow');
      }
    } catch {
      throw new Failure('unreachable');
    }
    if (!REDIRECT_STATUSES.has(response.status)) return { response, url: current };
    await discard(response);
    const location = response.headers.get('location');
    if (!location) throw new Failure('status');
    try {
      current = new URL(location, current).href;
    } catch {
      throw new Failure('blocked');
    }
  }
  throw new Failure('unreachable');
}

async function load(
  url: string,
  limit: number,
  options: DirectOptions,
  budget?: { left: number },
): Promise<Loaded> {
  const { response, url: requested } = await fetchChecked(
    url,
    options,
    AbortSignal.timeout(TIMEOUT_MS),
  );
  const finalUrl = response.url || requested;
  const parsed = parsePublicUrl(finalUrl);
  if (!parsed || isPrivateHost(parsed.hostname)) {
    await discard(response);
    throw new Failure('blocked');
  }
  if (!response.ok) {
    await discard(response);
    throw new Failure('status');
  }
  const type = response.headers.get('content-type') ?? '';
  try {
    const bytes = await readBounded(response, limit, budget);
    return { bytes, url: parsed.href, type };
  } catch (error) {
    if (error instanceof TooLarge && /text\/css/i.test(type)) throw new TooLarge('too-large');
    throw error instanceof Failure ? error : new Failure('unreachable');
  }
}

const decode = (bytes: ArrayBuffer) => new TextDecoder().decode(bytes);

export async function directImport(
  raw: string,
  options: DirectOptions = {},
): Promise<DirectResult> {
  const start = parsePublicUrl(raw);
  if (!start) return { ok: false, reason: 'invalid' };
  if (isPrivateHost(start.hostname)) return { ok: false, reason: 'blocked' };
  try {
    return { ok: true, value: await collect(start.href, options) };
  } catch (error) {
    if (error instanceof Failure) return { ok: false, reason: error.reason };
    return { ok: false, reason: 'unreachable' };
  }
}

async function collect(startUrl: string, options: DirectOptions): Promise<SiteImport> {
  const page = await load(startUrl, MAX_CSS, options);
  const parts: ScannedCss['faces'] = [];
  const rules: ScannedRule[] = [];
  const seen = new Set<string>();
  let queue: string[] = [];
  let failed = 0;
  let truncated = false;
  let skipped = false;
  let rulesCut = false;

  const take = (css: ScannedCss) => {
    parts.push(...css.faces);
    rules.push(...css.rules);
    truncated ||= css.truncated;
    skipped ||= css.skipped;
    rulesCut ||= css.rulesCut;
    return css.imports;
  };
  const enqueue = (urls: string[]) => {
    for (const url of urls) {
      if (seen.has(url)) continue;
      if (seen.size >= MAX_SHEETS) {
        skipped = true;
        continue;
      }
      seen.add(url);
      queue.push(url);
    }
  };

  const isCss = /text\/css/i.test(page.type) || new URL(page.url).pathname.endsWith('.css');
  if (isCss) {
    enqueue(take(scanCss(decode(page.bytes), page.url, options.scriptPoint)));
  } else {
    if (page.bytes.byteLength > MAX_HTML) throw new Failure('unreachable');
    const scan = scanPage(decode(page.bytes), page.url);
    skipped ||= scan.skipped;
    const inlineImports = scan.inline.flatMap((text) =>
      take(scanCss(text, page.url, options.scriptPoint)),
    );
    enqueue(scan.hrefs);
    enqueue(inlineImports);
  }

  for (let depth = 0; depth < MAX_IMPORT_DEPTH && queue.length > 0; depth++) {
    const batch = queue;
    queue = [];
    const results = await Promise.allSettled(batch.map((url) => load(url, MAX_CSS, options)));
    results.forEach((result) => {
      if (result.status !== 'fulfilled') {
        failed++;
        truncated ||= result.reason instanceof TooLarge;
        return;
      }
      const base = result.value.url;
      const imports = take(scanCss(decode(result.value.bytes), base, options.scriptPoint));
      if (depth + 1 < MAX_IMPORT_DEPTH) enqueue(imports);
      else skipped ||= imports.some((url) => !seen.has(url));
    });
  }

  const merged = mergeAll(parts);
  const faces = merged.faces;
  const urls = [...new Set(faces.map((face) => face.url).filter((url): url is string => !!url))];
  const budget = { left: MAX_TOTAL };
  const downloads = await Promise.allSettled(
    urls.slice(0, MAX_FILES).map(async (url) => ({
      url,
      bytes: (await load(url, MAX_FILE, options, budget)).bytes,
    })),
  );
  const files: ImportedFile[] = [];
  for (const result of downloads) {
    if (result.status !== 'fulfilled' || result.value.bytes.byteLength === 0) continue;
    const name = new URL(result.value.url).pathname.split('/').pop() || 'font';
    files.push({ name, bytes: result.value.bytes });
  }

  const limits: LimitCode[] = [];
  if (skipped || failed > 0) limits.push('sheets');
  if (merged.dropped) limits.push('faces');
  if (rulesCut) limits.push('rules');
  const value = sanitizeImport(
    { v: 1, title: '', faces, rules, used: [], files, truncated, limits },
    new URL(page.url).origin,
    true,
  );
  const usable = value && (value.files.length > 0 || value.faces.some((face) => face.url));
  if (!value || !usable) {
    if (truncated) throw new Failure('too-large');
    throw new Failure(failed > 0 && faces.length === 0 ? 'stylesheets' : 'no-fonts');
  }
  return value;
}
