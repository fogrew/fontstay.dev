import { type FontMetrics, loadFontParse } from '@/modules/font-metrics';
import type { KitFaceMeta } from './manifest';
import {
  KitError,
  type KitOperation,
  MAX_KIT_DECODED_BYTES,
  MAX_KIT_FACE_BYTES,
  MAX_KIT_RANGES,
} from './model';
import { processFace } from './process';
import { readSfnt } from './sfnt';
import { instantiateSubset, type SubsetWasm, subsetSfnt } from './subset';
import { decodeWoff, encodeWoff, isWoff } from './woff';
import { decodeWoff2, encodeWoff2, isWoff2 } from './woff2';

export type KitFormat = 'woff' | 'woff2';
export type CodePointRange = readonly [start: number, end: number];

export interface KitFaceRequest {
  fileName: string;
  bytes: Uint8Array;
  operation: KitOperation;
  format: KitFormat;
  ranges?: readonly CodePointRange[];
  newFamily?: string;
}

export interface KitFaceResult {
  bytes: Uint8Array;
  format: KitFormat;
  meta: KitFaceMeta;
  sourceBytes: number;
  codePoints: number;
  cssWeight: string;
  italic: boolean;
  unicodeRange: string | null;
}

export interface KitEngine {
  loadSubsetWasm: () => Promise<BufferSource>;
}

const MAX_CODE_POINT = 0x10ffff;
const MAX_RANGE_RULES = 2000;

function cssRanges(points: readonly number[]): string {
  const runs: string[] = [];
  for (let i = 0; i < points.length; ) {
    let end = i;
    while (points[end + 1] === (points[end] ?? 0) + 1) end++;
    const first = (points[i] ?? 0).toString(16).toUpperCase();
    const last = (points[end] ?? 0).toString(16).toUpperCase();
    runs.push(end === i ? `U+${first}` : `U+${first}-${last}`);
    i = end + 1;
  }
  return runs.length > MAX_RANGE_RULES ? '' : runs.join(', ');
}

function cssWeightOf(font: FontMetrics): string {
  const axis = font.details.axes.find((item) => item.tag === 'wght');
  if (axis && axis.min < axis.max)
    return `${Math.round(Math.max(1, axis.min))} ${Math.round(Math.min(1000, axis.max))}`;
  return String(Math.min(1000, Math.max(1, Math.round(font.style.weight))));
}

async function toSfnt(bytes: Uint8Array): Promise<Uint8Array> {
  if (isWoff2(bytes)) return decodeWoff2(bytes);
  if (isWoff(bytes)) return decodeWoff(bytes);
  if (bytes.length > MAX_KIT_DECODED_BYTES) throw new KitError('too-large');
  return bytes;
}

function validRanges(ranges: readonly CodePointRange[] | undefined): readonly CodePointRange[] {
  if (!ranges || ranges.length === 0 || ranges.length > MAX_KIT_RANGES)
    throw new KitError('invalid-ranges');
  for (const range of ranges) {
    const [start, end] = range;
    if (
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < 0 ||
      end > MAX_CODE_POINT ||
      start > end
    )
      throw new KitError('invalid-ranges');
  }
  return ranges;
}

const sameSet = (a: ArrayLike<number>, b: readonly number[]) =>
  a.length === b.length && b.every((point, index) => point === a[index]);

export function createKitEngine(engine: KitEngine) {
  let subsetModule: Promise<SubsetWasm> | undefined;
  const subsetter = () => {
    subsetModule ??= engine
      .loadSubsetWasm()
      .catch(() => {
        throw new KitError('unsupported-runtime');
      })
      .then(instantiateSubset)
      .catch((error) => {
        subsetModule = undefined;
        throw error;
      });
    return subsetModule;
  };
  const subset = async (sfnt: Uint8Array, points: readonly number[]) => {
    const hb = await subsetter();
    try {
      return subsetSfnt(hb, sfnt, points);
    } catch (error) {
      if (error instanceof KitError) throw error;
      subsetModule = undefined;
      throw new KitError(error instanceof RangeError ? 'too-large' : 'invalid-font');
    }
  };

  return async function runKitFace(request: KitFaceRequest): Promise<KitFaceResult> {
    if (request.bytes.length > MAX_KIT_FACE_BYTES) throw new KitError('too-large');
    const ranges = request.operation === 'subset' ? validRanges(request.ranges) : [];
    let kept: number[] = [];
    let sourceFont: FontMetrics | undefined;
    const processed = await processFace(request.operation, request.bytes, {
      fileName: request.fileName,
      ...(request.newFamily ? { newFamily: request.newFamily } : {}),
      transform: async ({ source, font }) => {
        sourceFont = font;
        const sfnt = await toSfnt(source);
        if (request.operation === 'convert') return sfnt;
        kept = Array.from(font.codePoints).filter((point) =>
          ranges.some(([start, end]) => point >= start && point <= end),
        );
        if (kept.length === 0) throw new KitError('empty-subset');
        const output = await subset(sfnt, kept);
        const parsed = (await loadFontParse()).parseFontBuffer(output.slice().buffer);
        if (!sameSet(parsed.codePoints, kept)) throw new KitError('invalid-font');
        return output;
      },
    });
    const bytes =
      request.format === 'woff2'
        ? await encodeWoff2(processed.bytes)
        : await encodeWoff(readSfnt(processed.bytes));
    return {
      bytes,
      format: request.format,
      meta: processed.meta,
      sourceBytes: request.bytes.length,
      codePoints: request.operation === 'subset' ? kept.length : 0,
      cssWeight: sourceFont ? cssWeightOf(sourceFont) : '400',
      italic: sourceFont?.style.italic ?? false,
      unicodeRange: request.operation === 'subset' ? cssRanges(kept) || null : null,
    };
  };
}
