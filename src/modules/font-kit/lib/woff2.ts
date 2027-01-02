import { KitError, MAX_KIT_DECODED_BYTES, MAX_KIT_OUTPUT_BYTES } from './model';

const WOFF2_SIGNATURE = 0x774f4632;

export function isWoff2(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    new DataView(bytes.buffer, bytes.byteOffset).getUint32(0) === WOFF2_SIGNATURE
  );
}

export async function encodeWoff2(sfnt: Uint8Array): Promise<Uint8Array> {
  let out: Uint8Array;
  try {
    out = await (await import('woff2-encoder')).compress(sfnt.slice());
  } catch {
    throw new KitError('invalid-font');
  }
  if (out.length === 0 || out.length > MAX_KIT_OUTPUT_BYTES) throw new KitError('too-large');
  return out;
}

export async function decodeWoff2(bytes: Uint8Array): Promise<Uint8Array> {
  if (bytes.length < 48) throw new KitError('invalid-font');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(8) !== bytes.length) throw new KitError('invalid-font');
  if (view.getUint32(16) > MAX_KIT_DECODED_BYTES) throw new KitError('too-large');
  try {
    const out = await (await import('woff2-encoder/decompress')).default(bytes.slice());
    if (out.length > MAX_KIT_DECODED_BYTES) throw new KitError('too-large');
    return out;
  } catch (error) {
    throw error instanceof KitError ? error : new KitError('invalid-font');
  }
}
