import { describe, expect, it } from 'vitest';
import { osFontMetrics, osFontsDataset } from '@/modules/os-fonts';
import { cssStack, PRESET_IDS, PRESETS, presetCoverage, presetPicks, presetTail } from './presets';

const SYSTEMS = ['windows', 'macos', 'ios', 'android', 'linux', 'chromeos'] as const;

describe('presets', () => {
  it('has a unique id per preset id', () => {
    expect(PRESETS.map((preset) => preset.id)).toEqual([...PRESET_IDS]);
  });

  it('ends every stack with a generic family of its kind', () => {
    for (const preset of PRESETS) expect(preset.stack.at(-1)).toBe(preset.kind);
  });

  it('maps each stack to preinstalled fonts of the same kind', () => {
    for (const preset of PRESETS) {
      const picks = presetPicks(preset, osFontsDataset, SYSTEMS);
      expect(Object.keys(picks).length).toBeGreaterThan(0);
      for (const ids of Object.values(picks)) {
        for (const id of ids ?? []) {
          const font = osFontsDataset.fonts.find((item) => item.id === id);
          expect(font?.category).toBe(preset.kind);
        }
      }
    }
  });

  it('picks the first stack font that a system ships', () => {
    const neo = PRESETS.find((preset) => preset.id === 'neo-grotesque');
    if (!neo) throw new Error('missing preset');
    const picks = presetPicks(neo, osFontsDataset, SYSTEMS);
    expect(picks.android?.[0]).toBe('roboto');
    expect(picks.windows?.[0]).toBe('arial');
    expect(picks.macos?.[0]).toBe('helvetica-neue');
  });

  it('quotes names with spaces only', () => {
    const preset = PRESETS.find((item) => item.id === 'humanist');
    expect(preset && cssStack(preset)).toBe(
      'Seravek, "Gill Sans Nova", Ubuntu, Calibri, "DejaVu Sans", sans-serif',
    );
  });

  it('reports the stack fonts that no selected system can fit', () => {
    const slab = PRESETS.find((item) => item.id === 'slab-serif');
    if (!slab) throw new Error('missing preset');
    expect(presetCoverage(slab, osFontsDataset, ['windows', 'android'])).toEqual({
      applied: false,
      unfitted: ['Rockwell', 'Rockwell Nova', 'Roboto Slab', 'DejaVu Serif'],
    });
    expect(presetCoverage(slab, osFontsDataset, ['linux'])).toEqual({
      applied: true,
      unfitted: ['Rockwell', 'Rockwell Nova', 'Roboto Slab'],
    });
  });

  it('does not report generic keywords or fitted fonts', () => {
    const classic = PRESETS.find((item) => item.id === 'classic-serif');
    if (!classic) throw new Error('missing preset');
    expect(presetCoverage(classic, osFontsDataset, ['windows'])).toEqual({
      applied: true,
      unfitted: ['Liberation Serif', 'Noto Serif'],
    });
  });

  it('reports a stack font without metrics as unfitted even when a system ships it', () => {
    const neo = PRESETS.find((item) => item.id === 'neo-grotesque');
    if (!neo) throw new Error('missing preset');
    const fits = (id: string) =>
      id !== 'helvetica-neue' && osFontMetrics().some((item) => item.id === id);
    expect(presetCoverage(neo, osFontsDataset, ['macos'], fits).unfitted).toContain(
      'Helvetica Neue',
    );
  });

  describe('presetTail', () => {
    const fits = (id: string) => osFontMetrics().some((item) => item.id === id);
    const find = (id: string) => {
      const preset = PRESETS.find((item) => item.id === id);
      if (!preset) throw new Error('missing preset');
      return preset;
    };

    it('lists the stack fonts that have no fitted fallback, without the generic family', () => {
      expect(presetTail(find('slab-serif'), osFontsDataset, ['windows'], fits)).toEqual([
        'Rockwell',
        '"Rockwell Nova"',
        '"Roboto Slab"',
        '"DejaVu Serif"',
      ]);
    });

    it('leaves out the fonts that the selected systems fit', () => {
      const tail = presetTail(find('classic-serif'), osFontsDataset, ['windows'], fits);
      expect(tail).not.toContain('"Times New Roman"');
      expect(tail).not.toContain('Georgia');
      expect(tail).not.toContain('serif');
    });

    it('keeps CSS keywords unquoted', () => {
      const tail = presetTail(find('system-ui'), osFontsDataset, ['windows'], fits);
      expect(tail).toContain('system-ui');
      expect(tail).toContain('-apple-system');
      expect(tail).not.toContain('sans-serif');
    });

    it('changes the output of every preset', () => {
      for (const preset of PRESETS) {
        expect(
          presetTail(preset, osFontsDataset, ['windows', 'macos', 'linux'], fits).length,
        ).toBeGreaterThan(0);
      }
    });
  });
});
