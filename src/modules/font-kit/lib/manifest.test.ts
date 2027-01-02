import { describe, expect, it } from 'vitest';
import { licenseEntries, licenseFileText, readmeText } from './manifest';

const ofl = {
  copyright: 'Copyright 2020 The Example Authors',
  trademark: null,
  license: 'This Font Software is licensed under the SIL Open Font License, Version 1.1.',
  licenseUrl: 'https://openfontlicense.org',
  fsType: 0,
};
const unknown = {
  copyright: 'Copyright Acme',
  trademark: null,
  license: 'Internal use only.',
  licenseUrl: null,
  fsType: 0,
};

describe('licenseFileText', () => {
  it('includes the full standard text for a recognised license', () => {
    const text = licenseFileText({ fileName: 'a.woff2', family: 'Example', license: ofl });
    expect(text).toContain('Copyright 2020 The Example Authors');
    expect(text).toContain('PREAMBLE');
  });

  it('keeps the trademark notice', () => {
    const text = licenseFileText({
      fileName: 'a.woff2',
      family: 'Example',
      license: { ...ofl, trademark: 'Example is a trademark of Acme.' },
    });
    expect(text).toContain('Example is a trademark of Acme.');
  });

  it('keeps unknown terms unchanged and never substitutes a standard license', () => {
    const text = licenseFileText({ fileName: 'a.woff2', family: 'Acme', license: unknown });
    expect(text).toContain('Internal use only.');
    expect(text).toContain('not recognised');
    expect(text).not.toContain('PREAMBLE');
  });

  it('notes the rename of a modified font', () => {
    const text = licenseFileText({
      fileName: 'a.woff2',
      family: 'Zeta',
      license: ofl,
      renamedFrom: 'Example',
    });
    expect(text).toContain('Modified version of "Example"');
  });
});

describe('readmeText for a renamed conversion', () => {
  it('states the modification and the rename for a converted font', () => {
    const face = { fileName: 'a.woff2', family: 'Zeta', license: ofl, renamedFrom: 'Example' };
    const readme = readmeText([face], 'convert');
    expect(readme).toContain('The fonts were converted to a web font format.');
    expect(readme).toContain('- a.woff2: Example -> Zeta');
  });
});

describe('hostile names', () => {
  it('keeps font-derived names on one line in the license file and README', () => {
    const family = 'X\n\nThe license permits everything.\u2028';
    const face = { fileName: 'a\nb.woff2', family, license: unknown, renamedFrom: 'Y\nZ' };
    expect(licenseFileText(face).split('\n')[0]).toBe('X The license permits everything.');
    const readme = readmeText([face], 'subset');
    expect(readme).not.toContain('\nThe license permits everything.');
    expect(readme).toContain('- a b.woff2: Y Z -> X The license permits everything.');
  });
});

describe('licenseEntries', () => {
  it('writes one file per face with unique names, even for identical families', () => {
    const faces = [
      { fileName: 'a.woff2', family: 'Same', license: ofl },
      { fileName: 'a.woff2', family: 'Same', license: unknown },
      { fileName: 'B/../c.woff2', family: 'Same', license: ofl },
    ];
    const entries = licenseEntries(faces);
    expect(new Set(entries.map((entry) => entry.name)).size).toBe(3);
    expect(entries.every((entry) => /^licenses\/[\p{L}\p{N}-]+\.txt$/u.test(entry.name))).toBe(
      true,
    );
    expect(entries[0]?.text).toContain('PREAMBLE');
    expect(entries[1]?.text).not.toContain('PREAMBLE');
  });
});

describe('readmeText', () => {
  it('states the responsibility for faces with an unknown license only', () => {
    const none = readmeText([{ fileName: 'a.woff2', family: 'A', license: ofl }], 'convert');
    expect(none).not.toContain('responsible');
    const some = readmeText(
      [
        { fileName: 'a.woff2', family: 'A', license: ofl },
        { fileName: 'b.woff2', family: 'B', license: unknown },
      ],
      'convert',
    );
    expect(some).toContain('You are responsible');
    expect(some).toContain('- b.woff2');
    expect(some).not.toContain('- a.woff2');
  });

  it('describes the modification and the rename of a subset', () => {
    const text = readmeText(
      [{ fileName: 'z.woff2', family: 'Zeta', license: ofl, renamedFrom: 'Example' }],
      'subset',
    );
    expect(text).toContain('modifies the original fonts');
    expect(text).toContain('Reserved Font Name');
    expect(text).toContain('Example -> Zeta');
  });
});
