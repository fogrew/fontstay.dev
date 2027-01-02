import { describe, expect, it } from 'vitest';
import {
  buildInventory,
  coverageEntries,
  iosReleaseStatus,
  mergeInventories,
  type Runtime,
  type RuntimeFace,
  runtimeFamiliesByMajor,
} from './ios-runtime';

const totals = { georgian: 47, armenian: 80, tamil: 37 };
const face = (family: string, subfamily: string, scripts: Record<string, number>): RuntimeFace => ({
  family,
  subfamily,
  postscript: family.replace(/\s/g, ''),
  scripts,
});
const runtime = (name: string, build: string, files: Runtime['files']): Runtime => ({
  name,
  build,
  files,
});
const file = (path: string, sha256: string, faces: RuntimeFace[]) => ({
  file: path,
  size: 1,
  sha256,
  faces,
});

const old = runtime('iOS 18.5', '22F77', [
  file('Core/HelveticaNeue.ttc', 'a', [
    face('Helvetica Neue', 'Bold', { georgian: 47 }),
    face('Helvetica Neue', 'Regular', { georgian: 47 }),
  ]),
  file('Core/SFGeorgian.ttf', 'b', [face('.SF Georgian', 'Regular', { georgian: 47 })]),
  file('Core/NotoSansKannada.ttc', 'f', [
    {
      ...face('Noto Sans Kannada Light', 'Regular', { tamil: 30 }),
      preferred: 'Noto Sans Kannada',
      postscript: 'NotoSansKannada-Light',
    },
    {
      ...face('Noto Sans Kannada', 'Regular', { tamil: 37 }),
      preferred: 'Noto Sans Kannada',
      postscript: 'NotoSansKannada-Regular',
    },
  ]),
  file('Core/TamilSangamMN.ttc', 'c', [face('Tamil Sangam MN', 'Regular', { tamil: 36 })]),
  file('Core/Latin.ttf', 'd', [face('Latin Only', 'Regular', {})]),
]);
const current = runtime('iOS 26.5', '23F77', [
  file('Core/HelveticaNeue.ttc', 'a', [face('Helvetica Neue', 'Regular', { georgian: 47 })]),
  file('Core/TamilSangamMN.ttc', 'e', [face('Tamil Sangam MN', 'Regular', { tamil: 37 })]),
]);

describe('buildInventory', () => {
  const inventory = buildInventory(totals, [old]);

  it('keeps one record per file hash and drops fonts without letters of any script', () => {
    expect(Object.keys(inventory.files).sort()).toEqual(['a', 'b', 'c', 'f']);
    expect(inventory.runtimes[0]?.files['Core/Latin.ttf']).toBeUndefined();
  });

  it('lists every visible family of a runtime, including fonts without script letters', () => {
    expect(inventory.runtimes[0]?.families).toEqual([
      'Helvetica Neue',
      'Latin Only',
      'Noto Sans Kannada',
      'Tamil Sangam MN',
    ]);
  });
});

describe('mergeInventories', () => {
  it('joins runtimes from several runners once per build, in version order', () => {
    const merged = mergeInventories([
      buildInventory(totals, [current, old]),
      buildInventory(totals, [old]),
    ]);
    expect(merged.runtimes.map((item) => item.name)).toEqual(['iOS 18.5', 'iOS 26.5']);
    expect(Object.keys(merged.files).sort()).toEqual(['a', 'b', 'c', 'e', 'f']);
  });
});

describe('coverageEntries', () => {
  const inventory = mergeInventories([buildInventory(totals, [old, current])]);
  const result = coverageEntries(inventory, ['georgian', 'armenian', 'tamil'], new Set());

  it('names visible families once, on the Regular face', () => {
    expect(result.entries.map((entry) => entry.family)).toEqual([
      'Helvetica Neue',
      'Noto Sans Kannada',
      'Tamil Sangam MN',
    ]);
    expect(result.entries[1]?.aliases).toEqual([]);
    expect(result.entries[1]?.scripts).toEqual({ tamil: 37 });
    expect(result.entries.every((entry) => entry.os === 'ios')).toBe(true);
  });

  it('counts the fewest letters seen in any runtime and reports the difference', () => {
    expect(result.entries[2]?.scripts).toEqual({ tamil: 36 });
    expect(result.unstable).toEqual(['Tamil Sangam MN: tamil 36/37']);
  });

  it('records the newest file and the runtimes that ship the family', () => {
    expect(result.sources['ios-tamil-sangam-mn']).toEqual({
      kind: 'ios-runtime',
      file: 'Core/TamilSangamMN.ttc',
      sha256: 'e',
      runtimes: ['iOS 18.5', 'iOS 26.5'],
    });
  });

  it('skips families that only reach the skipped scripts', () => {
    const skipped = coverageEntries(inventory, ['georgian', 'tamil'], new Set(['georgian']));
    expect(skipped.entries.map((entry) => entry.family)).toEqual([
      'Noto Sans Kannada',
      'Tamil Sangam MN',
    ]);
  });
});

describe('runtimeFamiliesByMajor', () => {
  const later = runtime('iOS 18.6', '22G86', [
    file('Core/HelveticaNeue.ttc', 'a', [face('Helvetica Neue', 'Regular', { georgian: 47 })]),
  ]);

  it('separates the families every runtime of a major version ships from those some ship', () => {
    const byMajor = runtimeFamiliesByMajor(buildInventory(totals, [old, later]));
    const release = byMajor.get('18');
    expect(release?.every.has('helveticaneue')).toBe(true);
    expect(release?.every.has('tamilsangammn')).toBe(false);
    expect(release?.some.has('tamilsangammn')).toBe(true);
    expect(release?.some.has('latinonly')).toBe(true);
    expect(byMajor.get('26')).toBeUndefined();
  });

  it('skips hidden families and rejects a runtime without a family list', () => {
    const byMajor = runtimeFamiliesByMajor(buildInventory(totals, [old]));
    expect(byMajor.get('18')?.some.has('sfgeorgian')).toBe(false);
    const inventory = buildInventory(totals, [old]);
    delete inventory.runtimes[0]?.families;
    expect(() => runtimeFamiliesByMajor(inventory)).toThrow('no family list');
  });
});

describe('iosReleaseStatus', () => {
  const release = { every: new Set(['helveticaneue']), some: new Set(['helveticaneue', 'kefa']) };

  it('records preinstalled only when every runtime ships a current system font', () => {
    expect(iosReleaseStatus('preinstalled', 'Helvetica Neue', release)).toBe('preinstalled');
    expect(iosReleaseStatus('preinstalled', 'Kefa', release)).toBeNull();
  });

  it('records on-demand only when no runtime ships a current downloadable font', () => {
    expect(iosReleaseStatus('on-demand', 'Tahoma', release)).toBe('on-demand');
    expect(iosReleaseStatus('on-demand', 'Kefa', release)).toBeNull();
    expect(iosReleaseStatus('on-demand', 'Helvetica Neue', release)).toBeNull();
  });

  it('records nothing for a family the current page does not list', () => {
    expect(iosReleaseStatus(null, 'Tahoma', release)).toBeNull();
  });
});
