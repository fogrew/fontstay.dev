import { describe, expect, it } from 'vitest';
import { previewWeightOf } from './preview-item';

describe('previewWeightOf', () => {
  it('uses the axis range of a variable font', () => {
    expect(previewWeightOf({ fontWeight: 100, fontWeightMax: 900 })).toBe('100 900');
  });

  it('keeps a single weight for static fonts', () => {
    expect(previewWeightOf({ fontWeight: 700 })).toBe('700');
    expect(previewWeightOf({})).toBe('400');
  });
});
