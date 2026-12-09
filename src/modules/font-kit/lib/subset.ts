import { KitError, MAX_KIT_OUTPUT_BYTES } from './model';

interface SubsetExports {
  memory: WebAssembly.Memory;
  malloc: (size: number) => number;
  free: (ptr: number) => void;
  hb_blob_create: (
    data: number,
    length: number,
    mode: number,
    user: number,
    destroy: number,
  ) => number;
  hb_blob_destroy: (blob: number) => void;
  hb_blob_get_length: (blob: number) => number;
  hb_blob_get_data: (blob: number, length: number) => number;
  hb_face_create: (blob: number, index: number) => number;
  hb_face_destroy: (face: number) => void;
  hb_face_reference_blob: (face: number) => number;
  hb_set_add: (set: number, value: number) => void;
  hb_set_clear: (set: number) => void;
  hb_set_invert: (set: number) => void;
  hb_subset_input_create_or_fail: () => number;
  hb_subset_input_destroy: (input: number) => void;
  hb_subset_input_unicode_set: (input: number) => number;
  hb_subset_input_set: (input: number, kind: number) => number;
  hb_subset_input_set_flags: (input: number, flags: number) => void;
  hb_subset_or_fail: (face: number, input: number) => number;
}

const SETS_NAME_ID = 4;
const SETS_NAME_LANGUAGE = 5;
const MEMORY_MODE_READONLY = 1;
const FLAG_NAME_LEGACY = 0x08;
const FLAG_NOTDEF_OUTLINE = 0x40;
const LAST_STANDARD_NAME_ID = 25;

export type SubsetWasm = SubsetExports;

export async function instantiateSubset(wasm: BufferSource): Promise<SubsetWasm> {
  try {
    const { instance } = await WebAssembly.instantiate(wasm, {});
    return instance.exports as unknown as SubsetExports;
  } catch {
    throw new KitError('unsupported-runtime');
  }
}

export function subsetSfnt(
  hb: SubsetWasm,
  sfnt: Uint8Array,
  codePoints: readonly number[],
): Uint8Array {
  const pointers: { blob?: number; face?: number; input?: number; data?: number; out?: number } =
    {};
  try {
    pointers.data = hb.malloc(sfnt.length);
    if (!pointers.data) throw new KitError('too-large');
    new Uint8Array(hb.memory.buffer, pointers.data, sfnt.length).set(sfnt);
    pointers.blob = hb.hb_blob_create(pointers.data, sfnt.length, MEMORY_MODE_READONLY, 0, 0);
    if (!pointers.blob) throw new KitError('too-large');
    pointers.face = hb.hb_face_create(pointers.blob, 0);
    if (!pointers.face) throw new KitError('too-large');
    pointers.input = hb.hb_subset_input_create_or_fail();
    if (!pointers.input) throw new KitError('too-large');
    const unicodes = hb.hb_subset_input_unicode_set(pointers.input);
    for (const point of codePoints) hb.hb_set_add(unicodes, point);
    const nameIds = hb.hb_subset_input_set(pointers.input, SETS_NAME_ID);
    for (let id = 0; id <= LAST_STANDARD_NAME_ID; id++) hb.hb_set_add(nameIds, id);
    const languages = hb.hb_subset_input_set(pointers.input, SETS_NAME_LANGUAGE);
    hb.hb_set_clear(languages);
    hb.hb_set_invert(languages);
    hb.hb_subset_input_set_flags(pointers.input, FLAG_NAME_LEGACY | FLAG_NOTDEF_OUTLINE);
    const result = hb.hb_subset_or_fail(pointers.face, pointers.input);
    if (!result) throw new KitError('invalid-font');
    try {
      pointers.out = hb.hb_face_reference_blob(result);
      const length = hb.hb_blob_get_length(pointers.out);
      if (length === 0 || length > MAX_KIT_OUTPUT_BYTES) throw new KitError('too-large');
      const at = hb.hb_blob_get_data(pointers.out, 0);
      return new Uint8Array(hb.memory.buffer, at, length).slice();
    } finally {
      if (pointers.out) hb.hb_blob_destroy(pointers.out);
      hb.hb_face_destroy(result);
    }
  } finally {
    if (pointers.input) hb.hb_subset_input_destroy(pointers.input);
    if (pointers.face) hb.hb_face_destroy(pointers.face);
    if (pointers.blob) hb.hb_blob_destroy(pointers.blob);
    if (pointers.data) hb.free(pointers.data);
  }
}
