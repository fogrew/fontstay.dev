export const PAYLOAD_VERSION = 1;
export const MAX_FILES = 8;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_TOTAL_BYTES = 30 * 1024 * 1024;
export const MAX_FACES = 64;
export const MAX_USED = 16;
export const MAX_RULES = 256;
export const MAX_RANGE = 1500;
export const MAX_BLOCKS = 60;
export const MAX_BLOCK_TEXT = 400;
export const MAX_URL = 2000;
export const MAX_METADATA_BYTES = 500_000;

export const LIMIT_CODES = ['sheets', 'faces', 'rules'] as const;
export type LimitCode = (typeof LIMIT_CODES)[number];

export const ROLES = ['body', 'h1', 'h2', 'h3', 'button'] as const;
export type Role = (typeof ROLES)[number];

export interface ImportedFace {
  family: string;
  weight: number;
  style: 'normal' | 'italic';
  url?: string;
}

export interface ImportedRule {
  family: string;
  weight: string;
  style: 'normal' | 'italic';
  unicodeRange?: string;
}

export interface ImportedUse {
  role: Role;
  family: string;
  size: number;
  lineHeight?: number;
  weight: number;
}

export const BLOCK_TAGS = ['h1', 'h2', 'h3', 'p', 'li', 'blockquote', 'button'] as const;
export type BlockTag = (typeof BLOCK_TAGS)[number];

export interface ImportedBlock {
  tag: BlockTag;
  text: string;
  fontPx: number;
  width: number;
  indent: number;
  marginTop: number;
  marginBottom: number;
  padX: number;
  padY: number;
  lineHeight?: number;
}

export interface ImportedFile {
  name: string;
  bytes: ArrayBuffer;
}

export interface SiteImport {
  v: typeof PAYLOAD_VERSION;
  origin: string;
  verified: boolean;
  title: string;
  faces: ImportedFace[];
  rules: ImportedRule[];
  used: ImportedUse[];
  blocks: ImportedBlock[];
  viewport: number;
  files: ImportedFile[];
  truncated?: boolean;
  limits?: LimitCode[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const CONTROL = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;
const KEEP_FORMAT = new Set(String.fromCodePoint(0x200c, 0x200d, 0x200e, 0x200f, 0x61c));

export function cleanText(value: unknown, limit: number): string {
  if (typeof value !== 'string') return '';
  const wellFormed = value.length > limit * 4 ? value.slice(0, limit * 4) : value;
  const stripped = wellFormed
    .toWellFormed()
    .replace(CONTROL, (char) => (KEEP_FORMAT.has(char) ? char : ' '))
    .replace(/(\p{M}{3})\p{M}+/gu, '$1')
    .replace(/\s+/gu, ' ')
    .trim();
  return [...stripped].slice(0, limit).join('');
}

export function cleanName(value: unknown): string {
  const base = cleanText(value, 200).split(/[\\/]/u).pop() ?? '';
  const safe = base.replace(/[^\p{L}\p{N}._ -]/gu, '-').replace(/^\.+/u, '');
  return safe.slice(0, 100) || 'font';
}

export function cleanUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > MAX_URL) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}

function number(value: unknown, min: number, max: number): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
    ? value
    : undefined;
}

function clamped(value: unknown, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : 0;
}

export function cleanOrigin(value: unknown): string {
  if (typeof value !== 'string') return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.origin : '';
  } catch {
    return '';
  }
}

function limitCodes(raw: unknown, extra: readonly LimitCode[]): LimitCode[] {
  const found = new Set<LimitCode>(extra);
  if (Array.isArray(raw)) {
    for (const code of raw.slice(0, 16)) {
      if (LIMIT_CODES.includes(code as LimitCode)) found.add(code as LimitCode);
    }
  }
  return LIMIT_CODES.filter((code) => found.has(code));
}

function faces(raw: unknown): ImportedFace[] {
  if (!Array.isArray(raw)) return [];
  const result: ImportedFace[] = [];
  for (const item of raw.slice(0, MAX_FACES)) {
    if (!isRecord(item)) continue;
    const family = cleanText(item.family, 200);
    if (!family) continue;
    const url = cleanUrl(item.url);
    result.push({
      family,
      weight: number(item.weight, 1, 1000) ?? 400,
      style: item.style === 'italic' ? 'italic' : 'normal',
      ...(url ? { url } : {}),
    });
  }
  return result;
}

const RANGE = /^[Uu+0-9a-fA-F?,\s-]+$/;
const WEIGHT = /^(?:normal|bold|[1-9]\d{0,3}(?:\s+[1-9]\d{0,3})?)$/;

function rules(raw: unknown): { list: ImportedRule[]; cut: boolean } {
  if (!Array.isArray(raw)) return { list: [], cut: false };
  const result: ImportedRule[] = [];
  let cut = raw.length > MAX_RULES;
  for (const item of raw.slice(0, MAX_RULES)) {
    if (!isRecord(item)) continue;
    const family = cleanText(item.family, 200);
    if (!family) continue;
    const range = typeof item.unicodeRange === 'string' ? item.unicodeRange.trim() : '';
    if (range.length > MAX_RANGE) cut = true;
    if (range.length > MAX_RANGE || (range.length > 0 && !RANGE.test(range))) continue;
    const weight = typeof item.weight === 'string' ? item.weight.trim().toLowerCase() : '';
    result.push({
      family,
      weight: WEIGHT.test(weight) ? weight : '400',
      style: item.style === 'italic' ? 'italic' : 'normal',
      ...(range.length > 0 ? { unicodeRange: range } : {}),
    });
  }
  return { list: result, cut };
}

function used(raw: unknown): ImportedUse[] {
  if (!Array.isArray(raw)) return [];
  const result: ImportedUse[] = [];
  for (const item of raw.slice(0, MAX_USED)) {
    if (!isRecord(item) || !ROLES.includes(item.role as Role)) continue;
    const family = cleanText(item.family, 500);
    const size = number(item.size, 1, 400);
    if (!family || size === undefined) continue;
    const lineHeight = number(item.lineHeight, 0.5, 10);
    result.push({
      role: item.role as Role,
      family,
      size,
      weight: number(item.weight, 1, 1000) ?? 400,
      ...(lineHeight === undefined ? {} : { lineHeight }),
    });
  }
  return result;
}

function blocks(raw: unknown): ImportedBlock[] {
  if (!Array.isArray(raw)) return [];
  const result: ImportedBlock[] = [];
  for (const item of raw.slice(0, MAX_BLOCKS)) {
    if (!isRecord(item) || !BLOCK_TAGS.includes(item.tag as BlockTag)) continue;
    const text = cleanText(item.text, MAX_BLOCK_TEXT);
    const fontPx = number(item.fontPx, 1, 400);
    const width = number(item.width, 1, 10_000);
    if (!text || fontPx === undefined || width === undefined) continue;
    const lineHeight = number(item.lineHeight, 0.5, 10);
    result.push({
      tag: item.tag as BlockTag,
      text,
      fontPx,
      width,
      indent: clamped(item.indent, 0, 5000),
      marginTop: clamped(item.marginTop, 0, 1000),
      marginBottom: clamped(item.marginBottom, 0, 1000),
      padX: clamped(item.padX, 0, 500),
      padY: clamped(item.padY, 0, 500),
      ...(lineHeight === undefined ? {} : { lineHeight }),
    });
  }
  return result;
}

function files(raw: unknown): ImportedFile[] {
  if (!Array.isArray(raw)) return [];
  const result: ImportedFile[] = [];
  let total = 0;
  for (const item of raw.slice(0, MAX_FILES)) {
    if (!isRecord(item) || !(item.bytes instanceof ArrayBuffer)) continue;
    const size = item.bytes.byteLength;
    if (size === 0 || size > MAX_FILE_BYTES || total + size > MAX_TOTAL_BYTES) continue;
    total += size;
    result.push({ name: cleanName(item.name), bytes: item.bytes });
  }
  return result;
}

export function sanitizeImport(raw: unknown, origin: string, verified: boolean): SiteImport | null {
  if (!isRecord(raw) || raw.v !== PAYLOAD_VERSION) return null;
  const trusted = cleanOrigin(origin);
  if (!trusted) return null;
  const ruleList = rules(raw.rules);
  const dropped: LimitCode[] = [];
  if (Array.isArray(raw.faces) && raw.faces.length > MAX_FACES) dropped.push('faces');
  if (ruleList.cut) dropped.push('rules');
  const limits = limitCodes(raw.limits, dropped);
  const result: SiteImport = {
    v: PAYLOAD_VERSION,
    origin: trusted,
    verified,
    title: cleanText(raw.title, 200),
    faces: faces(raw.faces),
    rules: ruleList.list,
    used: used(raw.used),
    blocks: blocks(raw.blocks),
    viewport: number(raw.viewport, 200, 10_000) ?? 0,
    files: files(raw.files),
    ...(raw.truncated === true ? { truncated: true } : {}),
    ...(limits.length > 0 ? { limits } : {}),
  };
  const empty = result.faces.length + result.used.length + result.files.length === 0;
  return empty ? null : result;
}

export function parseClipboardImport(text: string): SiteImport | null {
  if (text.length > MAX_METADATA_BYTES) return null;
  try {
    const raw: unknown = JSON.parse(text);
    if (!isRecord(raw)) return null;
    return sanitizeImport({ ...raw, files: [] }, String(raw.origin ?? ''), false);
  } catch {
    return null;
  }
}
