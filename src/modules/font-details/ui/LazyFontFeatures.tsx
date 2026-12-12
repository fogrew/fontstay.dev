import { lazyPanel } from '@/common/ui';
import type { FontFeatureControlsProps } from './FontFeatureControls';

export const LazyFontFeatures = lazyPanel<FontFeatureControlsProps>(() =>
  import('./FontFeatureControls').then((module) => module.FontFeatureControls),
);
