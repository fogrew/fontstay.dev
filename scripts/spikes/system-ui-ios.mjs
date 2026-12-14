import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FAMILIES, loadCandidates, SCRIPTS, summarize, WORDS } from './system-ui-lib.mjs';

const output = process.argv[2] ?? 'test-results/system-ui-ios';
mkdirSync(output, { recursive: true });

const PORT = 8765;
const TIMEOUT_MS = 180_000;
const simctl = (...args) =>
  execFileSync('xcrun', ['simctl', ...args], { encoding: 'utf8', maxBuffer: 64 << 20 }).trim();

const measureScript = readFileSync(
  fileURLToPath(new URL('./system-ui-measure.js', import.meta.url)),
  'utf8',
);
const config = JSON.stringify({ families: FAMILIES, scripts: SCRIPTS, words: WORDS });
const page = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body><p>probe</p><script src="/measure.js"></script><script>
(async () => {
  const config = ${config};
  await document.fonts.ready;
  const measured = window.measureSystemUi(config.families, config.scripts, config.words);
  await fetch('/result', {
    method: 'POST',
    body: JSON.stringify({ userAgent: navigator.userAgent, measured }),
  });
  document.body.textContent = 'done';
})();
</script>`;

let resolveResult;
let rejectResult;
const result = new Promise((resolve, reject) => {
  resolveResult = resolve;
  rejectResult = reject;
});
const server = createServer((request, response) => {
  if (request.method === 'POST' && request.url === '/result') {
    const chunks = [];
    request.on('data', (chunk) => chunks.push(chunk));
    request.on('end', () => {
      response.end('ok');
      try {
        resolveResult(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (error) {
        rejectResult(error);
      }
    });
    return;
  }
  const script = request.url === '/measure.js';
  response.setHeader('content-type', script ? 'text/javascript' : 'text/html; charset=utf-8');
  response.end(script ? measureScript : page);
});
await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve));

const runtimes = JSON.parse(simctl('list', 'runtimes', '-j', 'available')).runtimes.filter(
  (runtime) => runtime.platform === 'iOS' && runtime.isAvailable,
);
const runtime = runtimes.at(-1);
if (!runtime) throw new Error('no iOS Simulator runtime');
const deviceType = runtime.supportedDeviceTypes
  .filter((type) => type.name.startsWith('iPhone') && type.productFamily === 'iPhone')
  .at(-1);
if (!deviceType) throw new Error('no iPhone device type for the runtime');
console.log(`runtime ${runtime.name} (${runtime.identifier}), device ${deviceType.name}`);

const udid = simctl('create', 'system-ui-probe', deviceType.identifier, runtime.identifier);
let timer;
try {
  simctl('boot', udid);
  simctl('bootstatus', udid, '-b');
  for (let attempt = 1; ; attempt++) {
    try {
      simctl('openurl', udid, `http://127.0.0.1:${PORT}/`);
      break;
    } catch (error) {
      if (attempt === 5) throw error;
      console.log(`openurl attempt ${attempt} failed, retrying`);
      await new Promise((resolve) => setTimeout(resolve, 15_000));
    }
  }
  const received = await Promise.race([
    result,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Safari did not report in time')), TIMEOUT_MS);
    }),
  ]);
  try {
    simctl('io', udid, 'screenshot', join(output, 'safari.png'));
  } catch {}
  const candidates = loadCandidates(output);
  const report = {
    browser: `ios safari (${runtime.name})`,
    userAgent: received.userAgent,
    candidates: candidates.map(({ label, family, unitsPerEm, space }) => ({
      label,
      family,
      unitsPerEm,
      space,
    })),
    families: summarize('ios-safari', received.measured, candidates),
  };
  writeFileSync(join(output, 'report-ios-safari.json'), `${JSON.stringify(report, null, 2)}\n`);
} finally {
  clearTimeout(timer);
  server.close();
  try {
    simctl('shutdown', udid);
  } catch {}
  simctl('delete', udid);
}
