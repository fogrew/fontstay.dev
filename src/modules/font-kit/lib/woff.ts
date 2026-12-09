import { KitError, MAX_KIT_DECODED_BYTES } from './model';
import { checksum, type Sfnt, writeSfnt } from './sfnt';

const WOFF_SIGNATURE = 0x774f4646;
const WOFF_HEADER_BYTES = 44;
const WOFF_DIRECTORY_BYTES = 20;
const MAX_WOFF_TABLES = 128;

async function collect(stream: ReadableStream<Uint8Array>, limit: number): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel();
      throw new KitError('too-large');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

function pipe(
  data: Uint8Array,
  transform: CompressionStream | DecompressionStream,
  limit: number,
): Promise<Uint8Array> {
  const source = new Blob([data as BlobPart]).stream() as ReadableStream<Uint8Array>;
  return collect(
    source.pipeThrough(transform as ReadableWritablePair<Uint8Array, Uint8Array>),
    limit,
  );
}

function assertStreams(): void {
  if (typeof CompressionStream === 'undefined' || typeof DecompressionStream === 'undefined')
    throw new KitError('unsupported-runtime');
}

export function isWoff(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    new DataView(bytes.buffer, bytes.byteOffset).getUint32(0) === WOFF_SIGNATURE
  );
}

const padded = (length: number) => (length + 3) & ~3;

function directoryChecksum(tag: string, data: Uint8Array): number {
  if (tag !== 'head' || data.length < 12) return checksum(data);
  const copy = new Uint8Array(data);
  new DataView(copy.buffer).setUint32(8, 0);
  return checksum(copy);
}

export async function encodeWoff(sfnt: Sfnt): Promise<Uint8Array> {
  assertStreams();
  const tables = [...sfnt.tables].sort((a, b) => (a.tag < b.tag ? -1 : 1));
  const stored: { raw: Uint8Array; data: Uint8Array }[] = [];
  for (const table of tables) {
    const compressed = await pipe(
      table.data,
      new CompressionStream('deflate'),
      MAX_KIT_DECODED_BYTES,
    );
    stored.push({
      raw: table.data,
      data: compressed.length < table.data.length ? compressed : table.data,
    });
  }
  const headerSize = WOFF_HEADER_BYTES + tables.length * WOFF_DIRECTORY_BYTES;
  const total = stored.reduce((sum, item) => sum + padded(item.data.length), headerSize);
  const sfntSize = stored.reduce(
    (sum, item) => sum + padded(item.raw.length),
    12 + tables.length * 16,
  );
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint32(0, WOFF_SIGNATURE);
  view.setUint32(4, sfnt.version);
  view.setUint32(8, total);
  view.setUint16(12, tables.length);
  view.setUint32(16, sfntSize);
  let offset = headerSize;
  for (const [i, table] of tables.entries()) {
    const item = stored[i];
    if (!item) continue;
    const record = WOFF_HEADER_BYTES + i * WOFF_DIRECTORY_BYTES;
    for (let c = 0; c < 4; c++) out[record + c] = table.tag.charCodeAt(c);
    view.setUint32(record + 4, offset);
    view.setUint32(record + 8, item.data.length);
    view.setUint32(record + 12, item.raw.length);
    view.setUint32(record + 16, directoryChecksum(table.tag, item.raw));
    out.set(item.data, offset);
    offset += padded(item.data.length);
  }
  return out;
}

export async function decodeWoff(bytes: Uint8Array): Promise<Uint8Array> {
  assertStreams();
  if (bytes.length < WOFF_HEADER_BYTES) throw new KitError('invalid-font');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint16(12);
  if (
    view.getUint32(8) !== bytes.length ||
    count === 0 ||
    count > MAX_WOFF_TABLES ||
    WOFF_HEADER_BYTES + count * WOFF_DIRECTORY_BYTES > bytes.length
  )
    throw new KitError('invalid-font');
  const tables: Sfnt['tables'] = [];
  const seen = new Set<string>();
  const spans: [number, number][] = [];
  const dataStart = WOFF_HEADER_BYTES + count * WOFF_DIRECTORY_BYTES;
  let decoded = 0;
  for (let i = 0; i < count; i++) {
    const record = WOFF_HEADER_BYTES + i * WOFF_DIRECTORY_BYTES;
    const tag = String.fromCharCode(...bytes.subarray(record, record + 4));
    const offset = view.getUint32(record + 4);
    const stored = view.getUint32(record + 8);
    const original = view.getUint32(record + 12);
    if (
      seen.has(tag) ||
      stored > original ||
      offset < dataStart ||
      offset % 4 !== 0 ||
      offset > bytes.length ||
      stored > bytes.length - offset
    )
      throw new KitError('invalid-font');
    spans.push([offset, offset + stored]);
    seen.add(tag);
    decoded += original;
    if (decoded > MAX_KIT_DECODED_BYTES) throw new KitError('too-large');
    const slice = bytes.subarray(offset, offset + stored);
    const data =
      stored === original
        ? slice.slice()
        : await pipe(slice, new DecompressionStream('deflate'), original).catch((error) => {
            throw error instanceof KitError ? error : new KitError('invalid-font');
          });
    if (data.length !== original) throw new KitError('invalid-font');
    tables.push({ tag, data });
  }
  spans.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < spans.length; i++) {
    if ((spans[i]?.[0] ?? 0) < (spans[i - 1]?.[1] ?? 0)) throw new KitError('invalid-font');
  }
  if (
    view.getUint32(16) !==
    12 + count * 16 + tables.reduce((sum, t) => sum + padded(t.data.length), 0)
  )
    throw new KitError('invalid-font');
  return writeSfnt({ version: view.getUint32(4), tables });
}
