import { describe, expect, it } from 'vitest';
import { stripCssComments } from './css-comments';

describe('stripCssComments', () => {
  it('removes comments and keeps the rest', () => {
    expect(stripCssComments('a /* x */ b')).toBe('a  b');
  });

  it('keeps a comment opener inside a string or an unquoted url', () => {
    const css = '.a{content:"/*"} @font-face{src:url(/*.woff2)}';
    expect(stripCssComments(css)).toBe(css);
  });

  it('drops an unterminated comment to the end', () => {
    expect(stripCssComments('a /* b')).toBe('a ');
  });
});
