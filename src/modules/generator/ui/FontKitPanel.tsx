import { useEffect, useRef, useState } from 'preact/hooks';
import { type Locale, messagesFor } from '@/common/i18n';
import { Collapsible, LiveRegion, Select } from '@/common/ui';
import { type CodePointRange, parseUnicodeRange, SUBSETS } from '@/modules/fallback-fit';
import {
  FONT_DISPLAY_VALUES,
  type FontDisplay,
  type KitFaceResult,
  type KitFormat,
  type KitOperation,
  type KitResult,
  type KitRunner,
  loadKitArchive,
  loadKitRunner,
  MAX_KIT_FACES,
  MAX_KIT_RANGES,
  MAX_KIT_SOURCE_BYTES,
} from '@/modules/font-kit';
import type { LicenseInput } from '@/modules/font-license';

export interface KitSource {
  id: number;
  fileName: string;
  bytes: ArrayBuffer;
  license: LicenseInput;
}

type SubsetKey = 'latin' | 'latin-ext' | 'vietnamese' | 'cyrillic' | 'greek';

const SUBSET_GROUPS: Record<SubsetKey, readonly (keyof typeof SUBSETS)[]> = {
  latin: ['latin'],
  'latin-ext': ['latin-ext'],
  vietnamese: ['vietnamese'],
  cyrillic: ['cyrillic', 'cyrillic-ext'],
  greek: ['greek', 'greek-ext'],
};
const SUBSET_KEYS = Object.keys(SUBSET_GROUPS) as SubsetKey[];
const MAX_CUSTOM_LENGTH = 4096;

export function subsetRanges(selected: readonly SubsetKey[], custom: string): CodePointRange[] {
  const parts: string[] = selected.flatMap((key) =>
    SUBSET_GROUPS[key].map((name) => SUBSETS[name]),
  );
  if (custom.trim()) parts.push(custom);
  if (parts.length === 0) return [];
  if (custom.split(',').length > MAX_KIT_RANGES) throw new RangeError('too-many-ranges');
  return parseUnicodeRange(parts.join(', '));
}

const formatBytes = (locale: Locale, bytes: number) =>
  bytes < 1024
    ? new Intl.NumberFormat(locale, { style: 'unit', unit: 'byte' }).format(bytes)
    : new Intl.NumberFormat(locale, {
        style: 'unit',
        unit: 'kilobyte',
        maximumFractionDigits: bytes < 10240 ? 1 : 0,
      }).format(bytes / 1024);

type Status =
  | { kind: 'idle' }
  | { kind: 'working' }
  | { kind: 'error'; code: string; reason: string | null; fileName?: string }
  | { kind: 'done'; from: number; to: number; unknownLicense: boolean };

function download(bytes: Uint8Array) {
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/zip' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'font-kit.zip';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function FontKitPanel({ locale, sources }: { locale: Locale; sources: KitSource[] }) {
  const t = messagesFor(locale);
  const [operation, setOperation] = useState<KitOperation>('convert');
  const [format, setFormat] = useState<KitFormat>('woff2');
  const [subsets, setSubsets] = useState<SubsetKey[]>(['latin']);
  const [custom, setCustom] = useState('');
  const [newFamily, setNewFamily] = useState('');
  const [fontDisplay, setFontDisplay] = useState<FontDisplay>('swap');
  const [inline, setInline] = useState(false);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const runner = useRef<KitRunner | undefined>(undefined);
  const cancelled = useRef(false);

  const [renameKnown, setRenameKnown] = useState(false);
  const [renameShown, setRenameShown] = useState(false);
  const sourceKey = sources.map((source) => source.id).join(',');
  const renameFailed =
    status.kind === 'error' &&
    (status.code === 'rename-required' || status.code === 'rename-invalid');
  const renameRequired = renameKnown || renameShown;
  useEffect(() => {
    if (renameFailed) setRenameShown(true);
  }, [renameFailed]);
  useEffect(() => {
    setRenameShown(false);
  }, [sourceKey]);
  useEffect(() => {
    setStatus((current) => (current.kind === 'working' ? current : { kind: 'idle' }));
  }, [operation, format, subsets, custom, newFamily, fontDisplay, inline, sourceKey]);

  useEffect(() => {
    if (!open) return;
    let current = true;
    import('@/modules/font-license').then(({ analyzeLicense }) => {
      if (current)
        setRenameKnown(sources.some((source) => analyzeLicense(source.license).renameRequired));
    });
    return () => {
      current = false;
    };
  }, [open, sourceKey]);

  useEffect(
    () => () => {
      cancelled.current = true;
      runner.current?.dispose();
    },
    [],
  );

  const names = new Intl.DisplayNames(locale, { type: 'script' });
  const language = new Intl.DisplayNames(locale, { type: 'language' });
  const subsetLabel = (key: SubsetKey) => {
    if (key === 'latin') return names.of('Latn') ?? key;
    if (key === 'latin-ext') return t.kit_extended({ name: names.of('Latn') ?? key });
    if (key === 'vietnamese') return language.of('vi') ?? key;
    return names.of(key === 'cyrillic' ? 'Cyrl' : 'Grek') ?? key;
  };

  const tooMany = sources.length > MAX_KIT_FACES;
  const totalBytes = sources.reduce((sum, source) => sum + source.bytes.byteLength, 0);
  const tooLarge = totalBytes > MAX_KIT_SOURCE_BYTES;
  const working = status.kind === 'working';

  const errorText = (code: string, reason: string | null) => {
    if (reason === 'restricted') return t.kit_error_restricted();
    if (reason === 'bitmap-only') return t.kit_error_bitmap_only();
    if (reason === 'no-subsetting') return t.kit_error_no_subsetting();
    switch (code) {
      case 'rename-required':
        return t.kit_error_rename_required();
      case 'rename-invalid':
        return t.kit_error_rename_invalid();
      case 'too-large':
      case 'too-complex':
        return t.kit_error_too_large();
      case 'invalid-ranges':
        return t.kit_error_ranges();
      case 'empty-subset':
        return t.kit_error_empty();
      default:
        return t.kit_error_generic();
    }
  };

  const build = async () => {
    cancelled.current = false;
    setStatus({ kind: 'working' });
    let ranges: CodePointRange[] | undefined;
    if (operation === 'subset') {
      try {
        ranges = subsetRanges(subsets, custom);
      } catch {
        setStatus({ kind: 'error', code: 'invalid-ranges', reason: null });
        return;
      }
      if (ranges.length === 0) {
        setStatus({ kind: 'error', code: 'invalid-ranges', reason: null });
        return;
      }
    }
    try {
      const [{ createKitRunner }, { buildKitArchive }] = await Promise.all([
        loadKitRunner(),
        loadKitArchive(),
      ]);
      if (cancelled.current) return;
      runner.current?.dispose();
      const active = createKitRunner();
      runner.current = active;
      const results: KitFaceResult[] = [];
      for (const source of sources) {
        const outcome: KitResult = await active.run({
          fileName: source.fileName,
          bytes: new Uint8Array(source.bytes),
          operation,
          format,
          ...(ranges ? { ranges } : {}),
          ...(renameRequired && newFamily.trim() ? { newFamily: newFamily.trim() } : {}),
        });
        if (cancelled.current) return;
        if (!outcome.ok) {
          setStatus({
            kind: 'error',
            code: outcome.error.code,
            reason: outcome.error.reason,
            fileName: source.fileName,
          });
          return;
        }
        results.push(outcome.result);
      }
      download(buildKitArchive(results, { operation, fontDisplay, inlineBase64: inline }));
      setStatus({
        kind: 'done',
        from: results.reduce((sum, face) => sum + face.sourceBytes, 0),
        to: results.reduce((sum, face) => sum + face.bytes.length, 0),
        unknownLicense: results.some(
          ({ meta }) => !meta.license.license && !meta.license.licenseUrl,
        ),
      });
    } catch {
      if (!cancelled.current) setStatus({ kind: 'error', code: 'generic', reason: null });
    }
  };

  const toggleSubset = (key: SubsetKey) =>
    setSubsets((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key],
    );

  const message =
    status.kind === 'error'
      ? `${status.fileName ? `${status.fileName}: ` : ''}${errorText(status.code, status.reason)}`
      : status.kind === 'done'
        ? t.kit_done({ from: formatBytes(locale, status.from), to: formatBytes(locale, status.to) })
        : '';

  return (
    <section class="ff-kit" aria-label={t.kit_title()}>
      <Collapsible title={t.kit_title()} open={open} onToggle={setOpen}>
        <div class="ff-kit__body">
          <p class="ff-muted">{t.kit_note()}</p>
          <Select
            label={t.kit_operation_label()}
            value={operation}
            options={[
              { value: 'convert', label: t.kit_op_convert() },
              { value: 'subset', label: t.kit_op_subset() },
            ]}
            onChange={(value) => setOperation(value as KitOperation)}
          />
          <Select
            label={t.kit_format_label()}
            value={format}
            options={[
              { value: 'woff2', label: 'WOFF2' },
              { value: 'woff', label: 'WOFF' },
            ]}
            onChange={(value) => setFormat(value as KitFormat)}
          />
          {operation === 'subset' && (
            <>
              <fieldset class="ff-kit__ranges">
                <legend class="ff-kit__legend">{t.kit_ranges_label()}</legend>
                {SUBSET_KEYS.map((key) => (
                  <label class="ff-kit__check" key={key}>
                    <input
                      class="ff-control"
                      type="checkbox"
                      checked={subsets.includes(key)}
                      onChange={() => toggleSubset(key)}
                    />{' '}
                    {subsetLabel(key)}
                  </label>
                ))}
              </fieldset>
              <label class="ff-field">
                <span>{t.kit_custom_label()}</span>
                <input
                  class="ff-control ff-kit__text"
                  type="text"
                  spellcheck={false}
                  autocomplete="off"
                  maxLength={MAX_CUSTOM_LENGTH}
                  placeholder="U+0020-007E, U+20AC"
                  value={custom}
                  onInput={(event) => setCustom(event.currentTarget.value)}
                />
              </label>
            </>
          )}
          {renameRequired && (
            <label class="ff-field">
              <span>{t.kit_family_label()}</span>
              <input
                class="ff-control ff-kit__text"
                type="text"
                autocomplete="off"
                maxLength={64}
                value={newFamily}
                aria-describedby="ff-kit-family-hint"
                aria-invalid={renameFailed}
                onInput={(event) => setNewFamily(event.currentTarget.value)}
              />
              <span class="ff-muted" id="ff-kit-family-hint">
                {t.kit_family_hint()}
              </span>
            </label>
          )}
          <Select
            label={t.kit_display_label()}
            value={fontDisplay}
            options={FONT_DISPLAY_VALUES.map((value) => ({ value, label: value }))}
            onChange={(value) => setFontDisplay(value as FontDisplay)}
          />
          <label class="ff-kit__check">
            <input
              class="ff-control"
              type="checkbox"
              checked={inline}
              onChange={(event) => setInline(event.currentTarget.checked)}
            />{' '}
            {t.kit_inline_label()}
          </label>
          {(tooMany || tooLarge) && (
            <p class="ff-error" role="alert">
              {tooMany ? t.kit_error_too_many({ count: MAX_KIT_FACES }) : t.kit_error_too_large()}
            </p>
          )}
          <button
            type="button"
            class="ff-control ff-button ff-kit__build"
            disabled={working || sources.length === 0 || tooMany || tooLarge}
            onClick={() => void build()}
          >
            {working ? t.kit_building() : t.kit_build()}
          </button>
          <LiveRegion>{status.kind === 'done' ? message : ''}</LiveRegion>
          {status.kind === 'error' && (
            <p class="ff-error" role="alert">
              {message}
            </p>
          )}
          {status.kind === 'done' && (
            <p class="ff-muted">
              {message}
              {status.unknownLicense && ` ${t.kit_unknown_license()}`}
            </p>
          )}
        </div>
      </Collapsible>
    </section>
  );
}
