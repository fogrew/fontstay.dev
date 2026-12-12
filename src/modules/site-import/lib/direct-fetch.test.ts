import { describe, expect, it } from 'vitest';
import { directImport } from './direct-fetch';
import {
  includesScript,
  isPrivateHost,
  mergeAll,
  mergeFaces,
  parsePublicUrl,
  scanCss,
  scanPage,
} from './scan';

const FONT = new Uint8Array([0, 1, 0, 0, 1, 2, 3, 4]);

function site(files: Record<string, { body: string | Uint8Array; type?: string }>): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input);
    const file = files[url];
    if (!file) throw new TypeError('blocked by CORS');
    const response = new Response(file.body as BodyInit, {
      headers: { 'content-type': file.type ?? 'text/html' },
    });
    Object.defineProperty(response, 'url', { value: url });
    return response;
  }) as typeof fetch;
}

describe('parsePublicUrl', () => {
  it('accepts https hosts and adds the scheme when missing', () => {
    expect(parsePublicUrl('https://example.com/a')?.href).toBe('https://example.com/a');
    expect(parsePublicUrl('example.com')?.href).toBe('https://example.com/');
  });

  it.each([
    'http://example.com',
    'javascript:alert(1)',
    'https://user:pass@example.com',
    'https://example.com:8443',
    'https://exa mple.com',
    '',
  ])('rejects %s', (raw) => {
    expect(parsePublicUrl(raw)).toBeNull();
  });
});

describe('isPrivateHost', () => {
  it.each([
    'localhost',
    'app.localhost',
    '127.0.0.1',
    '10.0.0.5',
    '2130706433',
    '[::1]',
    'printer.local',
    'wiki.internal',
    'intranet',
    'localhost.',
    'router.home.arpa',
    'router.home.arpa.',
    'printer.localdomain',
    'host.private',
    '4.3.2.1.in-addr.arpa',
    'x.onion',
    '0x7f.1',
    '0177.0.0.1',
    '1.2.3.4.',
    'LOCALHOST',
    'a.LOCAL',
  ])('blocks %s', (host) => {
    const url = parsePublicUrl(`https://${host}`);
    expect(url === null || isPrivateHost(url.hostname)).toBe(true);
    expect(isPrivateHost(host)).toBe(true);
  });

  it.each(['localhost..', 'a.local..', 'x.home.arpa...', '[::ffff:7f00:1]', '[2001:db8::1]'])(
    'blocks the raw form %s',
    (host) => {
      expect(isPrivateHost(host)).toBe(true);
    },
  );

  it.each(['example.com', 'example.com.', 'cdn.example.co.uk', 'site.test', 'locale.example.com'])(
    'allows %s',
    (host) => {
      expect(isPrivateHost(host)).toBe(false);
    },
  );
});

describe('scanPage', () => {
  it('finds stylesheet links and inline styles, ignoring comments and alternates', () => {
    const scan = scanPage(
      `<!-- <link rel="stylesheet" href="/old.css"> -->
       <LINK REL="Stylesheet" HREF="/a.css?x=1&amp;y=2">
       <link rel="alternate stylesheet" href="/alt.css">
       <link rel="preload" href="/pre.css">
       <link rel=stylesheet href=//cdn.example.org/b.css>
       <link rel="stylesheet" href="http://insecure.test/c.css">
       <style>@font-face{font-family:A}</style>`,
      'https://example.com/page/',
    );
    expect(scan.hrefs).toEqual([
      'https://example.com/a.css?x=1&y=2',
      'https://cdn.example.org/b.css',
    ]);
    expect(scan.inline).toEqual(['@font-face{font-family:A}']);
  });

  it('stays fast on hostile input with unclosed tags', () => {
    const hostile = `${'<link '.repeat(200_000)}${'<style>'.repeat(200_000)}`;
    const started = performance.now();
    scanPage(hostile, 'https://example.com/');
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it.each([' ', 'a ', 'a =', 'a="', '&amp'])('stays fast on tags full of %j', (unit) => {
    const hostile = `<link ${unit.repeat(1900 / unit.length)}>`.repeat(1000);
    const started = performance.now();
    scanPage(hostile, 'https://example.com/');
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe('scanCss', () => {
  it('reads faces, rules, the best source and imports', () => {
    const css = scanCss(
      `@import url("/more.css");
       @import "https://cdn.example.org/x.css";
       @font-face {
         font-family: "Inter";
         font-weight: 700;
         font-style: italic;
         unicode-range: U+0000-00FF;
         src: url(/i.ttf) format("truetype"), url(/i.woff2) format("woff2"), url(data:font/woff2;base64,AAAA);
       }`,
      'https://example.com/css/site.css',
    );
    expect(css.imports).toEqual(['https://example.com/more.css', 'https://cdn.example.org/x.css']);
    expect(css.rules).toEqual([
      { family: 'Inter', weight: '700', style: 'italic', unicodeRange: 'U+0000-00FF' },
    ]);
    expect(css.faces[0]?.face).toEqual({
      family: 'Inter',
      weight: 700,
      style: 'italic',
      url: 'https://example.com/i.woff2',
    });
    expect(css.faces[0]?.latin).toBeGreaterThan(0);
  });

  it('stays fast on a hostile src value', () => {
    const hostile = `@font-face{font-family:a;src:${'url( '.repeat(1600)}}`.repeat(60);
    const started = performance.now();
    scanCss(hostile, 'https://example.com/');
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('stays fast on hostile input with unclosed rules', () => {
    const started = performance.now();
    scanCss(`${'@font-face{'.repeat(40_000)}${'@import '.repeat(40_000)}`, 'https://example.com/');
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe('directImport', () => {
  const page = `<link rel="stylesheet" href="/site.css"><style>@font-face{font-family:Inline;src:url(/inline.woff2)}</style>`;
  const css = `@font-face{font-family:Site;font-weight:400;src:url(/site.woff2) format("woff2")}`;

  it('collects faces and font files from a CORS-readable site', async () => {
    const result = await directImport('https://example.com/', {
      fetcher: site({
        'https://example.com/': { body: page },
        'https://example.com/site.css': { body: css, type: 'text/css' },
        'https://example.com/site.woff2': { body: FONT, type: 'font/woff2' },
        'https://example.com/inline.woff2': { body: FONT, type: 'font/woff2' },
      }),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.origin).toBe('https://example.com');
    expect(result.value.verified).toBe(true);
    expect(result.value.faces.map((face) => face.family).sort()).toEqual(['Inline', 'Site']);
    expect(result.value.files.map((file) => file.name).sort()).toEqual([
      'inline.woff2',
      'site.woff2',
    ]);
  });

  it('accepts a stylesheet address directly', async () => {
    const result = await directImport('https://example.com/site.css', {
      fetcher: site({
        'https://example.com/site.css': { body: css, type: 'text/css' },
        'https://example.com/site.woff2': { body: FONT },
      }),
    });
    expect(result.ok && result.value.files.length).toBe(1);
  });

  it('keeps download links when font files cannot be read', async () => {
    const result = await directImport('https://example.com/', {
      fetcher: site({
        'https://example.com/': { body: '<link rel="stylesheet" href="/site.css">' },
        'https://example.com/site.css': { body: css, type: 'text/css' },
      }),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.files).toEqual([]);
    expect(result.value.faces[0]?.url).toBe('https://example.com/site.woff2');
  });

  it('reports each failure kind', async () => {
    const blocked = site({});
    expect(await directImport('not a url', { fetcher: blocked })).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(await directImport('https://localhost/', { fetcher: blocked })).toEqual({
      ok: false,
      reason: 'blocked',
    });
    expect(await directImport('https://example.com/', { fetcher: blocked })).toEqual({
      ok: false,
      reason: 'unreachable',
    });
    const notFound = (async () => new Response('', { status: 404 })) as typeof fetch;
    expect(await directImport('https://example.com/', { fetcher: notFound })).toEqual({
      ok: false,
      reason: 'status',
    });
    const noStyles = site({ 'https://example.com/': { body: '<p>hi</p>' } });
    expect(await directImport('https://example.com/', { fetcher: noStyles })).toEqual({
      ok: false,
      reason: 'no-fonts',
    });
    const closedStyles = site({
      'https://example.com/': {
        body: '<link rel="stylesheet" href="https://cdn.example.org/a.css">',
      },
    });
    expect(await directImport('https://example.com/', { fetcher: closedStyles })).toEqual({
      ok: false,
      reason: 'stylesheets',
    });
  });

  it('refuses a redirect that lands on a private host', async () => {
    const redirected = (async () => {
      const response = new Response('<link rel="stylesheet" href="/a.css">');
      Object.defineProperty(response, 'url', { value: 'https://192.168.0.1/' });
      return response;
    }) as typeof fetch;
    expect(await directImport('https://example.com/', { fetcher: redirected })).toEqual({
      ok: false,
      reason: 'blocked',
    });
  });

  it('follows redirects by hand and refuses a hop to a private host', async () => {
    const requested: string[] = [];
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      requested.push(String(input));
      expect(init?.redirect).toBe('manual');
      const url = String(input);
      if (url === 'https://example.com/') {
        return new Response(null, {
          status: 302,
          headers: { location: 'https://router.home.arpa/' },
        });
      }
      throw new Error('a private hop must not be requested');
    }) as typeof fetch;
    expect(await directImport('https://example.com/', { fetcher })).toEqual({
      ok: false,
      reason: 'blocked',
    });
    expect(requested).toEqual(['https://example.com/']);
  });

  it('refuses a private host reached through a public middle hop', async () => {
    const requested: string[] = [];
    const redirect = (to: string) => new Response(null, { status: 301, headers: { location: to } });
    const fetcher = (async (input: RequestInfo | URL) => {
      const url = String(input);
      requested.push(url);
      if (url === 'https://example.com/') return redirect('https://cdn.example.org/a');
      if (url === 'https://cdn.example.org/a') return redirect('https://localhost../final');
      throw new Error('unreachable');
    }) as typeof fetch;
    expect(await directImport('https://example.com/', { fetcher })).toEqual({
      ok: false,
      reason: 'blocked',
    });
    expect(requested).toEqual(['https://example.com/', 'https://cdn.example.org/a']);
  });

  it('follows public redirects up to the hop cap and resolves relative locations', async () => {
    const files = {
      'https://example.com/final': {
        body: '<style>@font-face{font-family:A;src:url(/f.woff2)}</style>',
      },
      'https://example.com/f.woff2': { body: FONT, type: 'font/woff2' },
    };
    const inner = site(files);
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === 'https://example.com/') {
        return new Response(null, { status: 302, headers: { location: '/hop' } });
      }
      if (url === 'https://example.com/hop') {
        return new Response(null, { status: 307, headers: { location: 'final' } });
      }
      return inner(input, init);
    }) as typeof fetch;
    const result = await directImport('https://example.com/', { fetcher });
    expect(result.ok).toBe(true);

    let count = 0;
    const endless = (async () => {
      count++;
      return new Response(null, { status: 302, headers: { location: `/n${count}` } });
    }) as typeof fetch;
    expect(await directImport('https://example.com/', { fetcher: endless })).toEqual({
      ok: false,
      reason: 'unreachable',
    });
    expect(count).toBe(6);
  });

  it('refuses a redirect to http or one without a location', async () => {
    const toHttp = (async () =>
      new Response(null, {
        status: 302,
        headers: { location: 'http://example.com/' },
      })) as typeof fetch;
    expect(await directImport('https://example.com/', { fetcher: toHttp })).toEqual({
      ok: false,
      reason: 'blocked',
    });
    const bare = (async () => new Response(null, { status: 302 })) as typeof fetch;
    expect(await directImport('https://example.com/', { fetcher: bare })).toEqual({
      ok: false,
      reason: 'status',
    });
  });

  it('falls back to a followed request when the browser hides the redirect', async () => {
    const modes: (string | undefined)[] = [];
    const fetcher = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      modes.push(init?.redirect);
      if (init?.redirect === 'manual') {
        const response = new Response(null);
        Object.defineProperty(response, 'type', { value: 'opaqueredirect' });
        return response;
      }
      const response = new Response('<link rel="stylesheet" href="/a.css">');
      Object.defineProperty(response, 'url', { value: 'https://router.home.arpa/' });
      return response;
    }) as typeof fetch;
    expect(await directImport('https://example.com/', { fetcher })).toEqual({
      ok: false,
      reason: 'blocked',
    });
    expect(modes).toEqual(['manual', 'follow']);
  });

  it('never sends credentials or a referrer and skips oversized bodies', async () => {
    const seen: RequestInit[] = [];
    const fetcher = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      seen.push(init ?? {});
      return new Response('x', { headers: { 'content-length': String(50_000_000) } });
    }) as typeof fetch;
    const result = await directImport('https://example.com/', { fetcher });
    expect(result).toEqual({ ok: false, reason: 'unreachable' });
    expect(seen[0]).toMatchObject({
      mode: 'cors',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
  });
});

describe('limits and ordering', () => {
  const faceCss = (family: string, url: string, range = '') =>
    `@font-face{font-family:${family};${range ? `unicode-range:${range};` : ''}src:url(${url})}`;

  it('prefers the latin subset of a face and caps the face count', () => {
    const css = scanCss(
      `${faceCss('A', '/cyr.woff2', 'U+0400-04FF')}${faceCss('A', '/lat.woff2', 'U+0000-00FF')}`,
      'https://example.com/',
    );
    expect(mergeFaces(css.faces)[0]?.url).toBe('https://example.com/lat.woff2');
    const many = scanCss(
      Array.from({ length: 100 }, (_, index) => faceCss(`F${index}`, '/f.woff2')).join(''),
      'https://example.com/',
    );
    expect(mergeFaces(many.faces)).toHaveLength(64);
  });

  it('downloads at most eight font files', async () => {
    const files: Record<string, { body: string | Uint8Array; type?: string }> = {
      'https://example.com/': { body: '<link rel="stylesheet" href="/s.css">' },
      'https://example.com/s.css': {
        body: Array.from({ length: 12 }, (_, index) =>
          faceCss(`F${index}`, `/f${index}.woff2`),
        ).join(''),
        type: 'text/css',
      },
    };
    for (let index = 0; index < 12; index++) {
      files[`https://example.com/f${index}.woff2`] = { body: FONT };
    }
    const result = await directImport('https://example.com/', { fetcher: site(files) });
    expect(result.ok && result.value.files.length).toBe(8);
    expect(result.ok && result.value.faces.length).toBe(12);
  });

  it('does not request private sub-resources named by the page', async () => {
    const requested: string[] = [];
    const fetcher = (async (input: RequestInfo | URL) => {
      requested.push(String(input));
      return new Response(
        '<link rel="stylesheet" href="https://192.168.0.1/a.css"><link rel="stylesheet" href="https://intranet/b.css"><link rel="stylesheet" href="https://example.com:8443/c.css">',
      );
    }) as typeof fetch;
    const result = await directImport('https://example.com/', { fetcher });
    expect(result).toEqual({ ok: false, reason: 'stylesheets' });
    expect(requested).toEqual(['https://example.com/']);
  });

  it('keeps linked stylesheets ahead of inline imports when the sheet limit is reached', async () => {
    const imports = Array.from({ length: 8 }, (_, index) => `@import "/i${index}.css";`).join('');
    const requested: string[] = [];
    const fetcher = (async (input: RequestInfo | URL) => {
      const url = String(input);
      requested.push(url);
      if (url === 'https://example.com/') {
        return new Response(`<style>${imports}</style><link rel="stylesheet" href="/real.css">`);
      }
      return new Response('', { headers: { 'content-type': 'text/css' } });
    }) as typeof fetch;
    await directImport('https://example.com/', { fetcher });
    expect(requested).toContain('https://example.com/real.css');
  });

  it('stops when the caller aborts', async () => {
    const controller = new AbortController();
    controller.abort();
    const fetcher = ((_input: RequestInfo | URL, init?: RequestInit) =>
      init?.signal?.aborted
        ? Promise.reject(new DOMException('aborted', 'AbortError'))
        : Promise.resolve(new Response(''))) as typeof fetch;
    expect(
      await directImport('https://example.com/', { fetcher, signal: controller.signal }),
    ).toEqual({ ok: false, reason: 'unreachable' });
  });
});

describe('mergeFaces with a locale script', () => {
  const rule = (range: string, file: string) =>
    `@font-face{font-family:A;src:url(/${file}.woff2);unicode-range:${range}}`;
  const css = `${rule('U+0400-045F', 'cyr')}${rule('U+0000-00FF', 'lat')}`;
  const urls = (point?: number) =>
    mergeFaces(scanCss(css, 'https://a.test/', point).faces).map((face) => face.url);

  it('keeps the script file next to the Latin one', () => {
    expect(urls()).toEqual(['https://a.test/lat.woff2']);
    expect(urls(0x430)).toEqual(['https://a.test/lat.woff2', 'https://a.test/cyr.woff2']);
  });

  it('leaves a family without a Latin counterpart in place', () => {
    const lone = rule('U+0400-045F', 'cyr').replace('font-family:A', 'font-family:B');
    const faces = mergeFaces(scanCss(`${lone}${css}`, 'https://a.test/', 0x430).faces);
    expect(faces.map((face) => face.family)).toEqual(['B', 'A', 'A']);
  });

  it('claims the script files only when they are all there', () => {
    const scan = scanCss(css, 'https://a.test/', 0x430);
    const faces = mergeFaces(scan.faces);
    const value = { faces, rules: scan.rules, files: [{}, {}] };
    expect(includesScript(value, 0x430)).toBe(true);
    expect(includesScript({ ...value, files: [] }, 0x430)).toBe(false);
    expect(includesScript({ ...value, files: [{}] }, 0x430)).toBe(false);
    expect(includesScript({ ...value, faces: faces.map(({ url, ...face }) => face) }, 0x430)).toBe(
      false,
    );
  });

  it('does not claim the script files when a script-only family has no source', () => {
    const other = `@font-face{font-family:B;src:local(B);unicode-range:U+0400-045F}`;
    const scan = scanCss(`${css}${other}`, 'https://a.test/', 0x430);
    const value = { faces: mergeFaces(scan.faces), rules: scan.rules, files: [{}, {}, {}] };
    expect(includesScript(value, 0x430)).toBe(false);
    const only = scanCss(css, 'https://a.test/', 0x430);
    expect(
      includesScript({ faces: mergeFaces(only.faces), rules: only.rules, files: [{}, {}] }, 0x430),
    ).toBe(true);
  });

  it('matches the family name case-insensitively and rejects non-HTTPS sources', () => {
    const other = `@font-face{font-family:b;src:url(http://a.test/b.woff2);unicode-range:U+0400-045F}`;
    const scan = scanCss(`${css}${other}`, 'https://a.test/', 0x430);
    const faces = [
      ...mergeFaces(scan.faces),
      { family: 'B', weight: 400, style: 'normal' as const },
    ];
    expect(includesScript({ faces, rules: scan.rules, files: [{}, {}, {}] }, 0x430)).toBe(false);
  });

  it('keeps every Latin file ahead of the script files', () => {
    const many = Array.from({ length: 40 }, (_, index) =>
      css.replaceAll('font-family:A', `font-family:F${index}`),
    ).join('');
    const faces = mergeFaces(scanCss(many, 'https://a.test/', 0x430).faces);
    expect(faces).toHaveLength(64);
    expect(faces.slice(0, 40).every((face) => face.url?.endsWith('lat.woff2'))).toBe(true);
  });
});

describe('numbered slices in a scanned sheet', () => {
  const rule = (range: string, file: string, weight = 400) =>
    `@font-face{font-family:J;font-weight:${weight};src:url(/${file}.woff2);unicode-range:${range}}`;
  const points = [0x3042, 0x3044, 0x3046, 0x30a2];
  const sheet = (weight: number) =>
    [
      ...Array.from({ length: 150 }, (_, index) => rule('U+4E00', `han${index}`, weight)),
      rule('U+0041-004D, U+0061, U+4E00', `partial${weight}`, weight),
      rule('U+3042', `one${weight}`, weight),
      rule('U+0020-007E, U+3040-30FF', `kana${weight}`, weight),
      rule('U+0000-00FF', `latin${weight}`, weight),
    ].join('');

  it('keeps Latin and one slice per weight beyond the stored rule limit', () => {
    const { faces, rules } = scanCss(sheet(400) + sheet(700), 'https://site.test/a.css', points);
    expect(mergeFaces(faces).map((face) => face.url?.split('/').pop())).toEqual([
      'latin400.woff2',
      'latin700.woff2',
      'kana400.woff2',
      'kana700.woff2',
    ]);
    expect(rules).toHaveLength(256);
  });
});

describe('large stylesheets', () => {
  const face = (family: string) => `@font-face{font-family:${family};src:url(/f.woff2)}`;
  const css = (body: string) => ({ body, type: 'text/css' });
  const html = {
    body: '<link rel="stylesheet" href="/a.css"><link rel="stylesheet" href="/big.css">',
  };

  it('reads a sheet over 500,000 characters to its end', () => {
    const scan = scanCss(`${face('A').repeat(12_000)}${face('Last')}`, 'https://a.test/');
    expect(scan.truncated).toBe(true);
    const fits = scanCss(
      `${face('A').repeat(3000)}${' '.repeat(600_000)}${face('Last')}`,
      'https://a.test/',
    );
    expect(fits.faces.at(-1)?.face.family).toBe('Last');
    expect(fits.truncated).toBe(false);
  });

  it.each(['"image/*"', "'*/*'", '"a\\"/*"'])('keeps the rules after the string %s', (text) => {
    const scan = scanCss(`a[accept=${text}]{}${face('A')}`, 'https://a.test/');
    expect(scan.faces.map((part) => part.face.family)).toEqual(['A']);
  });

  it('does not call an unclosed block too large, and reads it', () => {
    const scan = scanCss('@font-face{font-family:A', 'https://a.test/');
    expect(scan.faces.map((part) => part.face.family)).toEqual(['A']);
    expect(scan.truncated).toBe(false);
    expect(scanCss(`${' '.repeat(3_000_000)}x`, 'https://a.test/').truncated).toBe(true);
    const cut = '@font-face{font-family:A;'.padEnd(3_000_001);
    expect(scanCss(cut, 'https://a.test/').faces).toEqual([]);
  });

  it.each([
    ['@import url( "x(1).css" );', 'x(1).css'],
    ["@import url('x(1).css');", 'x(1).css'],
    ['@import url( x(1.css );', 'x(1.css'],
    ['@IMPORT URL(x(1.css) screen;', 'x(1.css'],
    ['@import"x(1.css";', 'x(1.css'],
    ["@import 'x(1.css';", 'x(1.css'],
  ])('reads the address in %s', (css, file) => {
    expect(scanCss(css, 'https://a.test/').imports).toEqual([`https://a.test/${file}`]);
  });

  it.each([
    'a{b:"x\\\r\n/*"}',
    'a{b:url(/img/*.png)}',
    'a{b:URL( /img/*.png )}',
    'a{b:url(/img\\)/*.png)}',
  ])('keeps the rules after %j', (css) => {
    const scan = scanCss(`${css}${face('A')}`, 'https://a.test/');
    expect(scan.faces.map((part) => part.face.family)).toEqual(['A']);
  });

  it.each(['\r', '\f'])('ends an unterminated string at %j', (newline) => {
    const css = `a{b:"x${newline}}/*${face('B')}*/${face('A')}`;
    const scan = scanCss(css, 'https://a.test/');
    expect(scan.faces.map((part) => part.face.family)).toEqual(['A']);
  });

  it.each(['url("a" ', 'url( "a" ', 'myurl(', '-url(', 'éurl('])(
    'still strips a comment after %s',
    (value) => {
      const scan = scanCss(`a{x:${value}/*${face('B')}*/)}${face('A')}`, 'https://a.test/');
      expect(scan.faces.map((part) => part.face.family)).toEqual(['A']);
    },
  );

  it('marks a sheet with more imports than it follows', () => {
    const sheet = (count: number) =>
      Array.from({ length: count }, (_, index) => `@import "${index}.css";`).join('');
    expect(scanCss(sheet(6), 'https://a.test/').skipped).toBe(false);
    expect(scanCss(`${sheet(6)}@import "0.css";`, 'https://a.test/').skipped).toBe(false);
    const many = scanCss(sheet(7), 'https://a.test/');
    expect(many.imports).toHaveLength(6);
    expect(many.skipped).toBe(true);
  });

  it.each([
    ['@import url(', ' '],
    ['@import url("', ' '],
    ['@import ', ' '],
    ['@import url(', 'a '],
    ['@import "', 'a'],
    ['url(', ' '],
    ['', 'url('],
    ['', 'url( '],
    ['', 'url(\\a'],
    ['', '"\\a'],
    ['', "'"],
    ['', '/*'],
    ['', '\r\n'],
    ['@font-face', ' '],
    ['@font-face{font-family:a;src:', 'url( '],
    ['@font-face{font-family:a;unicode-range:', 'u+0,'],
    ['@font-face{font-family:', '" '],
  ])('stays fast on %j followed by repeated %j', (head, unit) => {
    const block = head + unit.repeat(Math.ceil(1980 / unit.length));
    const sheets = [
      block.repeat(Math.ceil(3_000_000 / block.length)),
      head + unit.repeat(Math.ceil(3_000_000 / unit.length)),
    ];
    for (const sheet of sheets) {
      const started = performance.now();
      scanCss(sheet, 'https://example.com/', 0x430);
      expect(performance.now() - started).toBeLessThan(2000);
    }
  });

  it('marks the import when an @import is too deep to follow', async () => {
    const result = await directImport('https://a.test/', {
      fetcher: site({
        'https://a.test/': html,
        'https://a.test/a.css': css(`@import "b.css";${face('A')}`),
        'https://a.test/big.css': css(''),
        'https://a.test/b.css': css('@import "c.css";'),
        'https://a.test/f.woff2': { body: FONT, type: 'font/woff2' },
      }),
    });
    expect(result.ok && result.value.limits).toEqual(['sheets']);
  });

  it.each([
    ['no-fonts', true],
    ['stylesheets', false],
  ])('keeps the reason %s when the sheet limit drops an import', async (reason, readable) => {
    const links = Array.from({ length: 6 }, (_, i) => `<link rel=stylesheet href=/${i}.css>`);
    const sheets = Array.from({ length: 6 }, (_, i) => [`https://a.test/${i}.css`, css('a{}')]);
    const result = await directImport('https://a.test/', {
      fetcher: site({
        'https://a.test/': { body: `${links.join('')}<style>@import "x.css";</style>` },
        ...(readable ? Object.fromEntries(sheets) : {}),
      }),
    });
    expect(result).toEqual({ ok: false, reason });
  });

  it('marks the import when a stylesheet is too large', async () => {
    const result = await directImport('https://a.test/', {
      fetcher: site({
        'https://a.test/': html,
        'https://a.test/a.css': css(face('A')),
        'https://a.test/big.css': css(' '.repeat(3_000_001)),
        'https://a.test/f.woff2': { body: FONT, type: 'font/woff2' },
      }),
    });
    expect(result).toMatchObject({ ok: true, value: { truncated: true } });
  });

  it.each([
    ['linked', 'https://a.test/', { 'https://a.test/': html }],
    ['given', 'https://a.test/big.css', {}],
  ])('names the reason when the only %s stylesheet is too large', async (_name, start, extra) => {
    const result = await directImport(start, {
      fetcher: site({ ...extra, 'https://a.test/big.css': css(' '.repeat(3_000_001)) }),
    });
    expect(result).toEqual({ ok: false, reason: 'too-large' });
  });
});

describe('silent limits', () => {
  const css = (body: string) => ({ body, type: 'text/css' });
  const face = (family: string, extra = '') =>
    `@font-face{font-family:${family};src:url(/f.woff2);${extra}}`;
  const FONT_FILE = { body: FONT, type: 'font/woff2' };

  it('flags a page with more stylesheet links than it reads', () => {
    const links = Array.from({ length: 7 }, (_, i) => `<link rel=stylesheet href=/${i}.css>`);
    const scan = scanPage(links.join(''), 'https://a.test/');
    expect(scan.hrefs).toHaveLength(6);
    expect(scan.skipped).toBe(true);
    expect(scanPage(links.slice(0, 6).join(''), 'https://a.test/').skipped).toBe(false);
  });

  it('flags a page with more inline style blocks than it reads', () => {
    const blocks = Array.from({ length: 21 }, () => '<style>a{}</style>');
    expect(scanPage(blocks.join(''), 'https://a.test/')).toMatchObject({ skipped: true });
    expect(scanPage(blocks.slice(0, 20).join(''), 'https://a.test/').skipped).toBe(false);
  });

  it('flags rules left out of the audit list', () => {
    const many = Array.from({ length: 257 }, (_, i) => face(`F${i}`)).join('');
    expect(scanCss(many, 'https://a.test/').rulesCut).toBe(true);
    const range = `U+${'0'.repeat(1600)}`;
    expect(scanCss(face('A', `unicode-range:${range}`), 'https://a.test/')).toMatchObject({
      rulesCut: true,
      rules: [],
    });
    expect(scanCss(face('A'), 'https://a.test/').rulesCut).toBe(false);
  });

  it('reports the faces beyond the limit', () => {
    const parts = scanCss(
      Array.from({ length: 70 }, (_, i) => `@font-face{font-family:F${i};src:url(/f.woff2)}`).join(
        '',
      ),
      'https://a.test/',
    ).faces;
    expect(mergeAll(parts)).toMatchObject({ dropped: true });
    expect(mergeAll(parts.slice(0, 64)).dropped).toBe(false);
  });

  it('marks the import when a stylesheet fails while others succeed', async () => {
    const result = await directImport('https://a.test/', {
      fetcher: site({
        'https://a.test/': {
          body: '<link rel=stylesheet href=/a.css><link rel=stylesheet href=/missing.css>',
        },
        'https://a.test/a.css': css(face('A')),
        'https://a.test/f.woff2': FONT_FILE,
      }),
    });
    expect(result.ok && result.value.limits).toEqual(['sheets']);
  });

  it('marks the import when the page has more stylesheets than it reads', async () => {
    const links = Array.from({ length: 7 }, (_, i) => `<link rel=stylesheet href=/${i}.css>`);
    const sheets = Object.fromEntries(
      links.map((_, i) => [`https://a.test/${i}.css`, css(i === 0 ? face('A') : 'a{}')]),
    );
    const result = await directImport('https://a.test/', {
      fetcher: site({
        'https://a.test/': { body: links.join('') },
        ...sheets,
        'https://a.test/f.woff2': FONT_FILE,
      }),
    });
    expect(result.ok && result.value.limits).toEqual(['sheets']);
  });

  it('marks the import when the faces exceed the limit', async () => {
    const many = Array.from({ length: 70 }, (_, i) => face(`F${i}`)).join('');
    const result = await directImport('https://a.test/', {
      fetcher: site({
        'https://a.test/': { body: '<link rel=stylesheet href=/a.css>' },
        'https://a.test/a.css': css(many),
        'https://a.test/f.woff2': FONT_FILE,
      }),
    });
    expect(result.ok && result.value.limits).toEqual(['faces']);
  });

  it('reads a quoted @import url with a parenthesis', () => {
    expect(scanCss('@import url("b(2).css");', 'https://a.test/').imports).toEqual([
      'https://a.test/b(2).css',
    ]);
  });
});
