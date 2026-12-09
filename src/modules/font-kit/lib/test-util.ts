import { readFileSync } from 'node:fs';
import { readSfnt, writeSfnt } from './sfnt';

export function fixture(name: string): Uint8Array {
  const bytes = readFileSync(new URL(`../../../../tests/fixtures/fonts/${name}`, import.meta.url));
  return new Uint8Array(bytes);
}

export function withFsType(bytes: Uint8Array, fsType: number): Uint8Array {
  const sfnt = readSfnt(bytes);
  for (const table of sfnt.tables) {
    if (table.tag === 'OS/2') new DataView(table.data.buffer).setUint16(8, fsType);
  }
  return writeSfnt(sfnt);
}

export const loadSubsetWasm = async (): Promise<BufferSource> =>
  new Uint8Array(
    readFileSync(
      new URL('../../../../node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm', import.meta.url),
    ),
  );
