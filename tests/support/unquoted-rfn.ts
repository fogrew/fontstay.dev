import { readSfnt, writeSfnt } from '../../src/modules/font-kit/lib/sfnt';

export function withUnquotedReservedName(bytes: Uint8Array): Uint8Array {
  const sfnt = readSfnt(bytes);
  for (const table of sfnt.tables) {
    if (table.tag !== 'name') continue;
    for (let i = 0; i < table.data.length; i++) if (table.data[i] === 0x22) table.data[i] = 0x20;
  }
  return writeSfnt(sfnt);
}
