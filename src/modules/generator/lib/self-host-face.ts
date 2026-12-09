import type { SelfHostFont } from '@/modules/export';
import { parseStyle } from '@/modules/font-sources';

interface SelfHostFaceInput {
  family: string;
  fileName: string;
  origin?: { family: string; style: string } | undefined;
  bold: boolean;
  italic: boolean;
}

export function selfHostFace(input: SelfHostFaceInput): SelfHostFont {
  const originStyle = input.origin ? parseStyle(input.origin.style) : null;
  return {
    family: input.family,
    fileName: input.fileName,
    weight: originStyle?.weight ?? (input.bold ? 700 : 400),
    style: (originStyle?.italic ?? input.italic) ? 'italic' : 'normal',
  };
}
