import type { ComponentProps } from 'preact';
import { lazyPanel } from '@/common/ui';
import type { CoverageMap } from './CoverageMap';
import type { ExportPanel } from './ExportPanel';
import type { FontKitPanel } from './FontKitPanel';

export const LazyCoverageMap = lazyPanel<ComponentProps<typeof CoverageMap>>(() =>
  import('./CoverageMap').then((module) => module.CoverageMap),
);
export const LazyExportPanel = lazyPanel<ComponentProps<typeof ExportPanel>>(() =>
  import('./ExportPanel').then((module) => module.ExportPanel),
);
export const LazyFontKitPanel = lazyPanel<ComponentProps<typeof FontKitPanel>>(() =>
  import('./FontKitPanel').then((module) => module.FontKitPanel),
);
