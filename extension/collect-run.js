async function fontstayCollect(win, doc, options = {}) {
  const toBase64 = (buffer) => {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let index = 0; index < bytes.length; index += 32768) {
      binary += String.fromCharCode(...bytes.subarray(index, index + 32768));
    }
    return btoa(binary);
  };
  const MAX_FILES = 8;
  const MAX_FILE = 10485760;
  const MAX_TOTAL = 31457280;
  const MAX_FACES = 64;
  const MAX_PARTS = 4096;
  const MAX_RULES = 256;
  const MAX_RANGE = 1500;
  const MAX_SHEETS = 6;
  const MAX_BLOCKS = 60;
  const MAX_BLOCK_TEXT = 400;
  const BLOCKS = 'h1,h2,h3,p,li,blockquote,button';
  const CHROME = 'body > header,nav,footer,aside,[aria-hidden="true"]';
  const MAX_CSS = 500000;
  const readBounded = async (response, limit, budget) => {
    if (!response.ok || Number(response.headers.get('content-length')) > limit) {
      throw new Error('skipped');
    }
    if (!response.body) {
      const buffer = await response.arrayBuffer();
      if (buffer.byteLength > limit) throw new Error('skipped');
      return buffer;
    }
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (budget) budget.left -= value.byteLength;
      if (size > limit || (budget && budget.left < 0)) {
        await reader.cancel();
        throw new Error('skipped');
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
  };
  const RANK = { woff2: 0, woff: 1, truetype: 2, opentype: 3, ttf: 2, otf: 3 };
  const unquote = (text) =>
    String(text)
      .trim()
      .replace(/^["']|["']$/g, '');
  const weightOf = (value) => {
    const number = Number.parseInt(String(value), 10);
    if (number >= 1 && number <= 1000) return number;
    return /bold/i.test(String(value)) ? 700 : 400;
  };
  const secure = (url, base) => {
    try {
      const parsed = new URL(url, base);
      return parsed.protocol === 'https:' ? parsed.href : '';
    } catch {
      return '';
    }
  };
  const bestUrl = (src, base) => {
    const pattern = /url\(\s*["']?([^"')]+)["']?\s*\)(?:\s*format\(\s*["']?([^"')]+)["']?\s*\))?/gi;
    let best = '';
    let bestRank = 99;
    for (const match of src.matchAll(pattern)) {
      const href = secure(match[1], base);
      const kind = (match[2] || match[1].split('?')[0].split('.').pop() || '').toLowerCase();
      const rank = Object.hasOwn(RANK, kind) ? RANK[kind] : 50;
      if (href && rank < bestRank) {
        best = href;
        bestRank = rank;
      }
    }
    return best;
  };

  const covers = (range, points) => {
    if (!range) return true;
    return range.split(',').some((part) => {
      const match = /^u\+([0-9a-f?]+)(?:-([0-9a-f]+))?$/i.exec(part.trim());
      if (!match) return false;
      const wild = match[1].includes('?');
      const low = Number.parseInt(match[1].replace(/\?/g, '0'), 16);
      const high = wild
        ? Number.parseInt(match[1].replace(/\?/g, 'f'), 16)
        : match[2]
          ? Number.parseInt(match[2], 16)
          : low;
      return points.some((point) => point >= low && point <= high);
    });
  };
  const count = (range, list) => list.filter((code) => covers(range, [code])).length;
  const ascii = [...Array(95).keys()].map((code) => code + 32);

  const parts = new Map();
  const faceRules = [];
  const pending = [];
  const queued = new Set();
  const defer = (href, base) => {
    const url = secure(href, base);
    if (!url || queued.has(url) || queued.size >= MAX_SHEETS) return;
    queued.add(url);
    pending.push(url);
  };
  const wanted = [].concat(options.scriptPoint || []);
  const addFace = (face, range) => {
    const base = covers(range, [0x41, 0x61]) ? count(range, ascii) : 0;
    const score = (wanted.length > 1 ? range : !base) ? count(range, wanted) : 0;
    const key = `${face.family.toLowerCase()}|${face.weight}|${face.style}`;
    const id = `${key}|${score ? 's' : !!base}`;
    const kept = parts.get(id);
    if (kept ? (score ? score > kept.score : base > kept.base) : parts.size < MAX_PARTS) {
      parts.set(id, { face, key, base, score });
    }
  };
  const mergeParts = () => {
    const all = [...parts.values()];
    const based = new Set(all.filter((part) => !part.score).map((part) => part.key));
    const main = new Map();
    const extra = new Map();
    for (const part of all) {
      if (part.score && based.has(part.key)) {
        extra.set(part.key, part);
      } else if (!main.has(part.key) || part.base > main.get(part.key).base) {
        main.set(part.key, part);
      }
    }
    const faces = (map) => [...map.values()].slice(0, MAX_FACES).map((part) => part.face);
    return [faces(main), faces(extra)];
  };
  const walk = (rules, base) => {
    for (let index = 0; index < rules.length; index++) {
      const rule = rules[index];
      if (rule.type === 5) {
        const family = unquote(rule.style.getPropertyValue('font-family'));
        if (!family) continue;
        const url = bestUrl(rule.style.getPropertyValue('src'), base);
        const range = rule.style.getPropertyValue('unicode-range');
        if (faceRules.length < MAX_RULES && range.length <= MAX_RANGE) {
          faceRules.push({
            family,
            weight: rule.style.getPropertyValue('font-weight').slice(0, 20),
            style: /italic|oblique/i.test(rule.style.getPropertyValue('font-style'))
              ? 'italic'
              : 'normal',
            unicodeRange: range,
          });
        }
        addFace(
          {
            family,
            weight: weightOf(rule.style.getPropertyValue('font-weight')),
            style: /italic|oblique/i.test(rule.style.getPropertyValue('font-style'))
              ? 'italic'
              : 'normal',
            ...(url ? { url } : {}),
          },
          rule.style.getPropertyValue('unicode-range'),
        );
      } else if (rule.type === 3) {
        let inner;
        try {
          inner = rule.styleSheet?.cssRules;
        } catch {}
        if (inner) walk(inner, rule.styleSheet.href || base);
        else defer(rule.href, base);
      } else if (rule.cssRules) {
        walk(rule.cssRules, base);
      }
    }
  };
  const textRules = (text) => {
    const css = text.slice(0, MAX_CSS).replace(/\/\*[\s\S]*?\*\//g, '');
    const imports = [];
    for (const match of css.matchAll(
      /@import\s+(?:url\(\s*["']?([^"')]+)["']?\s*\)|["']([^"']+)["'])/gi,
    )) {
      imports.push(match[1] || match[2]);
    }
    const rules = [];
    for (const block of css.matchAll(/@font-face\s*\{([^}]*)\}/gi)) {
      const props = new Map();
      for (const declaration of block[1].split(/;(?![^(]*\))/)) {
        const colon = declaration.indexOf(':');
        if (colon > 0) {
          props.set(
            declaration.slice(0, colon).trim().toLowerCase(),
            declaration.slice(colon + 1).trim(),
          );
        }
      }
      rules.push({ type: 5, style: { getPropertyValue: (name) => props.get(name) ?? '' } });
    }
    return { rules, imports };
  };
  for (const sheet of Array.from(doc.styleSheets)) {
    try {
      walk(sheet.cssRules, sheet.href || doc.baseURI);
    } catch {
      defer(sheet.href, doc.baseURI);
    }
  }
  for (let depth = 0; depth < 2 && pending.length > 0; depth++) {
    const batch = pending.splice(0);
    const texts = await Promise.allSettled(
      batch.map(async (url) => {
        const response = await win.fetch(url, {
          credentials: 'omit',
          signal: AbortSignal.timeout(8000),
        });
        return new TextDecoder().decode(await readBounded(response, MAX_CSS));
      }),
    );
    texts.forEach((result, position) => {
      if (result.status !== 'fulfilled') return;
      const { rules, imports } = textRules(result.value);
      walk(rules, batch[position]);
      for (const href of imports) defer(href, batch[position]);
    });
  }

  const used = [];
  const roles = [
    ['body', 'body'],
    ['h1', 'h1'],
    ['h2', 'h2'],
    ['h3', 'h3'],
    ['button', 'button'],
  ];
  for (const [role, selector] of roles) {
    const element = doc.querySelector(selector);
    if (!element) continue;
    const style = win.getComputedStyle(element);
    const size = Number.parseFloat(style.fontSize);
    const line = Number.parseFloat(style.lineHeight);
    used.push({
      role,
      family: style.fontFamily,
      size,
      weight: weightOf(style.fontWeight),
      ...(Number.isFinite(line) && size > 0 ? { lineHeight: line / size } : {}),
    });
  }

  const px = (value) => {
    const number = Number.parseFloat(value);
    return Number.isFinite(number) ? Math.max(0, number) : 0;
  };
  const found = [];
  for (const element of Array.from(doc.querySelectorAll(BLOCKS))) {
    if (found.length >= MAX_BLOCKS) break;
    if (element.querySelector(BLOCKS) || element.closest(CHROME)) continue;
    const text = String(element.textContent ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_BLOCK_TEXT);
    const rect = element.getBoundingClientRect();
    if (!text || !(rect.width > 0) || !(rect.height > 0)) continue;
    const style = win.getComputedStyle(element);
    if (style.position === 'fixed' || style.visibility === 'hidden') continue;
    const size = Number.parseFloat(style.fontSize);
    const line = Number.parseFloat(style.lineHeight);
    found.push({
      left: rect.left,
      block: {
        tag: element.tagName.toLowerCase(),
        text,
        fontPx: size,
        width: rect.width,
        marginTop: px(style.marginTop),
        marginBottom: px(style.marginBottom),
        padX:
          (px(style.paddingLeft) +
            px(style.paddingRight) +
            px(style.borderLeftWidth) +
            px(style.borderRightWidth)) /
          2,
        padY:
          (px(style.paddingTop) +
            px(style.paddingBottom) +
            px(style.borderTopWidth) +
            px(style.borderBottomWidth)) /
          2,
        ...(Number.isFinite(line) && size > 0 ? { lineHeight: line / size } : {}),
      },
    });
  }
  const origin = found.reduce((least, item) => Math.min(least, item.left), Infinity);
  const blocks = found.map(({ left, block }) => ({ ...block, indent: Math.max(0, left - origin) }));

  const families = new Set(
    used.flatMap((item) => item.family.split(',').map((name) => unquote(name).toLowerCase())),
  );
  const [faces, extra] = mergeParts();
  const byUse = (list) =>
    [...list].sort(
      (a, b) =>
        Number(families.has(b.family.toLowerCase())) - Number(families.has(a.family.toLowerCase())),
    );
  const ordered = [...byUse(faces), ...byUse(extra)];
  const urls = [...new Set(ordered.map((face) => face.url).filter(Boolean))].slice(0, MAX_FILES);
  const budget = { left: MAX_TOTAL };
  const results = await Promise.allSettled(
    urls.map(async (url) => {
      const response = await win.fetch(url, {
        credentials: 'omit',
        signal: AbortSignal.timeout(8000),
      });
      return { url, bytes: await readBounded(response, MAX_FILE, budget) };
    }),
  );
  const files = [];
  let total = 0;
  for (const result of results) {
    if (result.status !== 'fulfilled') continue;
    const { url, bytes } = result.value;
    if (
      bytes.byteLength === 0 ||
      bytes.byteLength > MAX_FILE ||
      total + bytes.byteLength > MAX_TOTAL
    ) {
      continue;
    }
    total += bytes.byteLength;
    const name = url.split('?')[0].split('/').pop() || 'font';
    files.push(options.base64 ? { name, base64: toBase64(bytes) } : { name, bytes });
  }

  return {
    v: 1,
    origin: win.location.origin,
    title: doc.title,
    faces: [...faces, ...extra].slice(0, MAX_FACES),
    rules: faceRules,
    used,
    blocks,
    viewport: win.innerWidth,
    files,
  };
}

fontstayCollect(window, document, { base64: true, scriptPoint: globalThis.fontstayScriptPoint });
