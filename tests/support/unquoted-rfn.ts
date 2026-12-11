import { readSfnt, writeSfnt } from '../../src/modules/font-kit/lib/sfnt';

export function withUnquotedReservedName(bytes: Uint8Array): Uint8Array {
  const sfnt = readSfnt(bytes);
  for (const table of sfnt.tables) {
    if (table.tag !== 'name') continue;
    const view = new DataView(table.data.buffer, table.data.byteOffset, table.data.byteLength);
    const storage = view.getUint16(4);
    for (let index = 0; index < view.getUint16(2); index++) {
      const record = 6 + index * 12;
      const start = storage + view.getUint16(record + 10);
      const end = start + view.getUint16(record + 8);
      if (view.getUint16(record) === 1) {
        for (let at = start; at < end; at++) if (table.data[at] === 0x22) table.data[at] = 0x20;
      } else {
        for (let at = start; at + 1 < end; at += 2)
          if (view.getUint16(at) === 0x22) view.setUint16(at, 0x20);
      }
    }
  }
  return writeSfnt(sfnt);
}
