import decompress from 'woff2-encoder/decompress';
import { readSfnt } from '../../src/modules/font-kit/lib/sfnt';

function storedEntries(zip: Uint8Array): { name: string; data: Uint8Array }[] {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const entries: { name: string; data: Uint8Array }[] = [];
  let at = 0;
  while (at + 30 <= zip.length && view.getUint32(at, true) === 0x04034b50) {
    const size = view.getUint32(at + 18, true);
    const nameLength = view.getUint16(at + 26, true);
    const extraLength = view.getUint16(at + 28, true);
    const start = at + 30 + nameLength + extraLength;
    entries.push({
      name: new TextDecoder().decode(zip.subarray(at + 30, at + 30 + nameLength)),
      data: zip.subarray(start, start + size),
    });
    at = start + size;
  }
  return entries;
}

function fullName(sfnt: Uint8Array): string {
  const table = readSfnt(sfnt).tables.find((entry) => entry.tag === 'name');
  if (!table) throw new Error('font has no name table');
  const view = new DataView(table.data.buffer, table.data.byteOffset, table.data.byteLength);
  for (let index = 0; index < view.getUint16(2); index++) {
    const at = 6 + index * 12;
    if (view.getUint16(at) !== 3 || view.getUint16(at + 6) !== 4) continue;
    const start = view.getUint16(4) + view.getUint16(at + 10);
    return new TextDecoder('utf-16be').decode(
      table.data.subarray(start, start + view.getUint16(at + 8)),
    );
  }
  throw new Error('font has no full name');
}

export async function kitFullNames(zip: Uint8Array): Promise<string[]> {
  const names: string[] = [];
  for (const entry of storedEntries(zip)) {
    if (!entry.name.endsWith('.woff2')) continue;
    names.push(fullName(new Uint8Array(await decompress(entry.data.slice()))));
  }
  return names;
}
