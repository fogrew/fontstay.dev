import { describe, expect, it } from 'vitest';
import { localeScript, localeScriptName, localeScriptPoint } from './locale-script';

const added = {
  he: 'hebrew',
  hi: 'devanagari',
  bn: 'bengali',
  ta: 'tamil',
  ko: 'korean',
  'zh-Hant': 'chinese-traditional',
  km: 'khmer',
  te: 'telugu',
  gu: 'gujarati',
  pa: 'gurmukhi',
  kn: 'kannada',
  ml: 'malayalam',
  si: 'sinhala',
  am: 'ethiopic',
  hy: 'armenian',
  lo: 'lao',
};

describe('added locale scripts', () => {
  it('maps each locale to the font catalog subset and a display name', () => {
    for (const [locale, subset] of Object.entries(added)) {
      expect(localeScript(locale)?.subset).toBe(subset);
      expect(localeScriptName(locale)).not.toBe('');
    }
  });

  it('probes sliced Chinese and Japanese fonts with several points, Korean with none', () => {
    for (const locale of ['ja', 'zh', 'zh-Hant']) {
      expect(localeScriptPoint(locale)).toEqual(expect.any(Array));
    }
    expect(localeScriptPoint('ko')).toBeUndefined();
  });
});
