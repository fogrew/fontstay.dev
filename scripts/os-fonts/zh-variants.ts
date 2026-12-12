const UNIFIED = [0x4e00, 0x9fff] as const;

const GB2312_ROWS: readonly (readonly [number, number])[] = [[0xb0a1, 0xf7fe]];
const BIG5_ROWS: readonly (readonly [number, number])[] = [
  [0xa440, 0xc67e],
  [0xc940, 0xf9d5],
];

function decodeRows(
  label: string,
  rows: readonly (readonly [number, number])[],
  validTrail: (trail: number) => boolean,
): Set<number> {
  const decoder = new TextDecoder(label);
  const result = new Set<number>();
  for (const [from, to] of rows) {
    for (let code = from; code <= to; code++) {
      const lead = code >> 8;
      const trail = code & 0xff;
      if (!validTrail(trail)) continue;
      const text = decoder.decode(new Uint8Array([lead, trail]));
      const codePoint = text.codePointAt(0);
      if (
        codePoint !== undefined &&
        text.length === 1 &&
        codePoint >= UNIFIED[0] &&
        codePoint <= UNIFIED[1]
      ) {
        result.add(codePoint);
      }
    }
  }
  return result;
}

export function zhVariantSets(): { hans: number[]; hant: number[] } {
  const gb = decodeRows('gb2312', GB2312_ROWS, (trail) => trail >= 0xa1 && trail <= 0xfe);
  const big5 = decodeRows(
    'big5',
    BIG5_ROWS,
    (trail) => trail >= 0x40 && trail !== 0x7f && (trail <= 0x7e || trail >= 0xa1),
  );
  const only = (a: Set<number>, b: Set<number>) =>
    [...a].filter((cp) => !b.has(cp)).sort((x, y) => x - y);
  return { hans: only(gb, big5), hant: only(big5, gb) };
}

export function encodeRanges(codePoints: readonly number[]): number[] {
  const out: number[] = [];
  let prevEnd = 0;
  for (let index = 0; index < codePoints.length; ) {
    const start = codePoints[index] as number;
    let end = start;
    index++;
    while (codePoints[index] === end + 1) {
      end++;
      index++;
    }
    out.push(start - prevEnd, end - start);
    prevEnd = end;
  }
  return out;
}
