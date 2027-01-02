import { describe, expect, it } from 'vitest';
import { catalogs } from './catalog';
import { messagesFor } from './messages';
import { locales } from './paraglide/runtime.js';

describe('messagesFor', () => {
  it('fills the placeholders of the locale catalog', () => {
    expect(messagesFor('en').audience_data_date({ date: '1 May' })).toBe(
      'Browser data up to 1 May',
    );
    expect(messagesFor('ru').dock_next({ label: 'X' })).toBe('Далее: X');
  });

  it('keeps a placeholder that has no value', () => {
    expect(messagesFor('en').audience_data_date({} as { date: string })).toBe(
      'Browser data up to {date}',
    );
  });

  it('keeps both service tokens in every locale of the input hint', () => {
    for (const locale of locales) {
      const hint = messagesFor(locale).input_hint_link({
        google: '{google}',
        fontsource: '{fontsource}',
      });
      expect(hint).toContain('{google}');
      expect(hint).toContain('{fontsource}');
    }
  });

  it('keeps the placeholders of the family picker row labels in every locale', () => {
    for (const locale of locales) {
      const t = messagesFor(locale);
      expect(t.source_license({ license: 'L' })).toContain('L');
      const open = t.source_open({ name: 'N', service: 'S' });
      expect(open).toContain('N');
      expect(open).toContain('S');
    }
  });

  it.each([
    ['report_loading_swap', ['font-display: swap']],
    ['cli_opt_systems', ['windows', 'macos', 'ios', 'android', 'linux', 'chromeos']],
    ['cli_opt_format', ['css']],
    ['cli_opt_kind', ['sans-serif', 'monospace', 'cursive']],
    ['cli_library_text', ['fitFiles', 'FitRunError', 'invalid-audience', 'no-systems', 'no-fit']],
    ['cli_library_text', ['FontParseError', 'invalid-font', 'index.d.ts']],
    ['mcp_options_text', ['analyze_font', 'audit_font_faces', 'unicode_range']],
    ['mcp_sample_text', ['get_css', 'tests/fixtures/fonts/FiraSans-Regular.ttf']],
    ['mcp_prompt_1', ['fonts/Inter.woff2']],
    ['mcp_prompt_2', ['fonts/Inter.woff2', 'src/styles/fonts.css']],
    ['cli_install_text', ['Node.js', '24.21']],
    ['wordpress_note', ['theme.json', 'local()', '@font-face']],
    ['stack_note', [':lang()', 'font-family']],
  ] as const)('keeps the code literals of %s in every locale', (key, literals) => {
    for (const locale of locales) {
      for (const literal of literals) {
        expect(catalogs[locale][key], locale).toContain(literal);
      }
    }
  });

  it('throws for a key that does not exist', () => {
    const messages = messagesFor('en') as unknown as Record<string, () => string>;
    expect(() => messages.no_such_key?.()).toThrow('Unknown message key');
  });
});
