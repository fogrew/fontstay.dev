import { writeFileSync } from 'node:fs';
import { encodeRanges, zhVariantSets } from './zh-variants.ts';

const { hans, hant } = zhVariantSets();
const output = new URL('../../src/modules/generator/lib/zh-variants.json', import.meta.url);
writeFileSync(
  output,
  `${JSON.stringify({ hans: encodeRanges(hans), hant: encodeRanges(hant) })}\n`,
);
console.log(`hans-only ${hans.length}, hant-only ${hant.length}`);
