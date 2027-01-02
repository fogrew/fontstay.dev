import { describe, expect, it } from 'vitest';
import { osFontsDataset } from './dataset';
import { osFontMetrics } from './metrics';
import type { OsId } from './model';
import { fontsAvailableOn, osAvailability } from './query';
import { validateDataset } from './validate';

const byId = (id: string) => {
  const font = osFontsDataset.fonts.find((item) => item.id === id);
  if (!font) throw new Error(`missing ${id}`);
  return font;
};

describe('bundled dataset', () => {
  it('passes schema validation', () => {
    expect(validateDataset(osFontsDataset)).toEqual([]);
  });

  it('lists Hiragino Sans on every macOS release including 10.15', () => {
    expect(osAvailability(byId('hiragino-sans'), 'macos', osFontsDataset).level).toBe(
      'preinstalled',
    );
  });

  it('gives every availability entry an https source', () => {
    for (const font of osFontsDataset.fonts) {
      for (const entry of font.availability) {
        expect(entry.source.startsWith('https://'), `${font.id} ${entry.os}`).toBe(true);
      }
    }
  });

  it.each(['noto-sans-georgian', 'noto-sans-armenian'])(
    'records %s on Linux and ChromeOS',
    (id) => {
      const linux = osAvailability(byId(id), 'linux', osFontsDataset);
      expect(linux.level).toBe('partial');
      expect(linux.present).toEqual(['ubuntu-24.04', 'ubuntu-26.04', 'debian-12', 'debian-13']);
      expect(osAvailability(byId(id), 'chromeos', osFontsDataset).level).toBe('preinstalled');
    },
  );

  it('records the Noto script fonts per system from their file lists', () => {
    const present = (id: string, os: OsId) => osAvailability(byId(id), os, osFontsDataset).present;
    expect(present('noto-sans-myanmar', 'android')).toEqual(['11', '12', '13', '14', '15', '16']);
    expect(present('noto-sans-tibetan', 'android')).toEqual(['10', '11']);
    expect(present('noto-serif-tibetan', 'android')).toEqual(['12', '13', '14', '15', '16']);
    expect(present('noto-sans-syriac', 'chromeos')).toEqual([]);
    expect(present('noto-sans-tibetan', 'linux')).toEqual([]);
    expect(present('noto-sans-syriac-western', 'android')).toHaveLength(7);
    expect(osAvailability(byId('noto-sans-bengali'), 'chromeos', osFontsDataset).level).toBe(
      'preinstalled',
    );
    expect(osAvailability(byId('noto-sans-bengali'), 'linux', osFontsDataset).present).toEqual([
      'ubuntu-24.04',
      'ubuntu-26.04',
      'debian-12',
      'debian-13',
    ]);
  });

  it('records the Windows and Apple script fonts from the vendor lists', () => {
    expect(osAvailability(byId('nirmala-ui'), 'windows', osFontsDataset).missing).toEqual(['7']);
    expect(osAvailability(byId('ebrima'), 'windows', osFontsDataset).level).toBe('preinstalled');
    expect(osAvailability(byId('nyala'), 'windows', osFontsDataset).level).toBe('on-demand');
    expect(osAvailability(byId('kohinoor-bangla'), 'ios', osFontsDataset).level).toBe(
      'preinstalled',
    );
    expect(osAvailability(byId('bangla-sangam-mn'), 'ios', osFontsDataset).level).toBe('on-demand');
  });

  it('reflects well-known facts', () => {
    expect(osAvailability(byId('segoe-ui'), 'windows', osFontsDataset).level).toBe('preinstalled');
    expect(osAvailability(byId('segoe-ui'), 'macos', osFontsDataset).level).toBe('unknown');
    expect(osAvailability(byId('helvetica'), 'ios', osFontsDataset).level).toBe('preinstalled');
    expect(osAvailability(byId('tahoma'), 'ios', osFontsDataset).level).toBe('on-demand');
    expect(osAvailability(byId('roboto'), 'android', osFontsDataset).level).toBe('preinstalled');
    expect(osAvailability(byId('liberation-sans'), 'linux', osFontsDataset).level).toBe(
      'preinstalled',
    );
    expect(osAvailability(byId('lato'), 'linux', osFontsDataset).level).toBe('partial');
  });

  it('covers macOS releases 11 to 26 with inferred statuses', () => {
    expect(osFontsDataset.platforms.macos.versions).toEqual(
      expect.arrayContaining(['10.15', '11', '12', '13', '14', '15', '26', 'current']),
    );
    expect(osAvailability(byId('helvetica'), 'macos', osFontsDataset).level).toBe('preinstalled');
    const releases = byId('helvetica').availability.filter((entry) =>
      entry.versions.some((version) => /^\d+$/.test(version)),
    );
    expect(releases.filter((entry) => entry.os === 'macos').every((entry) => entry.inferred)).toBe(
      true,
    );
    for (const font of osFontsDataset.fonts) {
      for (const entry of font.availability) {
        if (entry.inferred) expect(['macos', 'ios'], font.id).toContain(entry.os);
      }
    }
  });

  it('covers Windows 7 and 8.1 and several ChromeOS releases', () => {
    expect(osFontsDataset.platforms.windows.versions).toEqual(['7', '8.1', '10', '11']);
    expect(osAvailability(byId('segoe-ui'), 'windows', osFontsDataset).level).toBe('preinstalled');
    expect(osFontsDataset.platforms.chromeos.versions.length).toBeGreaterThan(3);
    expect(osAvailability(byId('carlito'), 'chromeos', osFontsDataset).level).toBe('preinstalled');
  });

  it('offers measured cursive system fonts', () => {
    const cursive = osFontsDataset.fonts.filter((font) => font.category === 'cursive');
    expect(cursive.map((font) => font.id)).toEqual(
      expect.arrayContaining(['comic-sans-ms', 'segoe-script']),
    );
    expect(osAvailability(byId('comic-sans-ms'), 'windows', osFontsDataset).level).toBe(
      'preinstalled',
    );
    const measured = new Set(osFontMetrics().map((metrics) => metrics.id));
    for (const font of cursive) expect(measured.has(font.id), font.id).toBe(true);
  });

  it('lists fonts per system', () => {
    const ids = fontsAvailableOn(osFontsDataset, 'windows').map((font) => font.id);
    expect(ids).toContain('arial');
    expect(ids).not.toContain('helvetica');
  });
});

describe('validateDataset', () => {
  const valid = () => structuredClone(osFontsDataset);

  it('rejects a non-boolean inferred flag', () => {
    const data = valid();
    (data.fonts[0]?.availability[0] as unknown as { inferred: string }).inferred = 'yes';
    expect(validateDataset(data).join()).toMatch(/inferred/);
  });

  it('rejects a missing source, unknown versions and duplicate ids', () => {
    const noSource = valid();
    const first = noSource.fonts[0];
    if (first?.availability[0]) first.availability[0].source = 'http://example.com';
    expect(validateDataset(noSource).join()).toContain('https URL');

    const badVersion = valid();
    const second = badVersion.fonts[0];
    if (second?.availability[0]) second.availability[0].versions = ['9999'];
    expect(validateDataset(badVersion).join()).toContain('unknown version 9999');

    const duplicate = valid();
    duplicate.fonts.push(structuredClone(byId('arial')));
    expect(validateDataset(duplicate).join()).toContain('duplicated');
  });

  it('rejects wrong shapes', () => {
    expect(validateDataset(null)).not.toEqual([]);
    expect(validateDataset({ schema: 2 })).not.toEqual([]);
    const unknownOs = valid();
    const font = unknownOs.fonts[0];
    if (font?.availability[0]) (font.availability[0] as { os: string }).os = 'beos';
    expect(validateDataset(unknownOs).join()).toContain('os is unknown');
  });
});

describe('osAvailability', () => {
  const platforms = { windows: { versions: ['10', '11'] } } as never;
  const font = (versions: string[], status: 'preinstalled' | 'on-demand') => ({
    id: 'x',
    family: 'X',
    category: 'sans-serif' as const,
    availability: [{ os: 'windows' as const, versions, status, source: 'https://example.com' }],
  });

  it('distinguishes full, partial, on-demand and unknown', () => {
    expect(osAvailability(font(['10', '11'], 'preinstalled'), 'windows', { platforms }).level).toBe(
      'preinstalled',
    );
    expect(osAvailability(font(['10'], 'preinstalled'), 'windows', { platforms }).level).toBe(
      'partial',
    );
    expect(osAvailability(font(['10', '11'], 'on-demand'), 'windows', { platforms }).level).toBe(
      'on-demand',
    );
    expect(osAvailability(font([], 'on-demand'), 'windows', { platforms }).level).toBe('unknown');
  });
});
