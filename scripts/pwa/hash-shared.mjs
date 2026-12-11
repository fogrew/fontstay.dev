import { createHash } from 'node:crypto';
import {
  existsSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, extname, join } from 'node:path';

export const SHARED_FILES = [
  'appearance-init.js',
  'dock-restore.js',
  'layout-restore.js',
  'specimens/fonts.css',
];

function htmlFiles(dir) {
  const files = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) files.push(...htmlFiles(full));
    else if (name.endsWith('.html')) files.push(full);
  }
  return files;
}

export function hashShared(dist, files = SHARED_FILES) {
  const pages = htmlFiles(dist).map((file) => [file, readFileSync(file, 'utf8')]);
  /** @type {Record<string, string>} */
  const renamed = {};
  for (const path of files) {
    const source = join(dist, path);
    if (!existsSync(source)) throw new Error(`shared file missing from the build: ${path}`);
    const hash = createHash('sha256').update(readFileSync(source)).digest('hex').slice(0, 10);
    const ext = extname(path);
    const hashed = `${path.slice(0, -ext.length)}.${hash}${ext}`;
    let references = 0;
    for (const page of pages) {
      const parts = page[1].split(`"/${path}"`);
      references += parts.length - 1;
      page[1] = parts.join(`"/${hashed}"`);
    }
    if (references === 0) throw new Error(`no page references the shared file: ${path}`);
    if (pages.some(([, html]) => html.includes(`/${path}`)))
      throw new Error(`unrewritten reference to the shared file: ${path}`);
    renameSync(source, join(dirname(source), hashed.slice(hashed.lastIndexOf('/') + 1)));
    renamed[path] = hashed;
  }
  for (const [file, html] of pages) writeFileSync(file, html);
  return renamed;
}
