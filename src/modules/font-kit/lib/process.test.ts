import { describe, expect, it, vi } from 'vitest';
import { loadFontParse } from '@/modules/font-metrics';
import { KitError } from './model';
import { processFace } from './process';
import { fixture, withFsType } from './test-util';

const mada = fixture('Mada-VF.ttf');
const identity = ({ source }: { source: Uint8Array }) => source;

describe('processFace', () => {
  it('never runs the transform for a blocked face', async () => {
    const transform = vi.fn(identity);
    await expect(
      processFace('convert', withFsType(mada, 0x0002), { fileName: 'a.ttf', transform }),
    ).rejects.toBeInstanceOf(KitError);
    await expect(
      processFace('subset', withFsType(mada, 0x0100), { fileName: 'a.ttf', transform }),
    ).rejects.toBeInstanceOf(KitError);
    expect(transform).not.toHaveBeenCalled();
  });

  it('allows conversion when only the no-subsetting bit is set', async () => {
    const out = await processFace('convert', withFsType(mada, 0x0100), {
      fileName: 'a.ttf',
      transform: identity,
    });
    expect(out.meta.renamedFrom).toBeUndefined();
  });

  it('requires a new family before subsetting a Reserved Font Name font', async () => {
    const transform = vi.fn(identity);
    await expect(
      processFace('subset', mada, { fileName: 'a.ttf', transform }),
    ).rejects.toMatchObject({ code: 'rename-required' });
    expect(transform).not.toHaveBeenCalled();
  });

  it('renames the subset output and records the original family', async () => {
    const out = await processFace('subset', mada, {
      fileName: 'a.ttf',
      newFamily: 'Zeta Sans',
      transform: identity,
    });
    expect(out.meta.family).toBe('Zeta Sans');
    expect(out.meta.renamedFrom).toContain('Mada');
    const font = (await loadFontParse()).parseFontBuffer(out.bytes.slice().buffer);
    expect(font.names.family).toContain('Zeta Sans');
  });

  it('reports the normalised family that was written into the font', async () => {
    const out = await processFace('subset', mada, {
      fileName: 'a.ttf',
      newFamily: '  Zeta Sans ',
      transform: identity,
    });
    expect(out.meta.family).toBe('Zeta Sans');
  });

  it('does not rename on conversion', async () => {
    const out = await processFace('convert', mada, { fileName: 'a.ttf', transform: identity });
    expect(out.bytes).toEqual(mada);
  });
});
