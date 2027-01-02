import { type FontMetrics, loadFontParse } from '@/modules/font-metrics';
import { describeCff, renameCff, sameCffBlocks } from './cff';
import { KitError, MAX_FAMILY_NAME_LENGTH } from './model';
import { readSfnt, type SfntTable, writeSfnt } from './sfnt';

interface NameRecord {
  platform: number;
  encoding: number;
  language: number;
  nameId: number;
  bytes: Uint8Array;
}

interface NameTable {
  format: number;
  records: NameRecord[];
  langTags: Uint8Array[];
}

export interface RenameRequest {
  reservedNames: readonly string[];
  newFamily: string;
}

const MAX_NAME_RECORDS = 4096;
const MAX_NAME_TABLE_BYTES = 1024 * 1024;
const MAX_NAME_STORAGE_BYTES = 0xffff;
const MAX_POSTSCRIPT_NAME_LENGTH = 63;
const PROTECTED_IDS = new Set([0, 7, 8, 9, 10, 11, 12, 13, 14, 15, 19]);
const POSTSCRIPT_IDS = new Set([3, 6, 20, 25]);
const decoder = new TextDecoder('utf-16be', { fatal: true });

const normalize = (value: string) =>
  value
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\s\-_.\p{M}\p{Cf}\u115f\u1160\u2800\u3164\uffa0]+/gu, '');
const compact = (value: string) => value.replace(/[^A-Za-z0-9]/g, '');

function readNameTable(data: Uint8Array): NameTable {
  if (data.length < 6 || data.length > MAX_NAME_TABLE_BYTES)
    throw new KitError('rename-unsupported');
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const format = view.getUint16(0);
  const count = view.getUint16(2);
  const storage = view.getUint16(4);
  if (format > 1 || count > MAX_NAME_RECORDS || 6 + count * 12 > data.length)
    throw new KitError('rename-unsupported');
  const slice = (length: number, offset: number) => {
    const start = storage + offset;
    if (start > data.length || length > data.length - start)
      throw new KitError('rename-unsupported');
    return data.slice(start, start + length);
  };
  const records: NameRecord[] = [];
  let stored = 0;
  for (let i = 0; i < count; i++) {
    const at = 6 + i * 12;
    stored += view.getUint16(at + 8);
    if (stored > MAX_NAME_TABLE_BYTES) throw new KitError('rename-unsupported');
    records.push({
      platform: view.getUint16(at),
      encoding: view.getUint16(at + 2),
      language: view.getUint16(at + 4),
      nameId: view.getUint16(at + 6),
      bytes: slice(view.getUint16(at + 8), view.getUint16(at + 10)),
    });
  }
  const langTags: Uint8Array[] = [];
  if (format === 1) {
    const base = 6 + count * 12;
    if (base + 2 > data.length) throw new KitError('rename-unsupported');
    const tags = view.getUint16(base);
    if (tags > MAX_NAME_RECORDS || base + 2 + tags * 4 > data.length)
      throw new KitError('rename-unsupported');
    for (let i = 0; i < tags; i++) {
      const at = base + 2 + i * 4;
      stored += view.getUint16(at);
      if (stored > MAX_NAME_TABLE_BYTES) throw new KitError('rename-unsupported');
      langTags.push(slice(view.getUint16(at), view.getUint16(at + 2)));
    }
  }
  return { format, records, langTags };
}

function writeNameTable(table: NameTable): Uint8Array {
  const strings: Uint8Array[] = [];
  let size = 0;
  const place = (bytes: Uint8Array) => {
    const offset = size;
    strings.push(bytes);
    size += bytes.length;
    if (size > 0xffff) throw new KitError('rename-unverified');
    return offset;
  };
  const records = [...table.records].sort(
    (a, b) =>
      a.platform - b.platform ||
      a.encoding - b.encoding ||
      a.language - b.language ||
      a.nameId - b.nameId,
  );
  const placed = records.map((record) => place(record.bytes));
  const tags = table.langTags.map((tag) => place(tag));
  const header = 6 + records.length * 12 + (table.format === 1 ? 2 + tags.length * 4 : 0);
  if (header > 0xffff) throw new KitError('rename-unverified');
  const out = new Uint8Array(header + size);
  const view = new DataView(out.buffer);
  view.setUint16(0, table.format);
  view.setUint16(2, records.length);
  view.setUint16(4, header);
  for (const [i, record] of records.entries()) {
    const at = 6 + i * 12;
    view.setUint16(at, record.platform);
    view.setUint16(at + 2, record.encoding);
    view.setUint16(at + 4, record.language);
    view.setUint16(at + 6, record.nameId);
    view.setUint16(at + 8, record.bytes.length);
    view.setUint16(at + 10, placed[i] ?? 0);
  }
  if (table.format === 1) {
    const base = 6 + records.length * 12;
    view.setUint16(base, tags.length);
    for (const [i, tag] of table.langTags.entries()) {
      view.setUint16(base + 2 + i * 4, tag.length);
      view.setUint16(base + 4 + i * 4, tags[i] ?? 0);
    }
  }
  let at = header;
  for (const bytes of strings) {
    out.set(bytes, at);
    at += bytes.length;
  }
  return out;
}

function decode(record: NameRecord): string | null {
  const { platform, encoding, bytes } = record;
  if (platform === 0 || (platform === 3 && (encoding === 0 || encoding === 1 || encoding === 10))) {
    if (bytes.length % 2 !== 0) return null;
    try {
      return decoder.decode(bytes);
    } catch {
      return null;
    }
  }
  if (platform === 1 && encoding === 0 && bytes.every((byte) => byte < 0x80))
    return String.fromCharCode(...bytes);
  return null;
}

function encode(record: NameRecord, text: string): Uint8Array | null {
  if (record.platform === 1) {
    return /^[\x20-\x7e]*$/.test(text) ? Uint8Array.from(text, (c) => c.charCodeAt(0)) : null;
  }
  const out = new Uint8Array(text.length * 2);
  const view = new DataView(out.buffer);
  for (let i = 0; i < text.length; i++) view.setUint16(i * 2, text.charCodeAt(i));
  return out;
}

const MAX_STYLE_WORDS = 6;
const MAX_STYLE_LENGTH = 128;

function primaryText(records: readonly NameRecord[], id: number): string | null {
  const pool = records.filter((record) => record.nameId === id);
  const preferred =
    pool.find((record) => record.platform === 3 && record.language === 0x409) ?? pool[0];
  return preferred ? decode(preferred) : null;
}

function styleSuffix(records: readonly NameRecord[]): string {
  const text = primaryText(records, 6);
  const dash = text ? text.lastIndexOf('-') : -1;
  return text && dash >= 0 ? normalize(text.slice(dash + 1)) : '';
}

function stripStyle(family: string, suffix: string): string {
  if (!suffix) return family;
  const words = [...family.matchAll(/[^\s\-_]+/g)];
  for (let count = Math.min(MAX_STYLE_WORDS, words.length - 1); count >= 1; count--) {
    const start = words[words.length - count]?.index ?? 0;
    if (family.length - start > MAX_STYLE_LENGTH) continue;
    const key = normalize(family.slice(start));
    if (key.length < 2 || !suffix.startsWith(key)) continue;
    let end = start;
    while (end > 0 && /[\s\-_]/.test(family.charAt(end - 1))) end--;
    return family.slice(0, end);
  }
  return family;
}

function styleHead(records: readonly NameRecord[]): string {
  const text = primaryText(records, 6);
  const dash = text ? text.lastIndexOf('-') : -1;
  return text && dash > 0 ? normalize(text.slice(0, dash)) : '';
}

const REGULAR_SUFFIXES = new Set(['regular', 'book', 'roman', 'normal', 'rg', 'reg']);

function abbreviates(short: string, long: string): boolean {
  let at = 0;
  for (const char of short) {
    at = long.indexOf(char, at) + 1;
    if (at === 0) return false;
  }
  return true;
}

const MIN_ABBREVIATION_LENGTH = 2;

const abbreviatedBy = (short: string, long: string) =>
  short.length >= MIN_ABBREVIATION_LENGTH && abbreviates(short, long);

function stripStyleByHead(family: string, head: string, suffix: string): string {
  if (!head || !suffix) return family;
  const words = [...family.matchAll(/[^\s\-_]+/g)];
  let key = '';
  for (let count = 1; count < words.length; count++) {
    const word = words[count - 1];
    const part = normalize(word?.[0] ?? '');
    if (!part) continue;
    key += part;
    if (key.length > head.length) break;
    if (key !== head) continue;
    const next = words[count]?.index ?? family.length;
    if (words.length - count > MAX_STYLE_WORDS || family.length - next > MAX_STYLE_LENGTH) break;
    const rest = normalize(family.slice(next));
    if (rest[0] !== suffix[0] || !(abbreviates(suffix, rest) || abbreviatedBy(rest, suffix))) break;
    return family.slice(0, (word?.index ?? 0) + (word?.[0].length ?? 0));
  }
  return family;
}

interface LegacyStem {
  stem: string;
  unresolved: boolean;
}

interface StyleContext {
  suffix: string;
  head: string;
  consistent: boolean;
}

function styleContext(records: readonly NameRecord[]): StyleContext {
  const suffix = styleSuffix(records);
  const subfamily = normalize(primaryText(records, 2) ?? '');
  return {
    suffix,
    head: styleHead(records),
    consistent:
      suffix === '' ||
      suffix.startsWith(subfamily) ||
      REGULAR_SUFFIXES.has(suffix) ||
      abbreviates(suffix, subfamily),
  };
}

function legacyStem(context: StyleContext, family: string): LegacyStem {
  const { suffix, head, consistent } = context;
  const bySuffix = stripStyle(family, suffix);
  if (bySuffix !== family) return { stem: bySuffix, unresolved: false };
  const byHead = stripStyleByHead(family, head, suffix);
  if (byHead !== family) return { stem: byHead, unresolved: false };
  const key = normalize(family);
  const unresolved = !consistent && !head.startsWith(key) && /[\s\-_]/.test(family.trim());
  return { stem: family, unresolved };
}

function sourceFamily(records: readonly NameRecord[]): string | null {
  const preferred = primaryText(records, 16);
  if (preferred) return preferred;
  const legacy = primaryText(records, 1)?.trim();
  if (!legacy) return null;
  const { stem, unresolved } = legacyStem(styleContext(records), legacy);
  if (unresolved) throw new KitError('rename-unsupported');
  return stem || legacy;
}

export const normalizeFamily = (value: string) => value.normalize('NFC').trim();

const FAMILY_IDS = new Set([1, 16]);
const MIN_BRAND_LENGTH = 3;
const MAX_FALLBACK_FAMILIES = 16;

interface ReservedPlan {
  reserved: string[];
  replaced: string[];
  avoided: string[];
  fallback: boolean;
}

const isPrimaryLanguage = ({ platform, language }: NameRecord) =>
  platform === 0 || (platform === 1 && language === 0) || (platform === 3 && language === 0x409);

const brandOf = (name: string) => name.split(/[\s\-_]+/)[0] ?? '';
const isBrand = (word: string) => normalize(word).length >= MIN_BRAND_LENGTH;

const holdsReserved = (text: string, keys: readonly string[]) => {
  const key = normalize(text);
  return keys.some((name) => key.includes(name));
};

function reservedPlan(
  request: RenameRequest,
  records: readonly NameRecord[],
  oldFamily: string,
): ReservedPlan {
  const oldKey = normalize(oldFamily);
  if (request.reservedNames.length > 0) {
    const legacy = new Set<string>();
    const seen = new Set<string>();
    const context = styleContext(records);
    for (const record of records) {
      const text = record.nameId === 1 ? decode(record)?.trim() : null;
      if (!text || seen.has(text)) continue;
      seen.add(text);
      if (normalize(text).includes(oldKey)) continue;
      const { stem } = legacyStem(context, text);
      const brand = stem === text ? brandOf(text) : stem;
      if (brand !== oldFamily && isBrand(brand)) legacy.add(brand);
      if (legacy.size >= MAX_FALLBACK_FAMILIES) break;
    }
    return {
      reserved: [...request.reservedNames],
      replaced: [oldFamily, ...[...legacy].sort((a, b) => b.length - a.length)],
      avoided: [...legacy],
      fallback: false,
    };
  }
  const families = new Set<string>([oldFamily]);
  const stems = new Set<string>();
  const context = styleContext(records);
  for (const record of records) {
    const text = FAMILY_IDS.has(record.nameId) ? decode(record)?.trim() : null;
    if (!text || !normalize(text)) continue;
    families.add(text);
    if (families.size > MAX_FALLBACK_FAMILIES) throw new KitError('rename-unsupported');
    if (record.nameId === 16) stems.add(text);
    else {
      const { stem } = legacyStem(context, text);
      if (!normalize(text).includes(oldKey)) stems.add(stem === text ? brandOf(text) : stem);
    }
  }
  const brands = [...families].map(brandOf).filter(isBrand);
  const oldBrand = brandOf(oldFamily);
  const legacy = [...stems].filter((stem) => stem !== oldFamily && isBrand(stem));
  const replaced = [
    ...new Set([
      ...[oldFamily, ...legacy].sort((a, b) => b.length - a.length),
      ...(isBrand(oldBrand) && compact(oldBrand).length >= MIN_BRAND_LENGTH ? [oldBrand] : []),
    ]),
  ];
  return {
    reserved: [...new Set([...families, ...brands, ...legacy])],
    replaced,
    avoided: [],
    fallback: true,
  };
}

function validatedFamily(
  request: RenameRequest,
  oldFamily: string,
  avoided: readonly string[],
): string {
  const family = normalizeFamily(request.newFamily);
  if (
    family.length === 0 ||
    family.length > MAX_FAMILY_NAME_LENGTH ||
    /[\p{C}\p{Zl}\p{Zp}]/u.test(family) ||
    compact(family).length === 0
  )
    throw new KitError('rename-invalid');
  const key = normalize(family);
  if (
    key === normalize(oldFamily) ||
    [...request.reservedNames, ...avoided].some(
      (name) => normalize(name) && key.includes(normalize(name)),
    )
  )
    throw new KitError('rename-invalid');
  return family;
}

function replaceAll(text: string, from: string, to: string): string {
  return from ? text.split(from).join(to) : text;
}

function rewrite(text: string, id: number, olds: readonly string[], next: string): string {
  const postscript = POSTSCRIPT_IDS.has(id) || (id >= 256 && !/\s/.test(text));
  return olds.reduce(
    (out, old) =>
      postscript ? replaceAll(out, compact(old), compact(next)) : replaceAll(out, old, next),
    text,
  );
}

function scopedTexts(table: NameTable): string[] {
  const tags = table.langTags.map(
    (tag) => decode({ platform: 3, encoding: 1, language: 0, nameId: 0, bytes: tag }) ?? '',
  );
  return [
    ...table.records
      .filter((record) => !PROTECTED_IDS.has(record.nameId))
      .map((record) => decode(record) ?? ''),
    ...tags,
  ].filter(Boolean);
}

function assertClean(texts: readonly string[], reservedNames: readonly string[]): void {
  const reserved = reservedNames.map(normalize).filter(Boolean);
  for (const text of texts) {
    const key = normalize(text);
    if (reserved.some((name) => key.includes(name))) throw new KitError('rename-unverified');
  }
}

export async function renameFont(
  source: Uint8Array,
  declared: RenameRequest,
  before: FontMetrics,
): Promise<Uint8Array> {
  const sfnt = readSfnt(source, 'rename-unsupported');
  if (sfnt.tables.some((table) => table.tag === 'CFF2')) throw new KitError('rename-unsupported');
  const nameTable = sfnt.tables.find((table) => table.tag === 'name');
  if (!nameTable) throw new KitError('rename-unsupported');
  const names = readNameTable(nameTable.data);
  const oldFamily = sourceFamily(names.records);
  if (!oldFamily) throw new KitError('rename-unsupported');
  const plan = reservedPlan(declared, names.records, oldFamily);
  const request = { ...declared, reservedNames: plan.reserved };
  if (!request.reservedNames.some((name) => normalize(name))) throw new KitError('rename-invalid');
  const family = validatedFamily(request, oldFamily, plan.avoided);

  const reservedKeys = plan.reserved.map(normalize).filter(Boolean);
  const records: NameRecord[] = [];
  let written = 0;
  for (const record of names.records) {
    if (PROTECTED_IDS.has(record.nameId)) {
      records.push(record);
      continue;
    }
    const text = decode(record);
    if (text === null) continue;
    const next = rewrite(text, record.nameId, plan.replaced, family);
    if (next.length * 2 > MAX_NAME_STORAGE_BYTES) throw new KitError('rename-unverified');
    if (plan.fallback && !isPrimaryLanguage(record) && holdsReserved(next, reservedKeys)) continue;
    const bytes = encode(record, next);
    if (!bytes) continue;
    written += bytes.length;
    if (written > MAX_NAME_STORAGE_BYTES) throw new KitError('rename-unverified');
    records.push({ ...record, bytes });
  }
  const renamed = { ...names, records };
  for (const record of records) {
    if (record.nameId === 6 && (decode(record)?.length ?? 0) > MAX_POSTSCRIPT_NAME_LENGTH)
      throw new KitError('rename-invalid');
  }
  assertClean(scopedTexts(renamed), request.reservedNames);

  const tables: SfntTable[] = sfnt.tables
    .filter((table) => table.tag !== 'DSIG')
    .map((table) => {
      if (table.tag === 'name') return { tag: 'name', data: writeNameTable(renamed) };
      if (table.tag === 'CFF ')
        return {
          tag: table.tag,
          data: renameCff(table.data, {
            fontName: (old) => rewrite(old, 6, plan.replaced, family),
            display: (old) => rewrite(old, 4, plan.replaced, family),
          }),
        };
      return table;
    });
  const output = writeSfnt({ version: sfnt.version, tables }, 'rename-unsupported');
  await verifyRename(source, output, request, family, before, oldFamily);
  return output;
}

async function verifyRename(
  source: Uint8Array,
  output: Uint8Array,
  request: RenameRequest,
  family: string,
  before: FontMetrics,
  oldFamily: string,
): Promise<void> {
  let after: FontMetrics;
  try {
    after = (await loadFontParse()).parseFontBuffer(output.slice().buffer);
  } catch {
    throw new KitError('rename-unverified');
  }
  const nameTable = readSfnt(output, 'rename-unverified').tables.find(
    (table) => table.tag === 'name',
  );
  if (!nameTable) throw new KitError('rename-unverified');
  assertClean(scopedTexts(readNameTable(nameTable.data)), request.reservedNames);
  const { family: afterFamily, fullName, postscript } = after.names;
  assertClean(
    [afterFamily, fullName, postscript].filter((v): v is string => !!v),
    request.reservedNames,
  );
  verifyCff(source, output, request);
  const key = normalize(family);
  let input: FontMetrics;
  try {
    input = (await loadFontParse()).parseFontBuffer(source.slice().buffer);
  } catch {
    throw new KitError('rename-unverified');
  }
  const sameCoverage =
    after.codePoints.length === input.codePoints.length &&
    after.codePoints.every((point, index) => point === input.codePoints[index]);
  const preserved =
    after.details.names.copyright === before.details.names.copyright &&
    after.details.names.license === before.details.names.license &&
    after.details.names.licenseUrl === before.details.names.licenseUrl &&
    after.details.fsType === before.details.fsType;
  if (
    !afterFamily ||
    !normalize(afterFamily).includes(key) ||
    !fullName ||
    !normalize(fullName).includes(key) ||
    !keepsStyle(input.names.fullName, fullName, oldFamily) ||
    !postscript ||
    !normalize(postscript).includes(normalize(compact(family))) ||
    !sameCoverage ||
    !preserved
  )
    throw new KitError('rename-unverified');
}

function keepsStyle(
  sourceFull: string | null | undefined,
  outputFull: string,
  oldFamily: string,
): boolean {
  const old = normalize(oldFamily);
  const source = sourceFull ? normalize(sourceFull) : '';
  if (!old || !source.includes(old)) return true;
  return normalize(outputFull).includes(source.replace(old, ''));
}

function verifyCff(source: Uint8Array, output: Uint8Array, request: RenameRequest): void {
  const before = readSfnt(source, 'rename-unverified').tables.find((table) => table.tag === 'CFF ');
  const after = readSfnt(output, 'rename-unverified').tables.find((table) => table.tag === 'CFF ');
  if (!before && !after) return;
  if (!before || !after) throw new KitError('rename-unverified');
  try {
    const next = describeCff(after.data);
    if (!sameCffBlocks(describeCff(before.data), next)) throw new KitError('rename-unverified');
    assertClean([next.fontName, ...next.texts], request.reservedNames);
  } catch (error) {
    if (error instanceof KitError && error.code === 'rename-unverified') throw error;
    throw new KitError('rename-unverified');
  }
}
