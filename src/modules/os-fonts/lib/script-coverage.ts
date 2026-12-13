import raw from '../data/script-coverage.json';
import type { OsId } from './model';

export interface ScriptCoverageEntry {
  id: string;
  family: string;
  aliases: string[];
  os?: OsId;
  scripts: Record<string, number>;
}

const data = raw as { totals: Record<string, number>; fonts: ScriptCoverageEntry[] };

export const scriptCoverageEntries = data.fonts;

export function scriptShare(entry: ScriptCoverageEntry, script: string): number {
  const total = data.totals[script];
  return total ? (entry.scripts[script] ?? 0) / total : 0;
}

let byName: Map<string, ScriptCoverageEntry> | undefined;

const keyOf = (name: string, os?: OsId) => `${os ?? ''}:${name}`;

// an entry measured on one system wins there; other systems use the system-independent entry
export function scriptCoverage(font: string, os?: OsId): ScriptCoverageEntry | undefined {
  if (!byName) {
    byName = new Map();
    for (const entry of scriptCoverageEntries) {
      for (const name of [entry.family, ...entry.aliases]) byName.set(keyOf(name, entry.os), entry);
    }
  }
  return (os && byName.get(keyOf(font, os))) || byName.get(keyOf(font));
}
