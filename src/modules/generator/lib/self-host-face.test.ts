import { describe, expect, it } from 'vitest';
import { selfHostFace } from './self-host-face';

const base = {
  family: 'Open Sans',
  fileName: 'fontsource-1-Open-Sans-400-latin.woff2',
  origin: { family: 'open-sans', style: '400' },
  bold: false,
  italic: false,
};

describe('selfHostFace', () => {
  it('uses the family name of the font, not the catalog id of its origin', () => {
    expect(selfHostFace(base).family).toBe('Open Sans');
  });

  it('takes weight and style from the origin when there is one', () => {
    expect(selfHostFace({ ...base, origin: { family: 'open-sans', style: '600i' } })).toMatchObject(
      {
        weight: 600,
        style: 'italic',
      },
    );
  });

  it('uses the given weight without an origin', () => {
    expect(selfHostFace({ ...base, origin: undefined, bold: true, weight: 600 }).weight).toBe(600);
  });

  it('falls back to the font file style without an origin', () => {
    expect(selfHostFace({ ...base, origin: undefined, bold: true, italic: true })).toMatchObject({
      weight: 700,
      style: 'italic',
    });
  });
});

describe('selfHostFace weight range', () => {
  it('uses the wght axis range of a variable font instead of the origin weight', () => {
    expect(selfHostFace({ ...base, weightRange: { min: 100, max: 900 } })).toMatchObject({
      weight: 100,
      weightMax: 900,
    });
  });
});
