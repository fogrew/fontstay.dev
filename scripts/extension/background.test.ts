import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import settings from '../../project.inlang/settings.json';
import { localeScriptPoint } from '../../src/common/i18n/locale-script';

const source = readFileSync(new URL('../../extension/background.js', import.meta.url), 'utf8');

async function click(language: string) {
  const opened: string[] = [];
  const injected: unknown[] = [];
  const self: { fontstaySend?: (tab: object) => Promise<void> } = {};
  const chrome = {
    i18n: { getUILanguage: () => language },
    action: {
      onClicked: { addListener: () => {} },
      setBadgeText: async () => {},
      setTitle: async () => {},
    },
    scripting: {
      executeScript: async (injection: { args?: unknown[] }) => {
        injected.push(...(injection.args ?? []));
        return [{ result: { files: [] } }];
      },
    },
    tabs: {
      create: async ({ url }: { url: string }) => {
        opened.push(url);
        return {};
      },
    },
  };
  new Function('chrome', 'self', source)(chrome, self);
  await self.fontstaySend?.({ id: 1, url: 'https://site.test/' });
  return { locale: new URL(opened[0] ?? '').pathname.split('/')[1], point: injected[0] };
}

describe('extension background', () => {
  it('lists no locale the site lacks', () => {
    const names = new Function('chrome', 'self', `${source}\nreturn Object.keys(LOCALES);`)(
      { action: { onClicked: { addListener: () => {} } } },
      {},
    );
    expect([...names].sort()).toEqual([...settings.locales].sort());
  });

  it.each(settings.locales)('opens %s and collects its script', async (locale) => {
    expect(await click(locale)).toEqual({ locale, point: localeScriptPoint(locale) ?? 0 });
  });

  it('falls back to the base language, then to English', async () => {
    expect(await click('ru-RU')).toEqual({ locale: 'ru', point: 0x430 });
    expect(await click('pt-BR')).toEqual({ locale: 'pt', point: 0 });
    expect(await click('zh-TW')).toEqual({
      locale: 'zh-Hant',
      point: localeScriptPoint('zh-Hant'),
    });
    expect(await click('de')).toEqual({ locale: 'en', point: 0 });
    expect(await click('constructor')).toEqual({ locale: 'en', point: 0 });
  });
});
