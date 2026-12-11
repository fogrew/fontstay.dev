import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { hashShared } from './hash-shared.mjs';

let dir = '';

function dist(css: string) {
  dir = mkdtempSync(join(tmpdir(), 'ff-hash-'));
  mkdirSync(join(dir, 'en'));
  mkdirSync(join(dir, 'specimens'));
  writeFileSync(join(dir, 'init.js'), 'init()');
  writeFileSync(join(dir, 'specimens', 'fonts.css'), css);
  writeFileSync(
    join(dir, 'en', 'index.html'),
    '<script src="/init.js"></script><link href="/specimens/fonts.css">',
  );
  return dir;
}

afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('hashShared', () => {
  const files = ['init.js', 'specimens/fonts.css'];

  it('renames the files and rewrites the page references', () => {
    const root = dist('a{}');
    const renamed = hashShared(root, files);
    expect(renamed['init.js']).toMatch(/^init\.[0-9a-f]{10}\.js$/);
    expect(renamed['specimens/fonts.css']).toMatch(/^specimens\/fonts\.[0-9a-f]{10}\.css$/);
    expect(readdirSync(root).sort()).toEqual(['en', renamed['init.js'], 'specimens']);
    const html = readFileSync(join(root, 'en', 'index.html'), 'utf8');
    expect(html).toContain(`"/${renamed['init.js']}"`);
    expect(html).toContain(`"/${renamed['specimens/fonts.css']}"`);
  });

  it('gives changed content a new name', () => {
    const first = hashShared(dist('a{}'), files);
    rmSync(dir, { recursive: true, force: true });
    const second = hashShared(dist('b{}'), files);
    expect(second['specimens/fonts.css']).not.toBe(first['specimens/fonts.css']);
    expect(second['init.js']).toBe(first['init.js']);
  });

  it('fails when a reference is in a form the rewrite does not match', () => {
    const root = dist('a{}');
    writeFileSync(
      join(root, 'en', 'index.html'),
      '<script src="/init.js"></script>' + "<link href='/init.js'>",
    );
    expect(() => hashShared(root, files)).toThrow(/unrewritten/);
  });

  it('fails when a page does not reference the file', () => {
    const root = dist('a{}');
    writeFileSync(join(root, 'en', 'index.html'), '<html></html>');
    expect(() => hashShared(root, files)).toThrow(/no page references/);
  });
});
