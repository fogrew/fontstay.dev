export interface RuntimeFace {
  family: string;
  preferred?: string;
  subfamily: string;
  postscript: string;
  scripts: Record<string, number>;
}

export interface RuntimeFile {
  file: string;
  size: number;
  sha256: string;
  faces: RuntimeFace[];
}

export interface Runtime {
  name: string;
  build: string;
  files: RuntimeFile[];
}

export interface Inventory {
  schema: 1;
  totals: Record<string, number>;
  runtimes: { name: string; build: string; families?: string[]; files: Record<string, string> }[];
  files: Record<string, { file: string; size: number; faces: RuntimeFace[] }>;
}

export interface CoverageEntry {
  id: string;
  family: string;
  aliases: string[];
  os: 'ios';
  scripts: Record<string, number>;
}

export interface CoverageSource {
  kind: 'ios-runtime';
  file: string;
  sha256: string;
  runtimes: string[];
  apple?: 'preinstalled' | 'on-demand' | null;
}

const SELECT_SHARE = 0.5;
const REGULAR = new Set(['Regular', 'Book', 'Roman', 'Text']);
const UNSTYLED = /-Regular$|^[^-]+$/;

// the upright Regular weight: lighter weights also carry the subfamily "Regular" but a styled legacy family or PostScript name
const regularScore = (face: RuntimeFace, name: string) =>
  (REGULAR.has(face.subfamily) ? 4 : 0) +
  (UNSTYLED.test(face.postscript) ? 2 : 0) +
  (face.family === name ? 1 : 0);

export const isHidden = (family: string) => family.startsWith('.');

export const displayFamily = (face: RuntimeFace) => face.preferred || face.family;

export function buildInventory(totals: Record<string, number>, runtimes: Runtime[]): Inventory {
  const files: Inventory['files'] = {};
  const listed: Inventory['runtimes'] = [];
  for (const runtime of runtimes) {
    const byPath: Record<string, string> = {};
    const families = new Set<string>();
    for (const entry of runtime.files) {
      for (const face of entry.faces) {
        if (!isHidden(displayFamily(face))) families.add(displayFamily(face));
      }
      const faces = entry.faces.filter((face) => Object.keys(face.scripts).length > 0);
      if (faces.length === 0) continue;
      byPath[entry.file] = entry.sha256;
      files[entry.sha256] ??= { file: entry.file, size: entry.size, faces };
    }
    listed.push({
      name: runtime.name,
      build: runtime.build,
      families: [...families].sort(),
      files: byPath,
    });
  }
  return { schema: 1, totals, runtimes: listed, files };
}

export function mergeInventories(parts: readonly Inventory[]): Inventory {
  const merged: Inventory = { schema: 1, totals: {}, runtimes: [], files: {} };
  for (const part of parts) {
    merged.totals = { ...merged.totals, ...part.totals };
    Object.assign(merged.files, part.files);
    for (const runtime of part.runtimes) {
      if (!merged.runtimes.some((known) => known.build === runtime.build)) {
        merged.runtimes.push(runtime);
      }
    }
  }
  merged.runtimes.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
  return merged;
}

const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

// one entry per visible family: the Regular face, counted as the minimum over the runtimes that ship it
export function coverageEntries(
  inventory: Inventory,
  stackScripts: readonly string[],
  skipScripts: ReadonlySet<string>,
): { entries: CoverageEntry[]; sources: Record<string, CoverageSource>; unstable: string[] } {
  const families = new Map<
    string,
    {
      aliases: Set<string>;
      perRuntime: Map<string, { scripts: Record<string, number>; sha256: string; file: string }>;
    }
  >();
  for (const runtime of inventory.runtimes) {
    const chosen = new Map<string, { face: RuntimeFace; sha256: string; file: string }>();
    for (const [file, sha256] of Object.entries(runtime.files)) {
      for (const face of inventory.files[sha256]?.faces ?? []) {
        const name = displayFamily(face);
        if (isHidden(name)) continue;
        const known = chosen.get(name);
        if (!known || regularScore(face, name) > regularScore(known.face, name)) {
          chosen.set(name, { face, sha256, file });
        }
      }
    }
    for (const [name, { face, sha256, file }] of chosen) {
      const group = families.get(name) ?? { aliases: new Set(), perRuntime: new Map() };
      if (face.family !== name) group.aliases.add(face.family);
      group.perRuntime.set(runtime.name, { scripts: face.scripts, sha256, file });
      families.set(name, group);
    }
  }

  const entries: CoverageEntry[] = [];
  const sources: Record<string, CoverageSource> = {};
  const unstable: string[] = [];
  for (const [name, group] of [...families].sort(([a], [b]) => a.localeCompare(b))) {
    const runs = [...group.perRuntime.entries()];
    const scripts: Record<string, number> = {};
    let selected = false;
    for (const script of stackScripts) {
      const counts = runs.map(([, run]) => run.scripts[script] ?? 0);
      const least = Math.min(...counts);
      if (Math.max(...counts) !== least) unstable.push(`${name}: ${script} ${counts.join('/')}`);
      if (least > 0) scripts[script] = least;
      const total = inventory.totals[script] ?? 0;
      if (!skipScripts.has(script) && total > 0 && least / total >= SELECT_SHARE) selected = true;
    }
    if (!selected) continue;
    const id = `ios-${slug(name)}`;
    const newest = runs.at(-1)?.[1];
    if (!newest) continue;
    entries.push({ id, family: name, aliases: [...group.aliases].sort(), os: 'ios', scripts });
    sources[id] = {
      kind: 'ios-runtime',
      file: newest.file,
      sha256: newest.sha256,
      runtimes: runs.map(([runtime]) => runtime),
    };
  }
  return { entries, sources, unstable };
}

export interface ReleaseFamilies {
  every: Set<string>;
  some: Set<string>;
}

const squash = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '');

// squashed family names that every, and that at least one, measured runtime of an iOS major version ships
export function runtimeFamiliesByMajor(inventory: Inventory): Map<string, ReleaseFamilies> {
  const runs = new Map<string, Set<string>[]>();
  for (const runtime of inventory.runtimes) {
    const major = /^iOS (\d+)/.exec(runtime.name)?.[1];
    if (!major) continue;
    if (!runtime.families?.length) throw new Error(`${runtime.name}: no family list`);
    runs.set(major, [...(runs.get(major) ?? []), new Set(runtime.families.map(squash))]);
  }
  const result = new Map<string, ReleaseFamilies>();
  for (const [major, sets] of runs) {
    const [first = new Set<string>(), ...rest] = sets;
    result.set(major, {
      every: new Set([...first].filter((name) => rest.every((run) => run.has(name)))),
      some: new Set(sets.flatMap((run) => [...run])),
    });
  }
  return result;
}

// preinstalled now and shipped by every runtime, or downloadable now and shipped by none
export function iosReleaseStatus(
  current: 'preinstalled' | 'on-demand' | null,
  family: string,
  release: ReleaseFamilies,
): 'preinstalled' | 'on-demand' | null {
  const name = squash(family);
  if (current === 'preinstalled' && release.every.has(name)) return 'preinstalled';
  if (current === 'on-demand' && !release.some.has(name)) return 'on-demand';
  return null;
}
