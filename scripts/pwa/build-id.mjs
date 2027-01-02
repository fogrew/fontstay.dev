import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const HASHED_NOT_PRECACHED = ['_headers'];

export function buildId(dist, entries) {
  const hash = createHash('sha256');
  for (const path of entries) {
    hash.update(path);
    hash.update(readFileSync(join(dist, path)));
  }
  for (const path of HASHED_NOT_PRECACHED) {
    if (!existsSync(join(dist, path))) continue;
    hash.update(path);
    hash.update(readFileSync(join(dist, path)));
  }
  return hash.digest('hex').slice(0, 16);
}
