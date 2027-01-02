import { readSfnt, writeSfnt } from '../../src/modules/font-kit/lib/sfnt';

interface StaticFamily {
  family: string;
  style: string;
  legacyFamily?: string;
  legacyOnly?: boolean;
  postscript?: string;
  localized?: { family: string; language: number } | undefined;
}

const PROTECTED_IDS = new Set([0, 7, 8, 9, 10, 11, 12, 13, 14, 15, 19]);

interface Entry {
  platform: number;
  encoding: number;
  language: number;
  nameId: number;
  bytes: Uint8Array;
}

const utf16 = (text: string) => {
  const out = new Uint8Array(text.length * 2);
  const view = new DataView(out.buffer);
  for (let i = 0; i < text.length; i++) view.setUint16(i * 2, text.charCodeAt(i));
  return out;
};

export function withStaticFamily(bytes: Uint8Array, names: StaticFamily): Uint8Array {
  const { family, style, legacyFamily, legacyOnly, postscript, localized } = names;
  const sfnt = readSfnt(bytes);
  const table = sfnt.tables.find((entry) => entry.tag === 'name');
  if (!table) throw new Error('fixture has no name table');
  const view = new DataView(table.data.buffer, table.data.byteOffset, table.data.byteLength);
  const entries: Entry[] = [];
  for (let index = 0; index < view.getUint16(2); index++) {
    const at = 6 + index * 12;
    const nameId = view.getUint16(at + 6);
    if (!PROTECTED_IDS.has(nameId)) continue;
    const start = view.getUint16(4) + view.getUint16(at + 10);
    const platform = view.getUint16(at);
    const copy = table.data.slice(start, start + view.getUint16(at + 8));
    const step = platform === 1 ? 1 : 2;
    for (let i = 0; i + step <= copy.length; i += step) {
      if (step === 1 && copy[i] === 0x27) copy[i] = 0x20;
      if (step === 2 && copy[i] === 0 && copy[i + 1] === 0x27) copy[i + 1] = 0x20;
    }
    entries.push({
      platform,
      encoding: view.getUint16(at + 2),
      language: view.getUint16(at + 4),
      nameId,
      bytes: copy,
    });
  }
  const add = (language: number, family: string, postscript: string) => {
    const texts: [number, string][] = [
      [1, `${legacyFamily ?? family} ${style}`],
      [2, 'Regular'],
      [3, `1.0;${postscript}`],
      [4, `${family} ${style}`],
      [6, postscript],
      [16, family],
      [17, style],
    ];
    for (const [nameId, text] of texts)
      if (!legacyOnly || (nameId !== 16 && nameId !== 17))
        entries.push({ platform: 3, encoding: 1, language, nameId, bytes: utf16(text) });
  };
  add(0x409, family, postscript ?? `${family.replace(/\W/g, '')}-${style}`);
  if (localized) add(localized.language, localized.family, `${family.replace(/\W/g, '')}-${style}`);
  entries.sort(
    (a, b) =>
      a.platform - b.platform ||
      a.encoding - b.encoding ||
      a.language - b.language ||
      a.nameId - b.nameId,
  );
  const header = 6 + entries.length * 12;
  const size = entries.reduce((sum, entry) => sum + entry.bytes.length, 0);
  const out = new Uint8Array(header + size);
  const data = new DataView(out.buffer);
  data.setUint16(2, entries.length);
  data.setUint16(4, header);
  let offset = 0;
  for (const [index, entry] of entries.entries()) {
    const at = 6 + index * 12;
    data.setUint16(at, entry.platform);
    data.setUint16(at + 2, entry.encoding);
    data.setUint16(at + 4, entry.language);
    data.setUint16(at + 6, entry.nameId);
    data.setUint16(at + 8, entry.bytes.length);
    data.setUint16(at + 10, offset);
    out.set(entry.bytes, header + offset);
    offset += entry.bytes.length;
  }
  table.data = out;
  return writeSfnt(sfnt);
}
