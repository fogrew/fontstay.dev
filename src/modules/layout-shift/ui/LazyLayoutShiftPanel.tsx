import type { ComponentProps } from 'preact';
import { lazyPanel } from '@/common/ui';
import type { LayoutShiftPanel } from './LayoutShiftPanel';

export const LazyLayoutShiftPanel = lazyPanel<ComponentProps<typeof LayoutShiftPanel>>(() =>
  import('./LayoutShiftPanel').then((module) => module.LayoutShiftPanel),
);
