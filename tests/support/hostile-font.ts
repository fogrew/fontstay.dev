import { readSfnt, writeSfnt } from '../../src/modules/font-kit/lib/sfnt';

const u16 = (value: number) => [(value >> 8) & 255, value & 255];
const u32 = (value: number) => [...u16(value >>> 16), ...u16(value & 0xffff)];
const tag = (value: string) => [...value].map((char) => char.charCodeAt(0));

function chainedSubstitutions(lookups: number, glyphs: number): Uint8Array {
  const langSys = [...u16(0), ...u16(0xffff), ...u16(1), ...u16(0)];
  const scriptList = [...u16(1), ...tag('DFLT'), ...u16(8), ...u16(4), ...u16(0), ...langSys];
  const indices = Array.from({ length: lookups }, (_, index) => u16(index)).flat();
  const featureList = [
    ...u16(1),
    ...tag('liga'),
    ...u16(8),
    ...u16(0),
    ...u16(lookups),
    ...indices,
  ];
  const lookupSize = 16;
  const head = 2 + 2 * lookups;
  const tail = head + lookups * lookupSize;
  const list = [...u16(lookups)];
  for (let i = 0; i < lookups; i++) list.push(...u16(head + i * lookupSize));
  for (let i = 0; i < lookups; i++) {
    const at = head + i * lookupSize;
    const subtable = tail + i * 16;
    list.push(...u16(7), ...u16(0), ...u16(1), ...u16(8));
    list.push(...u16(1), ...u16(1), ...u32(subtable - (at + 8)));
  }
  for (let i = 0; i < lookups; i++) {
    list.push(...u16(1), ...u16(6), ...u16(1));
    list.push(...u16(2), ...u16(1), ...u16(0), ...u16(glyphs - 1), ...u16(0));
  }
  const scripts = 10;
  const features = scripts + scriptList.length;
  const lookupsAt = features + featureList.length;
  return new Uint8Array([
    ...u16(1),
    ...u16(0),
    ...u16(scripts),
    ...u16(features),
    ...u16(lookupsAt),
    ...scriptList,
    ...featureList,
    ...list,
  ]);
}

export function hostileLookupFont(source: Uint8Array, lookups: number, glyphs: number): Uint8Array {
  const sfnt = readSfnt(source);
  const table = (name: string) => sfnt.tables.find((item) => item.tag === name);
  const maxp = table('maxp');
  const loca = table('loca');
  const hmtx = table('hmtx');
  if (!maxp || !loca || !hmtx) throw new Error('fixture lacks maxp, loca or hmtx');
  const real = new DataView(maxp.data.buffer, maxp.data.byteOffset, maxp.data.byteLength).getUint16(
    4,
  );
  if (glyphs < real) throw new Error('fewer glyphs than the source font');
  new DataView(maxp.data.buffer, maxp.data.byteOffset, maxp.data.byteLength).setUint16(4, glyphs);
  const lastLoca = loca.data.slice(loca.data.length - 4);
  const padded = new Uint8Array(loca.data.length + (glyphs - real) * 4);
  padded.set(loca.data);
  for (let at = loca.data.length; at < padded.length; at += 4) padded.set(lastLoca, at);
  loca.data = padded;
  const metrics = new Uint8Array(hmtx.data.length + (glyphs - real) * 2);
  metrics.set(hmtx.data);
  hmtx.data = metrics;
  const gsub = chainedSubstitutions(lookups, glyphs);
  const tables = sfnt.tables.filter((item) => item.tag !== 'GSUB');
  tables.push({ tag: 'GSUB', data: gsub });
  return writeSfnt({ ...sfnt, tables });
}
