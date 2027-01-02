import { beforeAll, describe, expect, it } from 'vitest';
import { loadVariantMetrics } from '@/modules/os-fonts';
import { font } from './font.test-util';
import {
  consolidate,
  exportWeights,
  faceWeight,
  faceWeights,
  planStack,
  rankFor,
  styleKeyOf,
  styleWeight,
  systemsWithFonts,
} from './per-os';

const ascii = Array.from({ length: 95 }, (_, index) => 0x20 + index);
const cyrillic = Array.from({ length: 64 }, (_, index) => 0x410 + index);
const arabic = Array.from({ length: 42 }, (_, index) => 0x621 + index);
const thai = Array.from({ length: 62 }, (_, index) => 0xe01 + index);

describe('rankFor', () => {
  it('scores imported element boxes instead of the sample documents', () => {
    const web = font(ascii, 520);
    const blocks = [
      {
        tag: 'p' as const,
        text: 'Imported text that wraps in a narrow column of the original site.',
        style: { fontPx: 18, maxWidth: 200 },
      },
    ];
    const sample = rankFor(web, 'windows', 'en').candidates;
    const imported = rankFor(web, 'windows', 'en', 'regular', blocks).candidates;
    expect(imported.map((item) => item.id).sort()).toEqual(sample.map((item) => item.id).sort());
    expect(imported.map((item) => item.cost)).not.toEqual(sample.map((item) => item.cost));
  });

  it('lists only fonts preinstalled on the system, lowest predicted shift first within full coverage', () => {
    const windows = rankFor(font(ascii, 520), 'windows', 'en').candidates.map((item) => item.id);
    expect(windows).toContain('arial');
    expect(windows).toContain('segoe-ui');
    expect(windows).not.toContain('roboto');
    expect(windows).not.toContain('helvetica');

    const android = rankFor(font(ascii, 520), 'android', 'en').candidates.map((item) => item.id);
    expect(android).toContain('roboto');
    expect(android).not.toContain('arial');

    const ranked = rankFor(font(ascii, 520), 'windows', 'en').candidates;
    const full = ranked.filter((item) => item.coverage >= 0.95);
    const costs = full.map((item) => item.cost);
    expect(costs).toEqual([...costs].sort((a, b) => a - b));
    expect(ranked.slice(0, full.length)).toEqual(full);
  });

  it('offers cursive script fonts as candidates on Windows', () => {
    const candidates = rankFor(font(ascii, 520), 'windows', 'en').candidates;
    const cursive = candidates.filter((item) => item.category === 'cursive').map((item) => item.id);
    expect(cursive).toEqual(expect.arrayContaining(['comic-sans-ms', 'segoe-script']));
  });

  it('shares one fallback between systems when it is nearly as good as the best of each', () => {
    const web = font(ascii, 520);
    const lists = {
      windows: rankFor(web, 'windows', 'en').candidates,
      macos: rankFor(web, 'macos', 'en').candidates,
      android: rankFor(web, 'android', 'en').candidates,
    };
    const picks = consolidate(lists, { windows: 50, macos: 30, android: 20 });
    expect(picks.android?.id).toBe(lists.android[0]?.id);
    expect(picks.windows?.id).toBe(picks.macos?.id);
    const windowsBest = lists.windows[0]?.cost ?? 0;
    expect((picks.windows?.cost ?? 0) - windowsBest).toBeLessThanOrEqual(
      Math.max(0.004, windowsBest * 0.5) + 1e-9,
    );
  });

  it('fits the measured Helvetica on Apple systems', () => {
    const english = rankFor(font(ascii, 520), 'macos', 'en').candidates;
    const helvetica = english.find((item) => item.id === 'helvetica');
    expect(helvetica?.latinOnly).toBe(false);
    expect(helvetica?.fit).not.toBeNull();
  });

  it('measures Cyrillic coverage from real advances', () => {
    const web = font([...ascii, ...cyrillic], 520);
    const ranking = rankFor(web, 'windows', 'ru');
    const arial = ranking.candidates.find((item) => item.id === 'arial');
    expect(arial?.coverage).toBeGreaterThan(0.95);
    expect(arial?.latinOnly).toBe(false);
  });

  it.each([
    ['ar', arabic, 'noto-naskh-arabic'],
    ['th', thai, 'noto-sans-thai'],
  ] as const)(
    'offers the system %s face on Android, also for a script-only font',
    (language, letters, id) => {
      for (const codePoints of [[...ascii, ...letters], letters]) {
        const candidates = rankFor(font(codePoints, 520), 'android', language).candidates;
        const match = candidates.find((item) => item.id === id);
        expect(match?.language, id).toBe(language);
        expect(match?.coverage, id).toBeGreaterThan(0.95);
        expect(candidates[0]?.id, id).toBe(id);
      }
      const english = rankFor(font(ascii, 520), 'android', 'en').candidates;
      expect(english.some((item) => item.id === id)).toBe(false);
      const windows = rankFor(font([...ascii, ...letters], 520), 'windows', language).candidates;
      expect(windows.some((item) => item.id === id)).toBe(false);
    },
  );

  it.each([
    ['macos', 'ar', arabic, 'geeza-pro'],
    ['ios', 'ar', arabic, 'geeza-pro'],
    ['macos', 'th', thai, 'thonburi'],
    ['ios', 'th', thai, 'thonburi'],
  ] as const)(
    'offers the system %s %s face, also for a script-only font',
    (os, language, letters, id) => {
      for (const codePoints of [[...ascii, ...letters], letters]) {
        const match = rankFor(font(codePoints, 520), os, language).candidates.find(
          (item) => item.id === id,
        );
        expect(match?.language, id).toBe(language);
        expect(match?.coverage, id).toBeGreaterThan(0.95);
      }
      const english = rankFor(font(ascii, 520), os, 'en').candidates;
      expect(english.some((item) => item.id === id)).toBe(false);
    },
  );

  it('knows which systems have candidates', () => {
    const systems = systemsWithFonts();
    expect(systems).toEqual(
      expect.arrayContaining(['windows', 'macos', 'ios', 'android', 'linux', 'chromeos']),
    );
  });
});

describe('planStack', () => {
  it('orders faces by share and matches every system when nothing overlaps', () => {
    const plan = planStack([
      { os: 'android', share: 60, faceId: 'roboto' },
      { os: 'windows', share: 30, faceId: 'segoe-ui' },
    ]);
    expect(plan.order).toEqual(['roboto', 'segoe-ui']);
    expect(plan.resolution.platforms.every((item) => item.status === 'matched')).toBe(true);
    expect(plan.resolution.suggestion).toBeNull();
  });

  it('reports shadowing and proposes a reorder when a font exists on another system', () => {
    const picks = [
      { os: 'windows' as const, share: 60, faceId: 'arial' },
      { os: 'macos' as const, share: 30, faceId: 'helvetica' },
    ];
    const plan = planStack(picks);
    expect(plan.order).toEqual(['arial', 'helvetica']);
    const macos = plan.resolution.platforms.find((item) => item.platform === 'macos');
    expect(macos?.status).toBe('shadowed');
    expect(plan.resolution.suggestion?.order).toEqual(['helvetica', 'arial']);
    const fixed = planStack(picks, plan.resolution.suggestion?.order);
    expect(fixed.resolution.platforms.every((item) => item.status === 'matched')).toBe(true);
  });

  it('reports a cycle when two systems need opposite orders', () => {
    const plan = planStack([
      { os: 'windows', share: 60, faceId: 'arial' },
      { os: 'macos', share: 30, faceId: 'georgia' },
    ]);
    expect(plan.resolution.blockedBy).toBe('cycle');
    expect(plan.resolution.suggestion).toBeNull();
  });

  it('models every rank per system and proposes an order satisfying all of them', () => {
    const picks = [
      { os: 'windows' as const, share: 60, faceId: 'segoe-ui' },
      { os: 'windows' as const, share: 60, faceId: 'arial' },
      { os: 'macos' as const, share: 30, faceId: 'helvetica' },
    ];
    const plan = planStack(picks);
    expect(plan.order).toEqual(['segoe-ui', 'arial', 'helvetica']);
    const shadowed = plan.resolution.platforms.filter((item) => item.status === 'shadowed');
    expect(shadowed.map((item) => item.platform)).toEqual(['macos']);
    expect(plan.resolution.suggestion?.order).toEqual(['segoe-ui', 'helvetica', 'arial']);
    const fixed = planStack(picks, plan.resolution.suggestion?.order);
    expect(fixed.resolution.platforms.map((item) => item.platform)).toEqual([
      'windows',
      'windows#2',
      'macos',
    ]);
    expect(fixed.resolution.platforms.every((item) => item.status === 'matched')).toBe(true);
  });

  it('reports a cycle when two systems rank the same fonts in opposite order', () => {
    const plan = planStack([
      { os: 'windows', share: 60, faceId: 'arial' },
      { os: 'windows', share: 60, faceId: 'georgia' },
      { os: 'macos', share: 30, faceId: 'georgia' },
      { os: 'macos', share: 30, faceId: 'arial' },
    ]);
    expect(plan.resolution.blockedBy).toBe('cycle');
  });

  it('throws a typed error beyond the face limit instead of crashing later', () => {
    const many = rankFor(font(ascii, 520), 'windows', 'en').candidates.map((item) => ({
      os: 'windows' as const,
      share: 10,
      faceId: item.id,
    }));
    const more = ['android', 'macos', 'linux'].flatMap((os) =>
      rankFor(font(ascii, 520), os as 'android', 'en').candidates.map((item) => ({
        os: os as 'android',
        share: 5,
        faceId: item.id,
      })),
    );
    const faces = new Set([...many, ...more].map((pick) => pick.faceId));
    if (faces.size > 16) expect(() => planStack([...many, ...more])).toThrow();
    else expect(planStack([...many, ...more]).order.length).toBe(faces.size);
  });

  it('ignores an order that does not list the same faces', () => {
    const plan = planStack([{ os: 'android', share: 1, faceId: 'roboto' }], ['nope']);
    expect(plan.order).toEqual(['roboto']);
  });
});

describe('rankFor with a style', () => {
  beforeAll(async () => {
    await loadVariantMetrics();
  });

  it('classifies the web font style', () => {
    expect(styleKeyOf({ weight: 400, italic: false })).toBe('regular');
    expect(styleKeyOf({ weight: 700, italic: false })).toBe('bold');
    expect(styleKeyOf({ weight: 300, italic: true })).toBe('italic');
    expect(styleKeyOf({ weight: 800, italic: true })).toBe('bold-italic');
  });

  it('uses the bold face metrics and local names when the font has them', () => {
    const web = font(ascii, 520);
    const regular = rankFor(web, 'windows', 'en').candidates.find((item) => item.id === 'arial');
    const bold = rankFor(web, 'windows', 'en', 'bold').candidates.find(
      (item) => item.id === 'arial',
    );
    expect(bold?.style).toBe('bold');
    expect(bold?.localNames).toContain('Arial Bold');
    expect(bold?.adjustment.sizeAdjust).not.toBe(regular?.adjustment.sizeAdjust);
  });

  it('keeps the regular face where no bold metrics exist', () => {
    const candidates = rankFor(font(ascii, 520), 'macos', 'en', 'bold').candidates;
    expect(candidates.find((item) => item.id === 'lucida-grande')?.style).toBe('regular');
  });
});

describe('Candidate.shift', () => {
  it('is the worst predicted shift for measured fonts', () => {
    const measured = rankFor(font(ascii, 520), 'windows', 'en').candidates;
    expect(measured.find((item) => item.id === 'arial')?.shift).toBeGreaterThanOrEqual(0);
    const apple = rankFor(font(ascii, 520), 'macos', 'en').candidates;
    expect(apple.find((item) => item.id === 'helvetica')?.shift).toBeGreaterThanOrEqual(0);
  });
});

describe('styleWeight and faceWeight', () => {
  it('keep the real weight inside the bucket of the chosen style', () => {
    expect(styleWeight('regular', 500)).toBe(500);
    expect(styleWeight('italic', 300)).toBe(300);
    expect(styleWeight('bold', 600)).toBe(600);
    expect(styleWeight('bold-italic', 800)).toBe(800);
  });

  it('move to the nearest weight of the chosen style when it overrides the font weight', () => {
    expect(styleWeight('bold', 400)).toBe(600);
    expect(styleWeight('bold-italic', 300)).toBe(600);
    expect(styleWeight('regular', 700)).toBe(500);
    expect(styleWeight('italic', 900)).toBe(500);
    expect(styleWeight('bold', 1)).toBe(600);
    expect(styleWeight('regular', 1000)).toBe(500);
  });

  it('leave the regular weight out of the fallback descriptors', () => {
    expect(faceWeight('regular', 400)).toBeUndefined();
    expect(faceWeight('regular', 500)).toBe(500);
    expect(faceWeight('regular', 700)).toBe(500);
    expect(faceWeight('bold', 400)).toBe(600);
    expect(faceWeight('bold', 700)).toBe(700);
    expect(faceWeight('bold', 600)).toBe(600);
  });
});

describe('weight ranges of variable fonts', () => {
  const axes = (min: number, max: number) => ({
    details: { axes: [{ tag: 'wght', name: 'Weight', min, default: 400, max }] },
    style: { weight: 400 },
  });

  it('reads the wght axis range', () => {
    expect(exportWeights('regular', axes(100, 900) as never)).toEqual({
      weight: 100,
      weightMax: 900,
    });
    expect(exportWeights('regular', axes(400, 400) as never)).toEqual({ weight: 400 });
  });

  it('exports the range regardless of the chosen style', () => {
    expect(exportWeights('bold', axes(100, 900) as never)).toEqual({ weight: 100, weightMax: 900 });
    expect(faceWeights('regular', axes(100, 900) as never)).toEqual({
      fontWeight: 100,
      fontWeightMax: 900,
    });
  });

  it('keeps the nearest real weight of a static font after a manual style switch', () => {
    const light = { details: { axes: [] }, style: { weight: 300 } } as never;
    expect(exportWeights('bold', light)).toEqual({ weight: 600 });
    expect(exportWeights('italic', light)).toEqual({ weight: 300 });
    expect(faceWeights('bold-italic', light)).toEqual({ fontWeight: 600 });
    const black = { details: { axes: [] }, style: { weight: 900 } } as never;
    expect(exportWeights('regular', black)).toEqual({ weight: 500 });
    expect(exportWeights('bold', black)).toEqual({ weight: 900 });
  });

  it('keeps single weights for static fonts', () => {
    expect(
      exportWeights('regular', { details: { axes: [] }, style: { weight: 500 } } as never),
    ).toEqual({ weight: 500 });
  });
});
