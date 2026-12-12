import { describe, expect, it } from 'vitest';
import { osFontsDataset } from '@/modules/os-fonts';
import {
  audienceCoverage,
  CATALOG_SYSTEMS,
  type CatalogCell,
  type CatalogRow,
  catalogRows,
  groupRows,
  sortRows,
} from './catalog';

describe('catalogRows', () => {
  const rows = catalogRows(osFontsDataset);

  it('has a cell for every system of every dataset font', () => {
    expect(rows).toHaveLength(osFontsDataset.fonts.length);
    for (const row of rows) {
      for (const os of CATALOG_SYSTEMS) expect(row.cells[os]).toBeDefined();
    }
  });

  it('reflects known availability', () => {
    const arial = rows.find((row) => row.id === 'arial');
    expect(arial?.cells.windows.level).toBe('preinstalled');
    expect(arial?.cells.android.level).toBe('unknown');
  });
});

describe('audienceCoverage', () => {
  const rows = catalogRows(osFontsDataset);
  const arial = rows.find((row) => row.id === 'arial');
  const roboto = rows.find((row) => row.id === 'roboto');

  it('weights the systems by their audience share', () => {
    if (!arial || !roboto) throw new Error('missing fonts');
    expect(audienceCoverage(arial, { windows: 100 })).toBe(100);
    expect(audienceCoverage(arial, { android: 100 })).toBe(0);
    expect(audienceCoverage(roboto, { android: 50, windows: 50 })).toBeGreaterThan(40);
  });

  it('is zero without any audience', () => {
    if (!arial) throw new Error('missing font');
    expect(audienceCoverage(arial, {})).toBe(0);
  });
});

describe('sortRows', () => {
  const rows = catalogRows(osFontsDataset);

  it('sorts by name in both directions', () => {
    const up = sortRows(rows, 'family', false, {}).map((row) => row.family);
    const down = sortRows(rows, 'family', true, {}).map((row) => row.family);
    expect(up).toEqual([...up].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())));
    expect(down).toEqual([...up].reverse());
  });

  it('puts the fonts with the best availability on a system first', () => {
    const [first] = sortRows(rows, 'windows', true, {});
    expect(first?.cells.windows.level).toBe('preinstalled');
  });

  it('sorts by the audience coverage', () => {
    const sorted = sortRows(rows, 'coverage', true, { windows: 100 });
    expect(audienceCoverage(sorted[0] as (typeof rows)[number], { windows: 100 })).toBe(100);
  });
});

describe('groupRows', () => {
  const rows = catalogRows(osFontsDataset);

  it('keeps one ungrouped list for none', () => {
    expect(groupRows(rows, 'none')).toEqual([{ key: '', rows }]);
  });

  it('groups by type without losing or duplicating a row', () => {
    const groups = groupRows(rows, 'type');
    expect(groups.flatMap((group) => group.rows)).toHaveLength(rows.length);
    for (const group of groups) {
      expect(group.rows.every((row) => row.category === group.key)).toBe(true);
    }
  });

  it('puts a font preinstalled on several systems into each of their groups', () => {
    const groups = groupRows(rows, 'os');
    const arial = rows.find((row) => row.id === 'arial');
    if (!arial) throw new Error('missing font');
    const containing = groups.filter((group) => group.rows.includes(arial)).map((g) => g.key);
    const shipped = CATALOG_SYSTEMS.filter((os) =>
      ['preinstalled', 'partial'].includes(arial.cells[os].level),
    );
    expect(shipped.length).toBeGreaterThan(1);
    expect(containing).toEqual(shipped);
  });

  it('lists only fonts that ship with the system in its group', () => {
    for (const group of groupRows(rows, 'os')) {
      if (group.key === 'other') continue;
      const os = group.key as (typeof CATALOG_SYSTEMS)[number];
      expect(group.rows.every((row) => row.cells[os].level !== 'on-demand')).toBe(true);
      expect(group.rows.every((row) => row.cells[os].level !== 'unknown')).toBe(true);
    }
  });

  it('collects fonts that ship nowhere into the last group and drops empty groups', () => {
    const groups = groupRows(rows.slice(0, 0), 'os');
    expect(groups).toEqual([]);
    const cell: CatalogCell = { level: 'on-demand', present: [], missing: [] };
    const lonely: CatalogRow = {
      id: 'lonely',
      family: 'Lonely',
      category: 'serif',
      cells: { windows: cell, macos: cell, linux: cell, chromeos: cell, android: cell, ios: cell },
    };
    expect(groupRows([lonely], 'os')).toEqual([{ key: 'other', rows: [lonely] }]);
  });

  it('counts only the rows it is given', () => {
    const windowsOnly = rows.filter((row) => row.cells.windows.level === 'preinstalled');
    const total = groupRows(windowsOnly, 'os').find((group) => group.key === 'windows');
    expect(total?.rows).toHaveLength(windowsOnly.length);
  });
});
