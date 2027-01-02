import { describe, expect, it } from 'vitest';
import { assertAllowed, gateFace } from './gate';
import { KitError } from './model';
import { fixture, withFsType } from './test-util';

const mada = fixture('Mada-VF.ttf');

async function outcome(run: () => Promise<unknown>) {
  try {
    await run();
    return null;
  } catch (error) {
    if (!(error instanceof KitError)) throw error;
    return { code: error.code, reason: error.reason };
  }
}

describe('gateFace', () => {
  it('allows both operations for an installable font and reports the rename requirement', async () => {
    expect((await gateFace('convert', mada)).info.renameRequired).toBe(true);
    expect((await gateFace('subset', mada)).info.kind).toBe('ofl');
  });

  it('blocks conversion and subsetting for restricted embedding', async () => {
    const font = withFsType(mada, 0x0002);
    expect(await outcome(() => gateFace('convert', font))).toEqual({
      code: 'conversion-blocked',
      reason: 'restricted',
    });
    expect((await outcome(() => gateFace('subset', font)))?.code).toBe('conversion-blocked');
  });

  it('blocks both operations for bitmap-only embedding', async () => {
    const font = withFsType(mada, 0x0200);
    expect(await outcome(() => gateFace('convert', font))).toEqual({
      code: 'conversion-blocked',
      reason: 'bitmap-only',
    });
  });

  it('blocks only subsetting for the no-subsetting bit', async () => {
    const font = withFsType(mada, 0x0100);
    expect(await outcome(() => gateFace('convert', font))).toBeNull();
    expect(await outcome(() => gateFace('subset', font))).toEqual({
      code: 'subsetting-blocked',
      reason: 'no-subsetting',
    });
  });

  it.each([0x0004, 0x0008])('does not block embedding level %i', async (fsType) => {
    const font = withFsType(mada, fsType);
    expect(await outcome(() => gateFace('subset', font))).toBeNull();
  });

  it('rejects empty and non-font input with a typed error', async () => {
    expect((await outcome(() => gateFace('convert', new Uint8Array())))?.code).toBe('invalid-font');
    expect((await outcome(() => gateFace('convert', new Uint8Array(64).fill(7))))?.code).toBe(
      'unsupported-format',
    );
  });

  it('does not detach or modify the caller bytes', async () => {
    const copy = new Uint8Array(mada);
    await gateFace('convert', copy);
    expect(copy).toEqual(mada);
  });

  it('assertAllowed uses the analysed rules', async () => {
    const { info } = await gateFace('convert', mada);
    expect(() => assertAllowed('subset', info)).not.toThrow();
    expect(() => assertAllowed('subset', { ...info, subsettingBlocked: true })).toThrow(KitError);
  });
});
