import type { ComponentProps } from 'preact';
import { lazyPanel } from '@/common/ui';
import type { ImportConfirm } from './ImportConfirm';

export const LazyImportConfirm = lazyPanel<ComponentProps<typeof ImportConfirm>>(() =>
  import('./ImportConfirm').then((module) => module.ImportConfirm),
);
