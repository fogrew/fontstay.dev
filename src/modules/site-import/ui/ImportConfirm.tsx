import { type Locale, localeScriptName, localeScriptPoint, messagesFor } from '@/common/i18n';
import { hasSlices } from '@/common/lib';
import { Button } from '@/common/ui';
import {
  MAX_FACES,
  MAX_FILES,
  MAX_RANGE,
  MAX_RULES,
  type SiteImport,
} from '@/modules/import-receiver';
import { includesScript, MAX_IMPORT_DEPTH, MAX_SHEETS } from '../lib/scan';
import { SplitWarnings } from './SplitWarnings';

const hostOf = (url: string | undefined) => {
  try {
    return new URL(url ?? '').hostname;
  } catch {
    return '';
  }
};

export function ImportConfirm({
  locale,
  value,
  onAccept,
  onDiscard,
}: {
  locale: Locale;
  value: SiteImport;
  onAccept: () => void;
  onDiscard: () => void;
}) {
  const t = messagesFor(locale);
  const title = t.import_confirm_title({ origin: value.origin });
  const point = localeScriptPoint(locale);
  const missing = value.faces.filter((face) => face.url).slice(0, 12);
  const urls = new Set(value.faces.flatMap((face) => face.url ?? []));
  const notDownloaded = value.files.length > 0 ? urls.size - value.files.length : 0;
  const limits = value.limits ?? [];
  return (
    <section class="ff-site-import__confirm" aria-label={title}>
      <h3 class="ff-heading ff-site-import__line">{title}</h3>
      <p class="ff-site-import__line">
        {t.import_confirm_summary({
          files: value.files.length,
          faces: value.faces.length,
        })}
      </p>
      {value.truncated && (
        <p class="ff-muted ff-site-import__line">{t.import_stylesheet_incomplete()}</p>
      )}
      {notDownloaded > 0 && (
        <p class="ff-muted ff-site-import__line">
          {t.limit_files({ missing: notDownloaded, total: urls.size, limit: MAX_FILES })}
        </p>
      )}
      {limits.includes('sheets') && (
        <p class="ff-muted ff-site-import__line">
          {t.import_limit_sheets({ sheets: MAX_SHEETS, depth: MAX_IMPORT_DEPTH })}
        </p>
      )}
      {limits.includes('faces') && (
        <p class="ff-muted ff-site-import__line">{t.limit_faces({ limit: MAX_FACES })}</p>
      )}
      {limits.includes('rules') && (
        <p class="ff-muted ff-site-import__line">
          {t.import_limit_rules({ limit: MAX_RULES, chars: MAX_RANGE })}
        </p>
      )}
      {value.blocks.length > 0 && (
        <p class="ff-muted ff-site-import__line">
          {t.import_confirm_elements({ count: value.blocks.length })}
        </p>
      )}
      {includesScript(value, point) && (
        <p class="ff-muted ff-site-import__line">
          {Array.isArray(point) && hasSlices(value.rules ?? [])
            ? t.source_script_slice({ script: localeScriptName(locale) })
            : t.import_script_included({ script: localeScriptName(locale) })}
        </p>
      )}
      <SplitWarnings locale={locale} rules={value.rules ?? []} />
      <p class={`ff-site-import__line ${value.verified ? 'ff-muted' : 'ff-error'}`}>
        {value.verified ? t.import_verified() : t.import_unverified()}
      </p>
      {value.files.length === 0 && missing.length > 0 && (
        <>
          <p class="ff-muted ff-site-import__line">{t.import_faces_missing()}</p>
          <ul class="ff-generator__list">
            {missing.map((face) => (
              <li
                class="ff-generator__item"
                key={`${face.family}-${face.weight}-${face.style}-${face.url}`}
              >
                {face.family} {face.weight} {face.style}{' '}
                <a class="ff-link" href={face.url ?? ''} rel="noopener noreferrer" target="_blank">
                  {t.cssimport_download()} ({hostOf(face.url)})
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
      <p class="ff-site-import__actions ff-site-import__line">
        <Button variant="primary" onClick={onAccept}>
          {t.import_accept()}
        </Button>
        <Button variant="secondary" onClick={onDiscard}>
          {t.import_discard()}
        </Button>
      </p>
    </section>
  );
}
