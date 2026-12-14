import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  OS_IDS,
  osAvailability,
  osFontsDataset,
  scriptCoverageEntries,
  scriptShare,
} from '@/modules/os-fonts';
import {
  emojiFonts,
  fontCoversScript,
  lacksEmoji,
  STACK_SCRIPTS,
  type StackScript,
  scriptStackCandidates,
  scriptStackFonts,
  scriptStackRules,
  uncoveredScripts,
} from './script-stacks';

const sources: Record<string, { sha256: string; runtimes?: string[]; apple?: string | null }> =
  JSON.parse(
    readFileSync(
      new URL('../../os-fonts/data/script-coverage-sources.json', import.meta.url),
      'utf8',
    ),
  );
const repeat = (codePoint: number, count: number) => new Uint32Array(count).fill(codePoint);
const concat = (...parts: Uint32Array[]) => Uint32Array.from(parts.flatMap((part) => [...part]));
const SIMPLIFIED = 0x5b66;
const TRADITIONAL = 0x5b78;
const SHARED = 0x4eba;
const KANA = 0x3042;

const range = (from: number, to: number) =>
  Uint32Array.from({ length: to - from + 1 }, (_, index) => from + index);

describe('uncoveredScripts', () => {
  it('lists every script when the font has only Latin letters', () => {
    expect(uncoveredScripts(range(0x41, 0x7a))).toEqual([...STACK_SCRIPTS]);
  });

  it('drops a script the font covers', () => {
    expect(uncoveredScripts(range(0x620, 0x64a))).not.toContain('arabic');
  });

  it('ignores a few stray letters of a script', () => {
    expect(uncoveredScripts(range(0x620, 0x62a))).toContain('arabic');
  });

  it('needs only the Simplified stack for Simplified-only characters', () => {
    const skipped = uncoveredScripts(repeat(SIMPLIFIED, 30));
    expect(skipped).toContain('chinese_hant');
    expect(skipped).not.toContain('chinese_hans');
  });

  it('needs only the Traditional stack for Traditional-only characters', () => {
    const skipped = uncoveredScripts(repeat(TRADITIONAL, 30));
    expect(skipped).toContain('chinese_hans');
    expect(skipped).not.toContain('chinese_hant');
  });

  it('keeps both Chinese stacks when the ideographs do not tell the variants apart', () => {
    const skipped = uncoveredScripts(repeat(SHARED, 30));
    expect(skipped).not.toContain('chinese_hans');
    expect(skipped).not.toContain('chinese_hant');
  });

  it('skips the Chinese stacks for kana-heavy text', () => {
    const skipped = uncoveredScripts(concat(repeat(KANA, 40), repeat(SHARED, 40)));
    expect(skipped).toContain('chinese_hans');
    expect(skipped).toContain('chinese_hant');
    expect(skipped).not.toContain('japanese');
  });

  it('picks the variant that reaches the threshold when shared characters dominate', () => {
    const skipped = uncoveredScripts(concat(repeat(SHARED, 100), repeat(TRADITIONAL, 25)));
    expect(skipped).toContain('chinese_hans');
    expect(skipped).not.toContain('chinese_hant');
  });

  it('treats text at the kana share boundary as Japanese', () => {
    const japanese = uncoveredScripts(concat(repeat(KANA, 25), repeat(SIMPLIFIED, 100)));
    expect(japanese).toContain('chinese_hans');
    const chinese = uncoveredScripts(concat(repeat(KANA, 24), repeat(SIMPLIFIED, 100)));
    expect(chinese).not.toContain('chinese_hans');
  });

  it('keeps the Chinese stack for Chinese text with a few kana', () => {
    const skipped = uncoveredScripts(concat(repeat(KANA, 20), repeat(SIMPLIFIED, 200)));
    expect(skipped).not.toContain('chinese_hans');
  });
});

describe('scriptStackRules', () => {
  it('puts the system fonts of the chosen systems first and ends with the generic family', () => {
    expect(scriptStackRules(['arabic'], ['windows', 'macos'], 'sans-serif')).toBe(
      ':lang(ar), :lang(fa), :lang(ur), :lang(ps), :lang(ckb), :lang(sd) {\n  font-family: "Segoe UI", "Tahoma", "Geeza Pro", sans-serif;\n}',
    );
  });

  it('lists the Android Naskh font before Noto Sans on Android', () => {
    expect(scriptStackRules(['arabic'], ['android', 'ios'], 'serif')).toContain(
      '"Noto Naskh Arabic", "Noto Sans Arabic", "Geeza Pro", serif',
    );
  });

  it('removes duplicate fonts shared between systems', () => {
    const css = scriptStackRules(['arabic'], ['android', 'linux', 'chromeos'], 'serif');
    expect(css.match(/Noto Sans Arabic/g)).toHaveLength(1);
  });

  it('emits one rule per selected script and nothing for none', () => {
    expect(scriptStackRules([], ['windows'], 'sans-serif')).toBe('');
    const css = scriptStackRules(['thai', 'hebrew'], ['windows'], 'sans-serif');
    expect(css.split('\n\n')).toHaveLength(2);
    expect(css.indexOf(':lang(he)')).toBeLessThan(css.indexOf(':lang(th)'));
  });
});

describe('emoji fonts', () => {
  it('lists the system emoji fonts of the chosen systems without repeats', () => {
    expect(emojiFonts(['windows', 'macos', 'ios'])).toEqual([
      'Segoe UI Emoji',
      'Apple Color Emoji',
    ]);
  });

  it('is empty without systems', () => {
    expect(emojiFonts([])).toEqual([]);
  });

  it('flags a font with no emoji and accepts one that has them', () => {
    expect(lacksEmoji(range(0x41, 0x7a))).toBe(true);
    expect(lacksEmoji(range(0x1f300, 0x1f330))).toBe(false);
  });
});

describe('script coverage dataset', () => {
  it('has an entry for every font the stacks name that ships with a source file', () => {
    for (const entry of scriptCoverageEntries) {
      expect(sources[entry.id]?.sha256).toMatch(/^[0-9a-f]{64}$/);
      for (const script of Object.keys(entry.scripts)) {
        expect(scriptShare(entry, script)).toBeLessThanOrEqual(1);
      }
    }
  });

  it('keeps every verified font of a stack, and no font that fails its script', () => {
    for (const script of STACK_SCRIPTS) {
      for (const font of scriptStackCandidates(script)) {
        const covers = fontCoversScript(font, script);
        const kept = scriptStackFonts(script, [
          'windows',
          'macos',
          'ios',
          'android',
          'linux',
          'chromeos',
        ]);
        expect(kept.includes(font)).toBe(covers !== false);
      }
    }
  });

  it('verifies every curated font against the dataset except the named ones', () => {
    const unverified: string[] = [];
    for (const script of STACK_SCRIPTS) {
      for (const os of OS_IDS) {
        for (const font of scriptStackCandidates(script, os)) {
          if (fontCoversScript(font, script, os) === undefined)
            unverified.push(`${script}/${os}/${font}`);
        }
      }
    }
    expect(unverified.sort()).toEqual([
      'armenian/ios/system-ui',
      'armenian/macos/system-ui',
      'georgian/ios/system-ui',
      'georgian/macos/system-ui',
    ]);
  });

  it('checks every curated font against the availability dataset except the named ones', () => {
    const notEverywhere = new Set<string>();
    for (const script of STACK_SCRIPTS) {
      for (const os of OS_IDS) {
        for (const family of scriptStackCandidates(script, os)) {
          if (family === 'system-ui') continue;
          const font = osFontsDataset.fonts.find((item) => item.family === family);
          expect(font, `${os}/${family} has no availability entry`).toBeDefined();
          if (!font) continue;
          const { level } = osAvailability(font, os, osFontsDataset);
          if (level !== 'preinstalled') notEverywhere.add(`${os}/${family}: ${level}`);
        }
      }
    }
    expect([...notEverywhere].sort()).toEqual([
      'android/Noto Sans Arabic: unknown',
      'android/Noto Sans Myanmar: partial',
      'android/Noto Sans Tibetan: partial',
      'android/Noto Serif Tibetan: partial',
      'ios/Kefa III: unknown',
      'ios/Kefa: partial',
      'ios/PingFang SC: partial',
      'ios/PingFang TC: partial',
      'linux/Noto Sans Arabic: partial',
      'linux/Noto Sans Armenian: partial',
      'linux/Noto Sans Bengali: partial',
      'linux/Noto Sans Devanagari: partial',
      'linux/Noto Sans Ethiopic: partial',
      'linux/Noto Sans Georgian: partial',
      'linux/Noto Sans Gujarati: partial',
      'linux/Noto Sans Gurmukhi: partial',
      'linux/Noto Sans Hebrew: partial',
      'linux/Noto Sans Kannada: partial',
      'linux/Noto Sans Khmer: partial',
      'linux/Noto Sans Lao: partial',
      'linux/Noto Sans Malayalam: partial',
      'linux/Noto Sans Mongolian: partial',
      'linux/Noto Sans Myanmar: partial',
      'linux/Noto Sans Oriya: partial',
      'linux/Noto Sans Sinhala: partial',
      'linux/Noto Sans Syriac: partial',
      'linux/Noto Sans Tamil: partial',
      'linux/Noto Sans Telugu: partial',
      'linux/Noto Sans Thaana: partial',
      'linux/Noto Sans Thai: partial',
      'linux/Noto Serif Tibetan: partial',
      'macos/Hiragino Sans: partial',
      'macos/Kefa III: partial',
      'macos/Kefa: partial',
      'macos/Noto Sans Syriac: partial',
      'macos/PingFang SC: on-demand',
      'macos/PingFang TC: on-demand',
      'windows/Leelawadee UI: partial',
      'windows/Myanmar Text: partial',
      'windows/Nirmala UI: partial',
      'windows/Nyala: on-demand',
      'windows/Segoe UI Historic: partial',
      'windows/Yu Gothic: partial',
    ]);
  });

  it('knows which curated fonts do not draw a script', () => {
    expect(fontCoversScript('Arial', 'thai')).toBe(false);
    expect(fontCoversScript('Tahoma', 'thai')).toBe(true);
    expect(fontCoversScript('Malgun Gothic', 'chinese_hans')).toBe(false);
    expect(fontCoversScript('Noto Sans CJK TC', 'chinese_hans')).toBe(false);
    expect(fontCoversScript('Noto Sans CJK TC', 'chinese_hant')).toBe(true);
    expect(fontCoversScript('Noto Sans CJK SC', 'chinese_hans')).toBe(true);
    expect(fontCoversScript('Nirmala UI', 'bengali')).toBe(true);
    expect(fontCoversScript('Noto Sans CJK JP', 'japanese')).toBe(true);
  });

  it('leaves fonts without a dataset entry in the stack', () => {
    expect(fontCoversScript('Unmeasured Font', 'arabic')).toBeUndefined();
    expect(fontCoversScript('Geeza Pro', 'arabic')).toBe(true);
    expect(fontCoversScript('Thonburi', 'thai')).toBe(true);
    expect(scriptStackFonts('arabic', ['macos'])).toEqual(['Geeza Pro']);
  });

  it('emits a rule for the new scripts', () => {
    expect(scriptStackRules(['korean'], ['windows', 'linux'], 'sans-serif')).toBe(
      ':lang(ko) {\n  font-family: "Malgun Gothic", "Noto Sans CJK KR", sans-serif;\n}',
    );
  });
});

describe('Indic, Southeast Asian, Georgian and Armenian stacks', () => {
  const blocks = {
    gujarati: 0xa95,
    gurmukhi: 0xa15,
    telugu: 0xc15,
    kannada: 0xc95,
    malayalam: 0xd15,
    sinhala: 0xd9a,
    lao: 0xe81,
    khmer: 0x1780,
    myanmar: 0x1000,
    georgian: 0x10d0,
    armenian: 0x531,
  } as const;

  it('detects each script by its letters, including the Armenian block below Hebrew', () => {
    for (const [script, codePoint] of Object.entries(blocks)) {
      const skipped = uncoveredScripts(repeat(codePoint, 30));
      expect(skipped).not.toContain(script);
      expect(skipped).toContain('arabic');
    }
  });

  it.each([0x1c90, 0x2d00])('counts the Georgian letter U+%s', (codePoint) => {
    expect(uncoveredScripts(repeat(codePoint, 30))).not.toContain('georgian');
  });

  it('keeps a Windows and a Noto font for each script and drops fonts that lack it', () => {
    for (const script of Object.keys(blocks) as (keyof typeof blocks)[]) {
      expect(scriptStackFonts(script, ['windows']).length).toBeGreaterThan(0);
      expect(scriptStackFonts(script, ['linux'])).toEqual([
        `Noto Sans ${script[0]?.toUpperCase()}${script.slice(1)}`,
      ]);
    }
    expect(fontCoversScript('Nirmala UI', 'telugu')).toBe(true);
    expect(fontCoversScript('Leelawadee UI', 'khmer')).toBe(true);
    expect(fontCoversScript('Leelawadee UI', 'lao')).toBe(true);
    expect(fontCoversScript('Myanmar Text', 'myanmar')).toBe(true);
    expect(fontCoversScript('Segoe UI', 'georgian')).toBe(true);
    expect(fontCoversScript('Tahoma', 'georgian')).toBe(false);
    expect(fontCoversScript('Arial', 'armenian')).toBe(true);
    expect(fontCoversScript('Mshtakan', 'armenian')).toBe(true);
    expect(fontCoversScript('Arial Unicode MS', 'georgian')).toBe(true);
    expect(fontCoversScript('Helvetica Neue', 'georgian')).toBe(true);
    expect(fontCoversScript('Helvetica Neue', 'georgian', 'ios')).toBe(true);
    expect(fontCoversScript('Nirmala UI', 'khmer')).toBe(false);
  });

  it('emits the :lang() rule with the system fonts', () => {
    expect(scriptStackRules(['khmer'], ['windows', 'macos'], 'sans-serif')).toBe(
      ':lang(km) {\n  font-family: "Leelawadee UI", "Khmer Sangam MN", sans-serif;\n}',
    );
    expect(scriptStackRules(['georgian'], ['windows', 'macos'], 'serif')).toBe(
      ':lang(ka) {\n  font-family: "Segoe UI", "Sylfaen", system-ui, "Helvetica Neue", "Arial Unicode MS", serif;\n}',
    );
    expect(scriptStackRules(['armenian'], ['macos'], 'sans-serif')).toBe(
      ':lang(hy) {\n  font-family: system-ui, "Mshtakan", "Arial Unicode MS", sans-serif;\n}',
    );
    expect(scriptStackFonts('georgian', ['macos'])).not.toContain('Helvetica');
    expect(scriptStackFonts('georgian', ['ios'])).toEqual(['system-ui', 'Helvetica Neue']);
  });

  it('offers the Indic and Burmese fonts that iOS preinstalls, not the macOS-only Sangam MN ones', () => {
    const ios = (script: StackScript) => scriptStackFonts(script, ['ios']);
    expect(ios('bengali')).toEqual(['Kohinoor Bangla']);
    expect(ios('gujarati')).toEqual(['Kohinoor Gujarati']);
    expect(ios('gurmukhi')).toEqual(['Mukta Mahee']);
    expect(ios('telugu')).toEqual(['Kohinoor Telugu']);
    expect(ios('kannada')).toEqual(['Noto Sans Kannada']);
    expect(ios('myanmar')).toEqual(['Noto Sans Myanmar']);
    expect(scriptStackFonts('bengali', ['macos'])).toEqual(['Bangla Sangam MN']);
  });

  it('lists only measured fonts that Apple preinstalls on iOS and that together cover every measured runtime', () => {
    const cjk = new Set(['japanese', 'korean', 'chinese_hans', 'chinese_hant']);
    const renamed = new Set(['Kefa', 'Kefa III']);
    const runtimes: string[] = JSON.parse(
      readFileSync(new URL('../../os-fonts/data/ios-runtime.json', import.meta.url), 'utf8'),
    ).runtimes.map((runtime: { name: string }) => runtime.name);
    for (const script of STACK_SCRIPTS.filter((name) => !cjk.has(name))) {
      const shipped = new Set<string>();
      const fonts = scriptStackCandidates(script, 'ios').filter((name) => name !== 'system-ui');
      for (const font of fonts) {
        const entry = scriptCoverageEntries.find(
          (item) => item.os === 'ios' && [item.family, ...item.aliases].includes(font),
        );
        expect(entry, `${script}: ${font}`).toBeDefined();
        const source = sources[entry?.id ?? ''];
        if (font !== 'Kefa III') expect(source?.apple, `${script}: ${font}`).toBe('preinstalled');
        if (!renamed.has(font)) expect(source?.runtimes, `${script}: ${font}`).toEqual(runtimes);
        for (const runtime of source?.runtimes ?? []) shipped.add(runtime);
      }
      if (fonts.length > 0) expect([...shipped].sort(), script).toEqual([...runtimes].sort());
    }
  });

  it('leads the Apple lists with system-ui, which reaches the hidden SF faces', () => {
    for (const script of ['georgian', 'armenian'] as const) {
      for (const os of ['macos', 'ios'] as const) {
        expect(scriptStackFonts(script, [os])[0], `${script} ${os}`).toBe('system-ui');
      }
    }
    expect(scriptStackFonts('armenian', ['ios'])).toEqual(['system-ui']);
    expect(scriptStackRules(['armenian'], ['ios'], 'sans-serif')).toBe(
      ':lang(hy) {\n  font-family: system-ui, sans-serif;\n}',
    );
    expect(scriptStackRules(['georgian'], ['windows', 'macos'], 'sans-serif')).toContain(
      '"Segoe UI", "Sylfaen", system-ui, "Helvetica Neue"',
    );
  });

  it('finds .SF Georgian and .SF Armenian in every measured iOS runtime', () => {
    const inventory = JSON.parse(
      readFileSync(new URL('../../os-fonts/data/ios-runtime.json', import.meta.url), 'utf8'),
    ) as {
      runtimes: { name: string; files: Record<string, string> }[];
      files: Record<string, { faces: { family: string; scripts: Record<string, number> }[] }>;
    };
    for (const [family, script, letters] of [
      ['.SF Georgian', 'georgian', 47],
      ['.SF Armenian', 'armenian', 78],
    ] as const) {
      for (const runtime of inventory.runtimes) {
        const hit = Object.values(runtime.files).some((hash) =>
          inventory.files[hash]?.faces.some(
            (face) => face.family === family && face.scripts[script] === letters,
          ),
        );
        expect(hit, `${runtime.name}: ${family}`).toBe(true);
      }
    }
  });
});

describe('Ethiopic, Tibetan, Odia, Mongolian, Syriac and Thaana stacks', () => {
  const letters = {
    ethiopic: 0x1200,
    tibetan: 0xf40,
    oriya: 0xb15,
    mongolian: 0x1820,
    syriac: 0x710,
    thaana: 0x780,
  } as const;

  it('detects each script by its letters', () => {
    for (const [script, codePoint] of Object.entries(letters)) {
      const skipped = uncoveredScripts(repeat(codePoint, 30));
      expect(skipped).not.toContain(script);
      expect(skipped).toContain('arabic');
    }
    expect(uncoveredScripts(repeat(0x1200, 19))).toContain('ethiopic');
    expect(uncoveredScripts(repeat(0x2d80, 30))).not.toContain('ethiopic');
  });

  it('names the measured system fonts and drops the ones that lack the script', () => {
    expect(scriptStackFonts('ethiopic', ['windows', 'macos'])).toEqual([
      'Ebrima',
      'Nyala',
      'Kefa III',
      'Kefa',
    ]);
    expect(scriptStackFonts('tibetan', ['windows', 'macos', 'ios'])).toEqual([
      'Microsoft Himalaya',
      'Kailasa',
    ]);
    expect(scriptStackFonts('oriya', ['windows', 'macos'])).toEqual([
      'Nirmala UI',
      'Noto Sans Oriya',
      'Oriya Sangam MN',
    ]);
    expect(scriptStackFonts('syriac', ['windows', 'macos', 'ios'])).toEqual([
      'Segoe UI Historic',
      'Noto Sans Syriac',
    ]);
    expect(scriptStackFonts('mongolian', ['windows'])).toEqual(['Mongolian Baiti']);
    expect(scriptStackFonts('thaana', ['windows'])).toEqual(['MV Boli']);
    expect(fontCoversScript('Tahoma', 'thaana')).toBe(false);
    expect(fontCoversScript('Segoe UI', 'syriac')).toBe(false);
    expect(fontCoversScript('Arial Unicode MS', 'ethiopic')).toBe(false);
  });

  it('gives Mongolian and Thaana only the generic family on Apple systems', () => {
    for (const script of ['mongolian', 'thaana'] as const) {
      expect(scriptStackFonts(script, ['macos', 'ios'])).toEqual([]);
      expect(scriptStackRules([script], ['macos', 'ios'], 'sans-serif')).toBe('');
    }
  });

  it('keeps the Linux names that fonts-noto-core installs', () => {
    expect(scriptStackFonts('tibetan', ['linux'])).toEqual(['Noto Serif Tibetan']);
    for (const script of ['ethiopic', 'oriya', 'mongolian', 'syriac', 'thaana'] as const) {
      expect(scriptStackFonts(script, ['linux'])).toEqual([
        `Noto Sans ${script[0]?.toUpperCase()}${script.slice(1)}`,
      ]);
    }
  });

  it('names the Noto fonts on ChromeOS, drawn by each script and preinstalled in every version', () => {
    for (const script of ['ethiopic', 'oriya', 'thaana', 'mongolian', 'tibetan'] as const) {
      const family = `Noto Sans ${script[0]?.toUpperCase()}${script.slice(1)}`;
      expect(scriptStackFonts(script, ['chromeos'])).toEqual([family]);
      expect(fontCoversScript(family, script, 'chromeos')).toBe(true);
      const font = osFontsDataset.fonts.find((item) => item.family === family);
      expect(font).toBeDefined();
      if (font) expect(osAvailability(font, 'chromeos', osFontsDataset).level).toBe('preinstalled');
    }
  });

  it('emits the :lang() rules', () => {
    expect(scriptStackRules(['mongolian'], ['windows'], 'serif')).toBe(
      ':lang(mn-Mong) {\n  font-family: "Mongolian Baiti", serif;\n}',
    );
    expect(scriptStackRules(['ethiopic'], ['ios'], 'sans-serif')).toBe(
      ':lang(am), :lang(ti), :lang(byn), :lang(tig), :lang(gez) {\n  font-family: "Kefa III", "Kefa", sans-serif;\n}',
    );
  });
});
