import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, firefox, webkit } from '@playwright/test';
import { FAMILIES, loadCandidates, SCRIPTS, summarize, WORDS } from './system-ui-lib.mjs';

const output = process.argv[2] ?? 'test-results/apple-system-ui';
mkdirSync(output, { recursive: true });

const ENGINES = { webkit, chromium, firefox };
const names = (process.env.PROBE_ENGINES ?? 'webkit,chromium').split(',');
const candidates = loadCandidates(output);

for (const name of names) {
  const browser = await ENGINES[name].launch();
  const report = {
    browser: `${name} ${browser.version()}`,
    candidates: candidates.map(({ label, family, unitsPerEm, space }) => ({
      label,
      family,
      unitsPerEm,
      space,
    })),
  };
  try {
    const page = await browser.newPage();
    await page.setContent('<!doctype html><meta charset="utf-8"><body></body>');
    await page.addScriptTag({
      path: fileURLToPath(new URL('./system-ui-measure.js', import.meta.url)),
    });
    const measured = await page.evaluate(
      ({ families, scripts, words }) => window.measureSystemUi(families, scripts, words),
      { families: FAMILIES, scripts: SCRIPTS, words: WORDS },
    );
    report.families = summarize(name, measured, candidates);
  } finally {
    await browser.close();
  }
  writeFileSync(join(output, `report-${name}.json`), `${JSON.stringify(report, null, 2)}\n`);
}
