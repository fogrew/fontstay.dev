import type { CodeLanguage } from '@/common/ui';
import { buildExport, type ExportFormat, type ExportInput } from '@/modules/export';

export type ExportChoice = ExportFormat | 'report';
export interface ExportFile {
  text: string;
  fileName: string;
  language: CodeLanguage;
}

export function effectiveFormat(chosen: ExportChoice, multi: boolean): ExportChoice {
  return multi && chosen === 'report' ? 'css' : chosen;
}

export function exportFileFor(
  format: ExportChoice,
  input: ExportInput,
  report: () => string,
): ExportFile {
  return format === 'report'
    ? { text: report(), fileName: 'impact-report.md', language: 'markdown' }
    : buildExport(format, input);
}
