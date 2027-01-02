import { lazyPanel } from '@/common/ui';
import type { FontDetailsGroupsProps } from './FontDetailsGroups';

export const LazyFontDetails = lazyPanel<FontDetailsGroupsProps>(() =>
  import('./FontDetailsGroups').then((module) => module.FontDetailsGroups),
);
