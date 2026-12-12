import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  isSlicedSubset,
  type Locale,
  localeScript,
  localeScriptName,
  messagesFor,
  SLICE_COVERAGE,
} from '@/common/i18n';
import {
  Accordion,
  Button,
  CodeActions,
  Collapsible,
  clearLayouts,
  Disclosure,
  DOCK_OPEN_EVENT,
  Dock,
  FitField,
  type FitValue,
  focusToggle,
  Icon,
  LiveRegion,
  neighbourAfterRemoval,
  Select,
  Splitter,
  useSidebar,
} from '@/common/ui';
import {
  AUDIENCE_FILE_EVENT,
  AUDIENCE_SET_EVENT,
  type AudienceData,
  AudienceEditor,
  buildMatrix,
  DEFAULT_DESKTOP_SPLIT,
  descriptorSupport,
  isBrowserslistFile,
  isStatsFile,
  lacksVerticalOverrides,
  OsIcon,
  type OsShares,
  SupportMatrix,
  type SystemInfo,
} from '@/modules/audience';
import {
  archiveFontFileName,
  buildExport,
  CssExportError,
  EXPORT_FORMATS,
  type ExportFormat,
  type ExportInput,
  loadSelfHostArchive,
  prependSelfHost,
  quoteName,
  type SelfHostFont,
  selfHostFontFaces,
} from '@/modules/export';
import {
  compactRanges,
  formatUnicodeRange,
  StackResolveError,
  splitRanges,
} from '@/modules/fallback-fit';
import { detailsToggleId, LazyFontDetails } from '@/modules/font-details';
import {
  collectionMemberIndices,
  createFontParser,
  extractCollectionMember,
  type FontMetrics,
  FontParseError,
  type FontParser,
  isFontCollection,
  MAX_FONT_BYTES,
  weightRangeOf,
} from '@/modules/font-metrics';
import {
  downloadOrigin,
  type FontOrigin,
  isHandwritingOrigin,
  isSubsetSibling,
  sameOrigin,
} from '@/modules/font-sources';
import type { SiteImport } from '@/modules/import-receiver';
import {
  LazyLayoutShiftPanel,
  type PanelInput,
  ratingOf,
  worstShift,
} from '@/modules/layout-shift';
import {
  CATEGORIES,
  type Category,
  loadVariantMetrics,
  type OsId,
  osFontMetrics,
  osFontsDataset,
} from '@/modules/os-fonts';
import {
  cssStack,
  PRESETS,
  type PresetId,
  presetCoverage,
  presetName,
  presetPicks,
  presetTail,
} from '@/modules/presets';
import {
  clearPendingStore,
  discardPending,
  LazyImportConfirm,
  PENDING_HASH,
  takePending,
} from '@/modules/site-import';
import type { ShiftReport, ToolHost } from '@/modules/webmcp';
import { fallbackRatio, measureWebRatio } from '../lib/calibration';
import { cjkLoaded, isCjkLocale, loadCjkData } from '../lib/cjk';
import {
  cjkOnlyPoints,
  displayName,
  fitLanguage,
  isNoCoverage,
  LOW_COVERAGE,
  localeShare,
  profileCoverage,
  uncoveredFamilies,
} from '../lib/compute';
import { adjustmentOf, buildCss, fallbackFamilyName, type Overrides } from '../lib/css';
import { type ExportChoice, effectiveFormat, exportFileFor } from '../lib/export-file';
import { faceLabel } from '../lib/face-label';
import {
  clampFontLimit,
  loadFontLimit,
  MAX_FONT_LIMIT,
  MIN_FONT_LIMIT,
  saveFontLimit,
} from '../lib/font-limit';
import { type ImportedLayout, layoutFromImport } from '../lib/imported-layout';
import { hasSpacing, loadingCss, loadingScript, type SpacingEm } from '../lib/loading';
import { optimizeFace } from '../lib/optimize-fit';
import { currentFallback, type FontOutput, groupFonts, mergeOutputs } from '../lib/overview';
import { ownOs } from '../lib/own-os';
import {
  type Candidate,
  consolidate,
  exportWeights,
  type FontStyleKey,
  faceWeights,
  type Language,
  planStack,
  type Ranking,
  rankFor,
  styleKeyOf,
  styleWeight,
  systemsWithFonts,
} from '../lib/per-os';
import {
  STRATEGY_LINE_HEIGHT,
  type Variant,
  variantPredictFont,
  webPredictFont,
} from '../lib/predict-input';
import type { PreviewItem } from '../lib/preview-item';
import { buildReport } from '../lib/report';
import { aspectOf, safariStrategyCss } from '../lib/safari';
import {
  emojiFonts,
  lacksEmoji,
  STACK_SCRIPTS,
  type StackScript,
  scriptStackRules,
  uncoveredScripts,
} from '../lib/script-stacks';
import {
  detectScripts,
  type ScriptId,
  type ShapedRatios,
  scriptFaces,
  shapedLanguage,
  shapedScripts,
} from '../lib/scripts';
import { selfHostFace } from '../lib/self-host-face';
import {
  DEFAULT_PANEL,
  decodeShareState,
  type FontState,
  NO_PANEL,
  type PanelId,
  payloadFromHash,
  type ShareState,
} from '../lib/share';
import {
  buildShareState,
  dataVersionOf,
  isStaleLink,
  keepKnownPicks,
  mergePicks,
  pinFitValues,
  type ShareInput,
} from '../lib/share-build';
import { groupCodePoints, sameFace, splitFontRanges, webRangeOf } from '../lib/split-fonts';
import {
  clearStorage,
  loadSettings,
  loadStoredFonts,
  removeStoredFont,
  saveSettings,
  storeFont,
} from '../lib/storage';
import type { ViewDiff } from '../lib/view-state';
import { ArticleView } from './ArticleView';
import { FontInput } from './FontInput';
import { LazyCoverageMap, LazyExportPanel, LazyFontKitPanel } from './LazyPanels';
import { ShareDialog } from './ShareDialog';
import { ToolIcon } from './ToolIcons';
import './generator.css';

interface LoadedFont {
  id: number;
  fileName: string;
  metrics: FontMetrics;
  bytes: ArrayBuffer;
  origin?: FontOrigin;
}

const FONT_EXTENSIONS = /\.(woff2|woff|ttf|otf|ttc|otc)$/i;
const isFontFile = (file: File) => FONT_EXTENSIONS.test(file.name) || file.type.startsWith('font/');
const isStyleFile = (file: File) => /\.css$/i.test(file.name) || file.type === 'text/css';

const MIN_SHARE = 1;
const MAX_FACES = 16;
const ALL_SYSTEMS = ['windows', 'macos', 'ios', 'android', 'linux', 'chromeos'] as const;
const hasMetrics = (fontId: string) => osFontMetrics().some((item) => item.id === fontId);
const DATA_VERSION = dataVersionOf(
  Object.fromEntries(
    PRESETS.map((item) => [item.id, presetPicks(item, osFontsDataset, ALL_SYSTEMS)]),
  ),
);

const KNOWN_PICKS = new Set(
  osFontsDataset.fonts.flatMap((font) =>
    font.availability.map((entry) => `${entry.os}:${font.id}`),
  ),
);
const isKnownPick = (os: OsId, id: string) => KNOWN_PICKS.has(`${os}:${id}`);

type Picks = Partial<Record<OsId, string[]>>;
const NO_PICKS: Picks = {};

type Field = keyof Overrides;
type Values = Record<Field, FitValue>;

const FIELDS = [
  { key: 'sizeAdjust', label: 'fit_size_label', min: 25, max: 400 },
  { key: 'ascentOverride', label: 'fit_ascent_label', min: 0, max: 400 },
  { key: 'descentOverride', label: 'fit_descent_label', min: 0, max: 400 },
  { key: 'lineGapOverride', label: 'fit_line_gap_label', min: 0, max: 400 },
] as const;

const AUTO: Values = {
  sizeAdjust: { mode: 'auto' },
  ascentOverride: { mode: 'auto' },
  descentOverride: { mode: 'auto' },
  lineGapOverride: { mode: 'auto' },
};

const fitToggleId = (id: number) => `fit-${id}`;

const LEFT_LIMITS = { min: 288, max: 640, initial: 352 };

export function GeneratorApp({ locale }: { locale: Locale }) {
  const t = messagesFor(locale);
  const sidebar = useSidebar({ name: 'left', limits: LEFT_LIMITS, defaultOpen: true });
  const kindLabels: Record<Category, string> = {
    'sans-serif': t.type_sans(),
    serif: t.type_serif(),
    monospace: t.type_mono(),
    cursive: t.type_cursive(),
  };
  const errors: Record<string, string> = {
    'too-large': t.error_too_large(),
    'invalid-font': t.error_invalid_font(),
    'unsupported-format': t.error_unsupported_format(),
    timeout: t.error_timeout(),
    'worker-error': t.error_worker_error(),
    busy: t.error_busy(),
    disposed: t.error_disposed(),
  };
  const parser = useRef<FontParser | undefined>(undefined);
  const nextId = useRef(1);
  const [fonts, setFonts] = useState<LoadedFont[]>([]);
  const [fontLimit, setFontLimitState] = useState(loadFontLimit);
  const changeFontLimit = (value: number) => {
    const next = clampFontLimit(value);
    setFontLimitState(next);
    saveFontLimit(next);
  };
  const [selectedId, setSelectedId] = useState<number | 'all'>();
  const [fontOpen, setFontOpen] = useState(true);
  const [kindChoices, setKindChoices] = useState<Record<number, Category>>({});
  const [presetId, setPresetId] = useState<PresetId>();
  const [exportChoice, setExportChoice] = useState<ExportChoice>('css');
  const [selfHost, setSelfHost] = useState(true);
  const [selfHostFailed, setSelfHostFailed] = useState(false);
  const [styleChoices, setStyleChoices] = useState<Record<number, FontStyleKey>>({});
  const [shares, setShares] = useState<OsShares>();
  const [audience, setAudience] = useState<AudienceData>();
  const [enabledSystems, setEnabledSystems] = useState<Partial<Record<OsId, boolean>>>({});
  const [activeOs, setActiveOs] = useState<OsId>();
  const [picksByFont, setPicksByFont] = useState<Record<number, Picks>>({});
  const [editId, setEditId] = useState<string>();
  const [focusSlot, setFocusSlot] = useState<number>();
  const [values, setValues] = useState<Record<string, Values>>({});
  const [optimized, setOptimized] = useState<Record<string, Partial<Overrides>>>({});
  const [spacingResult, setSpacingResult] = useState<{ key: string; value: SpacingEm }>();
  const [spacingOn, setSpacingOn] = useState(true);
  const [rangeOn, setRangeOn] = useState(false);
  const [perScript, setPerScript] = useState(true);
  const [stackScripts, setStackScripts] = useState<StackScript[]>([]);
  const [emojiStack, setEmojiStack] = useState(false);
  const [openSystem, setOpenSystem] = useState<OsId | null | undefined>();
  const [fitting, setFitting] = useState(false);
  const [spacingValues, setSpacingValues] = useState<{ letter: FitValue; word: FitValue }>({
    letter: { mode: 'auto' },
    word: { mode: 'auto' },
  });
  const [forgotten, setForgotten] = useState<string>();
  const [initialQuery, setInitialQuery] = useState<string>();
  const [query, setQuery] = useState<string>();
  const [restored, setRestored] = useState(false);
  const pending = useRef<ShareState | null>(null);
  const linkPanel = useRef<PanelId | typeof NO_PANEL | undefined>(undefined);
  const panel = useRef<PanelId | typeof NO_PANEL>(DEFAULT_PANEL);
  const [viewRestore, setViewRestore] = useState<ViewDiff>();
  const viewDiff = useRef<ViewDiff>({});
  const handleShares = useCallback((next: OsShares) => setShares(next), []);
  const resetOptimization = () => {
    setOptimized({});
    setSpacingResult(undefined);
  };
  const [planNote, setPlanNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [incoming, setIncoming] = useState<SiteImport | null>(null);
  const [importedLayout, setImportedLayout] = useState<ImportedLayout | undefined>();
  useEffect(() => {
    if (location.hash !== PENDING_HASH) return;
    history.replaceState(null, '', location.pathname + location.search);
    void takePending().then((value) => {
      if (value) setIncoming(value);
      else {
        setError(t.import_expired());
        window.dispatchEvent(new CustomEvent(DOCK_OPEN_EVENT, { detail: 'inputs' }));
      }
    });
  }, []);
  useEffect(() => {
    if (incoming) window.dispatchEvent(new CustomEvent(DOCK_OPEN_EVENT, { detail: 'inputs' }));
  }, [incoming]);
  const acceptImport = () => {
    if (!incoming) return;
    if (busy) {
      setError(t.error_busy());
      return;
    }
    const value = incoming;
    setIncoming(null);
    setImportedLayout(
      layoutFromImport(value.origin, value.blocks, `${value.origin}:${Date.now()}`, value.viewport),
    );
    if (value.files.length > 0) {
      const files = value.files.map((file) => new File([file.bytes], file.name));
      void addFiles(files, true, undefined, true);
      setAnnouncement(t.import_done({ count: value.files.length, origin: value.origin }));
    }
  };

  const [announcement, setAnnouncement] = useState('');
  const announce = (text: string) => {
    setAnnouncement('');
    setTimeout(() => setAnnouncement(text), 50);
  };
  const [offer, setOffer] = useState<FontOrigin[]>([]);
  const [staleLink, setStaleLink] = useState(false);
  useEffect(() => () => parser.current?.dispose(), []);
  useEffect(() => {
    if (focusSlot === undefined) return;
    document.querySelector<HTMLElement>(`[data-slot="${focusSlot}"] select`)?.focus();
    setFocusSlot(undefined);
  }, [focusSlot]);

  const [removedFocus, setRemovedFocus] = useState<{ toggleId: string | undefined }>();
  useEffect(() => {
    if (removedFocus === undefined) return;
    if (!removedFocus.toggleId || !focusToggle(removedFocus.toggleId)) {
      const input = document.getElementById('ff-input-text');
      if (input?.offsetParent) input.focus();
      else
        window.dispatchEvent(
          new CustomEvent(DOCK_OPEN_EVENT, { detail: { id: 'inputs', focus: true } }),
        );
    }
    setRemovedFocus(undefined);
  }, [removedFocus]);

  const removeFont = (font: LoadedFont, toggleOf: (id: number) => string) => {
    const next = neighbourAfterRemoval(
      fonts.map((item) => item.id),
      font.id,
    );
    setRemovedFocus({ toggleId: next === undefined ? undefined : toggleOf(next) });
    void removeStoredFont(font.fileName);
    setFonts((current) => current.filter((item) => item.id !== font.id));
    setSelectedId((id) => (id === font.id ? undefined : id));
    setValues({});
    resetOptimization();
  };

  const addFiles = async (
    files: File[],
    persist = true,
    origins?: ReadonlyMap<File, FontOrigin>,
    localeFirst = false,
  ) => {
    if (files.length === 0 || busy) return;
    parser.current ??= createFontParser();
    setBusy(true);
    setError('');
    setAnnouncement(t.upload_reading());
    const added: LoadedFont[] = [];
    const failures: string[] = [];
    try {
      for (const file of files) {
        const fileName = displayName(file.name);
        if (fonts.length + added.length >= fontLimit) {
          failures.push(`${fileName}: ${t.error_too_many()}`);
          continue;
        }
        if (file.size > MAX_FONT_BYTES) {
          failures.push(`${fileName}: ${t.error_too_large()}`);
          continue;
        }
        let buffer: ArrayBuffer;
        try {
          buffer = await file.arrayBuffer();
        } catch {
          failures.push(`${fileName}: ${t.error_worker_error()}`);
          continue;
        }
        let indices: (number | undefined)[];
        try {
          indices = isFontCollection(buffer) ? collectionMemberIndices(buffer) : [undefined];
        } catch (failure) {
          const known = failure instanceof FontParseError ? errors[failure.code] : undefined;
          failures.push(`${fileName}: ${known ?? t.error_invalid_font()}`);
          continue;
        }
        for (const index of indices) {
          if (fonts.length + added.length >= fontLimit) {
            failures.push(`${fileName}: ${t.error_too_many()}`);
            break;
          }
          const name = index === undefined ? fileName : `${fileName} #${index + 1}`;
          try {
            const data = index === undefined ? buffer : extractCollectionMember(buffer, index);
            const bytes = data.slice(0);
            const result = await parser.current.parse(data);
            if (result.ok) {
              const origin = origins?.get(file);
              const handwriting = origin
                ? await isHandwritingOrigin(origin).catch(() => false)
                : false;
              added.push({
                id: nextId.current++,
                fileName: name,
                metrics: handwriting
                  ? { ...result.font, style: { ...result.font.style, category: 'cursive' } }
                  : result.font,
                bytes,
                ...(origin ? { origin } : {}),
              });
            } else {
              failures.push(`${name}: ${errors[result.error.code] ?? t.error_invalid_font()}`);
            }
          } catch (failure) {
            const known = failure instanceof FontParseError ? errors[failure.code] : undefined;
            failures.push(`${name}: ${known ?? t.error_worker_error()}`);
          }
        }
      }
    } finally {
      setBusy(false);
    }
    if (failures.length > 0)
      setError((message) => [message, ...failures].filter(Boolean).join(' '));
    if (isCjkLocale(locale)) await loadCjkData().catch(() => undefined);
    const rank = (font: LoadedFont) => -localeShare(font.metrics, locale);
    if (localeFirst) added.sort((a, b) => rank(a) - rank(b));
    if (added.length > 0) {
      if (persist) {
        for (const item of added)
          void storeFont({
            name: item.fileName,
            bytes: item.bytes.slice(0),
            ...(item.origin ? { origin: item.origin } : {}),
          });
      }
      setFonts((current) => [...current, ...added]);
      setAnnouncement(`${t.upload_added()}: ${fonts.length + added.length}`);
    } else {
      setAnnouncement('');
    }
  };

  useEffect(() => {
    let current = true;
    void (async () => {
      const payload = payloadFromHash(location.hash);
      const decoded = payload ? await decodeShareState(payload) : null;
      const source = decoded ?? loadSettings();
      const stale = source ? isStaleLink(source, DATA_VERSION) : false;
      const state = source && stale ? keepKnownPicks(source, isKnownPick) : source;
      const linked = decoded ? state : null;
      if (payload && state) history.replaceState(null, '', location.pathname + location.search);
      if (state && current) {
        setInitialQuery(state.query);
        setEnabledSystems(Object.fromEntries((state.disabled ?? []).map((os) => [os, false])));
        setRangeOn(state.range ?? false);
        setPerScript(state.scripts ?? true);
        setStackScripts(state.stackScripts ?? []);
        setEmojiStack(state.emoji ?? false);
        setPresetId(PRESETS.find((item) => item.id === state.preset)?.id);
        if (state.spacing) {
          setSpacingOn(state.spacing.on);
          const value = (number: number | undefined): FitValue =>
            number === undefined ? { mode: 'auto' } : { mode: 'manual', value: number };
          setSpacingValues({
            letter: value(state.spacing.letter),
            word: value(state.spacing.word),
          });
        }
        pending.current = state;
        setStaleLink(stale);
        if (stale) linkPanel.current = 'inputs';
        if (linked) {
          if (!stale) linkPanel.current = state.panel ?? DEFAULT_PANEL;
          setViewRestore(state.view ?? {});
          if (state.os) setActiveOs(state.os);
          if (state.face) setEditId(state.face);
        }
      }
      const stored = await loadStoredFonts();
      const origins = new Map<File, FontOrigin>();
      const files = stored.map((item) => {
        const file = new File([item.bytes], item.name);
        if (item.origin) origins.set(file, item.origin);
        return file;
      });
      const persisted = files.length;
      const wanted = (payload ? (state?.sources ?? []) : []).filter(
        (origin, index, all) => all.findIndex((other) => sameOrigin(other, origin)) === index,
      );
      const missing = wanted
        .filter((origin) => !stored.some((item) => item.origin && sameOrigin(item.origin, origin)))
        .slice(0, Math.max(0, fontLimit - persisted));
      if (files.length > 0 && current) await addFiles(files, false, origins);
      if (missing.length > 0 && current) {
        setOffer(missing);
        window.dispatchEvent(
          new CustomEvent(DOCK_OPEN_EVENT, { detail: { id: 'inputs', persist: false } }),
        );
      } else if (current) {
        openLinkPanel();
      }
      if (current) setRestored(true);
    })();
    return () => {
      current = false;
    };
  }, []);
  const openLinkPanel = () => {
    const id = linkPanel.current;
    if (!id) return;
    linkPanel.current = undefined;
    window.dispatchEvent(
      new CustomEvent(DOCK_OPEN_EVENT, {
        detail: { id: id === NO_PANEL ? null : id, persist: false },
      }),
    );
  };
  const acceptOffer = async () => {
    const wanted = offer.slice(0, Math.max(0, fontLimit - fonts.length));
    setOffer([]);
    const results = await Promise.allSettled(wanted.map((origin) => downloadOrigin(origin)));
    const origins = new Map<File, FontOrigin>();
    const files: File[] = [];
    results.forEach((result, index) => {
      const origin = wanted[index];
      if (result.status === 'fulfilled' && origin) {
        files.push(result.value);
        origins.set(result.value, origin);
      }
    });
    if (files.length > 0) await addFiles(files, true, origins);
    if (results.some((result) => result.status === 'rejected')) {
      setError((message) => [message, t.share_sources_failed()].filter(Boolean).join(' '));
    }
    openLinkPanel();
  };
  useEffect(() => {
    const state = pending.current;
    if (!state || fonts.length === 0) return;
    if (state.all && fonts.length < 2 && !(restored && offer.length === 0)) return;
    if (state.fontName === undefined && !state.all && !state.picks && fonts.length > 1) {
      pending.current = null;
      return;
    }
    const target =
      state.fontName === undefined
        ? fonts[0]
        : fonts.find((font) => font.fileName === state.fontName);
    if (!target) {
      if (restored && offer.length === 0) pending.current = null;
      return;
    }
    pending.current = null;
    setSelectedId(fonts.length > 1 && !state.all ? target.id : undefined);
    const restoredValues: Record<string, Values> = {};
    const apply = (font: LoadedFont, saved: FontState) => {
      if (saved.picks) {
        const savedPicks = saved.picks;
        setPicksByFont((all) => ({
          ...all,
          [font.id]: mergePicks(presetMap ?? NO_PICKS, savedPicks),
        }));
      }
      const savedKind = saved.kind;
      if (savedKind) setKindChoices((all) => ({ ...all, [font.id]: savedKind }));
      const savedStyle = saved.style;
      if (savedStyle) setStyleChoices((all) => ({ ...all, [font.id]: savedStyle }));
      for (const [faceId, entry] of Object.entries(saved.manual ?? {})) {
        const next: Values = { ...AUTO };
        for (const [key, value] of Object.entries(entry)) {
          next[key as Field] = { mode: 'manual', value };
        }
        restoredValues[`${font.id}:${faceId}`] = next;
      }
    };
    apply(target, state);
    for (const font of fonts) {
      const saved = font === target ? undefined : state.others?.[font.fileName];
      if (saved) apply(font, saved);
    }
    setValues(restoredValues);
  }, [fonts, restored, offer]);

  const selected = fonts.find((font) => font.id === selectedId) ?? fonts[0];
  const allMode = fonts.length > 1 && (selectedId === undefined || selectedId === 'all');
  const cssDescriptorsOf = (style: FontStyleKey, metrics: FontMetrics) => ({
    ...faceWeights(style, metrics),
    fontStyle: style === 'italic' || style === 'bold-italic' ? ('italic' as const) : undefined,
  });
  const language: Language = fitLanguage(selected?.metrics, locale);
  const script = localeScript(locale);
  const scriptShare = script && isSlicedSubset(script.subset) ? SLICE_COVERAGE : undefined;
  const scriptless = useMemo(
    () => (script ? uncoveredFamilies(fonts, script.probe, scriptShare) : []),
    [fonts, script],
  );
  const [cjkReady, setCjkReady] = useState(cjkLoaded());
  useEffect(() => {
    if (isCjkLocale(locale) && !cjkLoaded()) {
      void loadCjkData().then(
        () => setCjkReady(true),
        () => undefined,
      );
    }
  }, [locale]);
  const [variantsReady, setVariantsReady] = useState(false);
  const [webK, setWebK] = useState<Record<string, number>>({});
  const [webKFailed, setWebKFailed] = useState<Record<string, boolean>>({});
  const [fallbackK, setFallbackK] = useState<Record<string, number | null>>({});
  const calibrationKey = (id: string | number, language: Language) => `${id}:${language}`;
  useEffect(() => {
    for (const font of fonts) {
      // system fonts without the script are fitted on Latin
      const primary = fitLanguage(font.metrics, locale);
      const shaped = shapedScripts(font.metrics.codePoints, primary).flatMap(
        (script) => shapedLanguage(script) ?? [],
      );
      for (const used of new Set<Language>([primary, 'en', ...shaped])) {
        const key = calibrationKey(font.id, used);
        if (webK[key] !== undefined) continue;
        void measureWebRatio(font.bytes, font.metrics, used).then(({ ratio, failed }) => {
          setWebK((current) => ({ ...current, [key]: ratio }));
          setWebKFailed((current) => ({ ...current, [key]: failed }));
        });
      }
    }
  }, [fonts, locale, cjkReady]);
  const factorOf = (font: LoadedFont, used: Language = fitLanguage(font.metrics, locale)) =>
    webK[calibrationKey(font.id, used)] ?? 1;
  const fallbackFactor = (candidate: Candidate) =>
    fallbackK[calibrationKey(candidate.id, candidate.language)] ?? 1;
  const faceOf = (font: LoadedFont) =>
    faceLabel(
      {
        weight: font.metrics.style.weight,
        italic: font.metrics.style.italic,
        subset: font.origin?.subset,
      },
      { regular: t.style_regular(), italic: t.style_italic() },
    );
  const styleOf = (font: (typeof fonts)[number]): FontStyleKey =>
    styleChoices[font.id] ?? styleKeyOf(font.metrics.style);
  const styleKey: FontStyleKey = selected ? styleOf(selected) : 'regular';
  const needsVariants = fonts.some((font) => styleOf(font) !== 'regular');
  useEffect(() => {
    if (!needsVariants || variantsReady) return;
    void loadVariantMetrics().then(() => setVariantsReady(true));
  }, [needsVariants, variantsReady]);
  const preset = PRESETS.find((item) => item.id === presetId);
  const presetMap = useMemo(
    () => (preset ? presetPicks(preset, osFontsDataset, ALL_SYSTEMS) : undefined),
    [preset],
  );
  const kind: Category =
    (selected ? kindChoices[selected.id] : undefined) ??
    preset?.kind ??
    selected?.metrics.style.category ??
    'sans-serif';
  const picks = (selected ? picksByFont[selected.id] : undefined) ?? presetMap ?? NO_PICKS;
  const setPicks = (next: Picks | ((all: Picks) => Picks)) => {
    if (!selected) return;
    setPicksByFont((all) => ({
      ...all,
      [selected.id]:
        typeof next === 'function' ? next(all[selected.id] ?? presetMap ?? NO_PICKS) : next,
    }));
  };

  const systems = useMemo(() => {
    if (!shares) return [];
    return systemsWithFonts()
      .filter((os) => shares[os] >= MIN_SHARE)
      .sort((a, b) => shares[b] - shares[a]);
  }, [shares]);
  const uncovered = shares
    ? ALL_SYSTEMS.filter((os) => shares[os] >= MIN_SHARE && !systems.includes(os))
    : [];

  const rankings = useMemo(() => {
    const result: Partial<Record<OsId, Ranking>> = {};
    let noCoverage = false;
    if (selected) {
      for (const os of systems) {
        try {
          result[os] = rankFor(selected.metrics, os, language, styleKey, importedLayout?.blocks);
        } catch (thrown) {
          if (!isNoCoverage(thrown)) throw thrown;
          noCoverage = true;
        }
      }
    }
    return { result, noCoverage };
  }, [selected, systems, language, styleKey, variantsReady, importedLayout]);

  const isEnabled = (os: OsId) => enabledSystems[os] !== false;
  const candidatesOf = (os: OsId): Candidate[] =>
    (rankings.result[os]?.candidates ?? []).filter((item) => item.category === kind);
  const defaultPicks = consolidate(
    Object.fromEntries(systems.filter(isEnabled).map((os) => [os, candidatesOf(os)])),
    shares ?? {},
  );
  const listFor = (os: OsId): Candidate[] => {
    const all = candidatesOf(os);
    const explicit = (picks[os] ?? []).flatMap((id) => all.find((item) => item.id === id) ?? []);
    const fallback = defaultPicks[os];
    if (explicit.length > 0) return explicit;
    return fallback ? [fallback] : all.slice(0, 1);
  };

  const [own, setOwn] = useState<OsId>();
  useEffect(() => setOwn(ownOs()), []);
  const current =
    activeOs && systems.includes(activeOs)
      ? activeOs
      : own && systems.includes(own)
        ? own
        : systems[0];
  const currentList = current ? listFor(current) : [];
  const currentCandidates = current ? candidatesOf(current) : [];
  const currentPick = currentList.find((item) => item.id === editId) ?? currentList[0];
  const setList = (os: OsId, next: Candidate[]) =>
    setPicks((all) => ({ ...all, [os]: next.map((item) => item.id) }));
  const groupPoints = useMemo(() => groupCodePoints(fonts.map((font) => font.metrics)), [fonts]);
  const hasRankings = Object.values(rankings.result).some(Boolean);
  const coverage = useMemo(() => {
    const index = selected ? fonts.indexOf(selected) : -1;
    const points = index >= 0 ? groupPoints[index] : undefined;
    return points && hasRankings ? profileCoverage(points, language) : 1;
  }, [fonts, selected, groupPoints, hasRankings, language]);

  const valueKeyOf = (fontId: number, id: string) => `${fontId}:${id}`;
  const valueKey = (id: string) => valueKeyOf(selected?.id ?? 0, id);
  const baseOf = (candidate: Candidate) => ({
    ...candidate.adjustment,
    ...optimized[valueKey(candidate.id)],
  });
  const manualFor = (fontId: number, id: string): Partial<Overrides> => {
    const manual: Partial<Overrides> = {};
    for (const { key } of FIELDS) {
      const value = values[valueKeyOf(fontId, id)]?.[key];
      if (value?.mode === 'manual') manual[key] = value.value / 100;
    }
    return manual;
  };
  const manualOf = (id: string): Partial<Overrides> => manualFor(selected?.id ?? 0, id);

  const chosen = systems
    .filter(isEnabled)
    .flatMap((os) =>
      shares
        ? listFor(os).map((pick) => ({ os, share: shares[os], faceId: pick.id, candidate: pick }))
        : [],
    );
  const faceIds = new Set(chosen.map((item) => item.faceId));
  let plan: ReturnType<typeof planStack> | undefined;
  let reordered = false;
  try {
    plan = chosen.length > 0 ? planStack(chosen) : undefined;
    const suggestion = plan?.resolution.suggestion?.order;
    if (suggestion) {
      plan = planStack(chosen, suggestion);
      reordered = true;
    }
  } catch (failure) {
    if (!(failure instanceof StackResolveError)) throw failure;
  }
  const previewPick = currentPick ?? chosen[0]?.candidate;
  const spacingKey = JSON.stringify([selected?.id, language, kind, chosen[0]?.candidate.id]);
  const optimizedSpacing = spacingResult?.key === spacingKey ? spacingResult.value : undefined;

  const spacingEm: SpacingEm = spacingOn
    ? {
        letter:
          spacingValues.letter.mode === 'manual'
            ? spacingValues.letter.value / 100
            : (optimizedSpacing?.letter ?? 0),
        word:
          spacingValues.word.mode === 'manual'
            ? spacingValues.word.value / 100
            : (optimizedSpacing?.word ?? 0),
      }
    : { letter: 0, word: 0 };
  const systemName = (os: OsId) => t[`audience_os_${os}`]();
  const reportText = () =>
    buildReport({
      locale,
      family: exportFamily,
      fileName: selected?.fileName ?? '',
      audienceCount: audience?.entries.length,
      matrix: matrixGroups,
      support: audience ? descriptorSupport(audience.entries) : [],
      fontCoverage: coverage,
      systems: systems.map((os) => ({
        os,
        label: systemName(os),
        enabled: isEnabled(os),
        fonts: [
          ...new Set(chosen.filter((item) => item.os === os).map((item) => item.candidate.family)),
        ].join(', '),
      })),
      warnings: [
        ...(coverage < LOW_COVERAGE
          ? [`${t.fit_low_coverage()} ${Math.round(coverage * 100)}%`]
          : []),
        ...(reordered ? [t.plan_reordered()] : []),
        ...shadowed.map((item) =>
          t.plan_shadowed({
            system: systemName(item.platform.split('#')[0] as OsId),
            winner: familyOf(item.winner ?? ''),
            font: familyOf(item.preferredFace),
          }),
        ),
        ...(uncovered.length > 0 && shares
          ? [
              t.plan_uncovered({
                systems: uncovered.map(systemName).join(', '),
                share: percent(uncovered.reduce((sum, os) => sum + shares[os], 0)),
              }),
            ]
          : []),
      ],
      strategy: safariCss !== '',
      spacing: spacingOn && hasSpacing(spacingEm),
      rating: (shift) => ratingText(shift).level,
    });
  const coverageRanges = useMemo(
    () => (selected ? compactRanges(selected.metrics.codePoints) : []),
    [selected],
  );
  const splitIds = useMemo(() => {
    const ranges = splitFontRanges(fonts.map((font) => font.metrics));
    return new Set(fonts.filter((_, index) => ranges[index]).map((font) => font.id));
  }, [fonts]);
  const isSplit = ({ id, origin }: LoadedFont) =>
    splitIds.has(id) ||
    fonts.some((other) => origin && other.origin && isSubsetSibling(origin, other.origin));
  const shapedOf = (font: LoadedFont): ShapedRatios => {
    const found: ShapedRatios = {};
    for (const script of shapedScripts(
      font.metrics.codePoints,
      fitLanguage(font.metrics, locale),
    )) {
      const used = shapedLanguage(script);
      const key = used && calibrationKey(font.id, used);
      if (key && webK[key] !== undefined && !webKFailed[key]) found[script] = webK[key];
    }
    return found;
  };
  const scriptsOf = (font: LoadedFont, candidate: Candidate, applied: Overrides) =>
    perScript
      ? scriptFaces(
          font.metrics,
          candidate.fit,
          candidate.language,
          candidate.adjustment,
          applied,
          rangeOn || isSplit(font),
          shapedOf(font),
        ).map(({ unicodeRange, adjustment }) => ({ unicodeRange, adjustment }))
      : undefined;
  const detectedScripts = useMemo(
    () => (selected ? detectScripts(selected.metrics.codePoints) : []),
    [selected],
  );
  const stackCandidates = useMemo(
    () => (selected ? uncoveredScripts(selected.metrics.codePoints) : []),
    [selected],
  );
  const emojiCandidate = useMemo(
    () => (selected ? lacksEmoji(selected.metrics.codePoints) : false),
    [selected],
  );
  const stackLabel = (script: StackScript) => t[`stack_${script}`]();
  const scriptLabel = (script: ScriptId) => {
    return t[`script_${script}`]();
  };
  const coverageRange = coverageRanges.length > 0 ? formatUnicodeRange(coverageRanges) : undefined;
  const selectedCjk = selected && cjkOnlyPoints(selected.metrics);
  const splitSelected = selected !== undefined && isSplit(selected);
  let simulation: PanelInput | undefined;
  let output: ReturnType<typeof buildCss> | undefined;
  if (selected && plan && previewPick) {
    const faces = plan.order.flatMap((id) => {
      const candidate = chosen.find((item) => item.faceId === id)?.candidate;
      return candidate
        ? [
            {
              family: candidate.family,
              localNames: candidate.localNames,
              adjustment: adjustmentOf(baseOf(candidate), manualOf(id)),
              scripts: scriptsOf(
                selected,
                candidate,
                adjustmentOf(baseOf(candidate), manualOf(id)),
              ),
              unicodeRange: selectedCjk
                ? formatUnicodeRange(compactRanges(selectedCjk))
                : rangeOn
                  ? coverageRange
                  : undefined,
              ...cssDescriptorsOf(candidate.style, selected.metrics),
            },
          ]
        : [];
    });
    try {
      const family = selected.metrics.names.family?.trim().slice(0, 200) || 'Custom font';
      output = buildCss(family, faces, kind);
      if (selected) {
        simulation = {
          webBytes: selected.bytes,
          webRange: splitSelected ? webRangeOf(selected.metrics) : undefined,
          siblings: splitSelected
            ? fonts
                .filter(
                  (other) => other.id !== selected.id && sameFace(other.metrics, selected.metrics),
                )
                .flatMap((other) => {
                  const unicodeRange = webRangeOf(other.metrics);
                  return unicodeRange ? [{ bytes: other.bytes, unicodeRange }] : [];
                })
            : [],
          fallbackFontFaces: output.fontFaces,
          fallbackFamilies: faces.map((face) =>
            fallbackFamilyName(family, face.family, faces.length),
          ),
          generic: kind,
          language,
          blocks: importedLayout?.blocks,
          spacing: { letterEm: spacingEm.letter, wordEm: spacingEm.word },
        };
      }
    } catch (failure) {
      if (!(failure instanceof CssExportError)) throw failure;
    }
  }

  const rankCache = useRef(new Map<string, Ranking | null>());
  const rankOf = (font: LoadedFont, os: OsId, lang: Language, style: FontStyleKey) => {
    const cacheKey = `${font.id}|${os}|${lang}|${style}|${variantsReady}|${importedLayout?.key ?? ''}`;
    if (!rankCache.current.has(cacheKey)) {
      try {
        rankCache.current.set(
          cacheKey,
          rankFor(font.metrics, os, lang, style, importedLayout?.blocks),
        );
      } catch (thrown) {
        if (!isNoCoverage(thrown)) throw thrown;
        rankCache.current.set(cacheKey, null);
      }
    }
    return rankCache.current.get(cacheKey) ?? null;
  };
  const strategyOf = (font: LoadedFont) => {
    const lacking = audience ? lacksVerticalOverrides(descriptorSupport(audience.entries)) : 0;
    const ratio = aspectOf(font.metrics);
    return ratio !== null && lacking > 0.05 ? safariStrategyCss(ratio, STRATEGY_LINE_HEIGHT) : '';
  };
  const outputOfFont = (font: LoadedFont) => {
    if (!shares) return undefined;
    const lang: Language = fitLanguage(font.metrics, locale);
    const fontStyle = styleOf(font);
    const fontKind: Category =
      kindChoices[font.id] ?? preset?.kind ?? font.metrics.style.category ?? 'sans-serif';
    const fontPicks = picksByFont[font.id] ?? presetMap ?? NO_PICKS;
    let anyFontRanking: Ranking | undefined;
    const enabledSystems = systems.filter(isEnabled);
    const listsByOs: Partial<Record<OsId, Candidate[]>> = {};
    for (const os of enabledSystems) {
      const ranking = rankOf(font, os, lang, fontStyle);
      if (!ranking) continue;
      anyFontRanking ??= ranking;
      listsByOs[os] = ranking.candidates.filter((item) => item.category === fontKind);
    }
    const fontDefaults = consolidate(listsByOs, shares);
    const fontChosen = enabledSystems.flatMap((os) => {
      const all = listsByOs[os];
      if (!all) return [];
      const explicit = (fontPicks[os] ?? []).flatMap(
        (id) => all.find((item) => item.id === id) ?? [],
      );
      const fallback = fontDefaults[os];
      return (explicit.length > 0 ? explicit : fallback ? [fallback] : all.slice(0, 1)).map(
        (pick) => ({
          os,
          share: shares[os],
          faceId: pick.id,
          candidate: pick,
        }),
      );
    });
    if (fontChosen.length === 0 || !anyFontRanking) return undefined;
    let fontPlan: ReturnType<typeof planStack>;
    try {
      fontPlan = planStack(fontChosen);
      const suggestion = fontPlan.resolution.suggestion?.order;
      if (suggestion) fontPlan = planStack(fontChosen, suggestion);
    } catch (failure) {
      if (failure instanceof StackResolveError) return undefined;
      throw failure;
    }
    const cjk = cjkOnlyPoints(font.metrics);
    const ranges = compactRanges(cjk ?? font.metrics.codePoints);
    const range =
      (cjk || rangeOn || isSplit(font)) && ranges.length > 0
        ? formatUnicodeRange(ranges)
        : undefined;
    const adjust = (candidate: Candidate) =>
      adjustmentOf(
        { ...candidate.adjustment, ...optimized[valueKeyOf(font.id, candidate.id)] },
        manualFor(font.id, candidate.id),
      );
    const faces = fontPlan.order.flatMap((id) => {
      const candidate = fontChosen.find((item) => item.faceId === id)?.candidate;
      return candidate
        ? [
            {
              family: candidate.family,
              localNames: candidate.localNames,
              adjustment: adjust(candidate),
              scripts: scriptsOf(font, candidate, adjust(candidate)),
              unicodeRange: range,
              ...cssDescriptorsOf(candidate.style, font.metrics),
            },
          ]
        : [];
    });
    const family = font.metrics.names.family?.trim().slice(0, 200) || 'Custom font';
    let css: ReturnType<typeof buildCss>;
    try {
      css = buildCss(family, faces, fontKind);
    } catch (failure) {
      if (failure instanceof CssExportError) return undefined;
      throw failure;
    }
    const ownCandidates = own && !listsByOs[own] ? rankOf(font, own, lang, fontStyle) : undefined;
    const fallback =
      currentFallback(fontPlan, fontChosen, own) ??
      ownCandidates?.candidates.find((item) => item.category === fontKind);
    return {
      font,
      family,
      kind: fontKind,
      picks: fontChosen.map((item) => ({
        system: item.os,
        share: item.share,
        family: item.candidate.family,
      })),
      language: lang,
      range,
      strategy: strategyOf(font),
      fallbackFamilies: faces.map((face) => fallbackFamilyName(family, face.family, faces.length)),
      systemFonts: faces.map((face) => face.family),
      css,
      fallback,
      adjustment: fallback ? adjust(fallback) : undefined,
      scripts: fallback ? scriptsOf(font, fallback, adjust(fallback)) : undefined,
      anyRanking: anyFontRanking,
      candidates: [
        ...new Map(fontChosen.map((item) => [item.candidate.id, item.candidate])).values(),
      ],
    };
  };
  const overview = fonts.map(outputOfFont);
  const overviewReady = overview.filter((entry) => entry !== undefined);

  const vertical = audience ? lacksVerticalOverrides(descriptorSupport(audience.entries)) : 0;
  const aspect = selected ? aspectOf(selected.metrics) : null;
  const safariCss =
    aspect !== null && vertical > 0.05 ? safariStrategyCss(aspect, STRATEGY_LINE_HEIGHT) : '';

  const exportFamily = selected?.metrics.names.family?.trim().slice(0, 200) || 'Custom font';
  const exportEntries = allMode
    ? overviewReady
    : overviewReady.filter((entry) => entry.font.id === selected?.id);
  const archiveEnabled = selfHost && exportEntries.some((entry) => Boolean(entry.font.origin));
  const exportFontName = (font: LoadedFont) => {
    const name = displayName(font.fileName);
    if (!archiveEnabled) return name;
    return archiveFontFileName(font.origin?.source ?? 'local', font.id, name);
  };
  const emojiNames = emojiStack && emojiCandidate ? emojiFonts(systems.filter(isEnabled)) : [];
  const presetNames =
    preset && systems.length > 0
      ? presetTail(preset, osFontsDataset, systems.filter(isEnabled), hasMetrics)
      : [];
  const exportOutputs: FontOutput[] = exportEntries.map((entry) => ({
    targetFamily: entry.family,
    generic: entry.kind,
    fontFaces: entry.css.fontFaces,
    families: [...entry.css.families, ...presetNames, ...emojiNames.map(quoteName)],
    systemFonts: [...entry.systemFonts, ...emojiNames],
    strategy: entry.strategy,
    fileName: exportFontName(entry.font),
    ...exportWeights(styleOf(entry.font), entry.font.metrics),
    style: styleOf(entry.font).includes('italic') ? 'italic' : 'normal',
    unicodeRange: isSplit(entry.font) ? entry.range : undefined,
  }));
  const exportFamilies = groupFonts(exportOutputs);
  const archiveEntries = [
    ...new Map(exportEntries.map((entry) => [entry.font.id, entry] as const)).values(),
  ];
  const archiveFonts: (SelfHostFont & { font: LoadedFont })[] = archiveEntries.map((entry) => ({
    ...selfHostFace({
      family: entry.family,
      fileName: exportFontName(entry.font),
      origin: entry.font.origin,
      bold: styleOf(entry.font).includes('bold'),
      weight: styleWeight(styleOf(entry.font), entry.font.metrics.style.weight),
      italic: styleOf(entry.font).includes('italic'),
      weightRange: weightRangeOf(entry.font.metrics),
    }),
    font: entry.font,
  }));
  const webFonts = archiveFonts.filter(({ font }) => Boolean(font.origin));
  const webRanges = splitRanges(
    webFonts.map(({ weight, style, font }) => ({
      family: font.origin?.family ?? '',
      weight,
      italic: style === 'italic',
      codePoints: font.metrics.codePoints,
    })),
  );
  const selfHostFonts = webFonts.map((face, index) => ({
    ...face,
    unicodeRange: webRanges[index],
  }));
  let selfHostCss = '';
  let selfHostCssFailed = false;
  if (selfHost && selfHostFonts.length > 0) {
    try {
      selfHostCss = selfHostFontFaces(selfHostFonts);
    } catch {
      selfHostCssFailed = true;
    }
  }
  const withSelfHost = (css: string) => prependSelfHost(selfHostCss, css);
  const scriptRules = scriptStackRules(
    stackScripts.filter((script) => stackCandidates.includes(script)),
    systems.filter(isEnabled),
    new Set(exportFamilies.map((family) => family.generic)).size === 1
      ? (exportFamilies[0]?.generic ?? 'sans-serif')
      : 'sans-serif',
  );
  const exportInput: ExportInput = {
    families: exportFamilies,
    fontFaces: withSelfHost(
      [
        ...new Set(exportOutputs.flatMap((entry) => entry.fontFaces.split('\n\n')).filter(Boolean)),
      ].join('\n\n'),
    ),
    strategy: exportEntries[0]?.strategy ?? '',
    css: withSelfHost(
      mergeOutputs(
        exportOutputs,
        [loadingCss(spacingEm), scriptRules].filter(Boolean).join('\n\n'),
      ),
    ),
    scriptRules,
    loadingScript: loadingScript(exportFamilies.map((family) => family.targetFamily)),
  };
  const anyRanking = Object.values(rankings.result).find(Boolean);
  const shiftReport = useRef<ShiftReport | undefined>(undefined);
  const toolHost = useRef<ToolHost | undefined>(undefined);
  toolHost.current = {
    listFonts: () =>
      fonts.map((font) => ({
        id: font.id,
        fileName: displayName(font.fileName),
        family: displayName(font.metrics.names.family ?? ''),
        weight: font.metrics.style.weight,
        italic: font.metrics.style.italic,
        variable: font.metrics.isVariable,
        kind: kindChoices[font.id] ?? preset?.kind ?? font.metrics.style.category ?? 'sans-serif',
        scripts: detectScripts(font.metrics.codePoints),
        glyphs: font.metrics.codePoints.length,
        selected: font.id === selected?.id,
      })),
    selectFont: (id) => {
      const found = fonts.find((font) => font.id === id);
      if (found) {
        setSelectedId(found.id);
        announce(
          t.webmcp_announce_font({
            font: displayName(found.metrics.names.family ?? found.fileName),
          }),
        );
      }
      return Boolean(found);
    },
    analyzeFont: (id) => {
      const font = fonts.find((item) => item.id === id);
      if (!font) return undefined;
      const { metrics } = font;
      return {
        names: metrics.names,
        unitsPerEm: metrics.unitsPerEm,
        verticalMetrics: { hhea: metrics.hhea, typo: metrics.typo, win: metrics.win },
        capHeight: metrics.capHeight,
        xHeight: metrics.xHeight,
        style: metrics.style,
        variable: metrics.isVariable,
        glyphs: metrics.codePoints.length,
        scripts: detectScripts(metrics.codePoints),
      };
    },
    getAudience: () => ({
      query: query ?? '',
      browserCount: audience?.entries.length ?? 0,
      browsers: [...(audience?.entries ?? [])]
        .sort((a, b) => b.usage - a.usage)
        .slice(0, 40)
        .map(({ entry, usage }) => ({ entry, usage: Math.round(usage * 100) / 100 })),
      shares: Object.fromEntries(
        Object.entries(shares ?? {}).map(([os, value]) => [os, Math.round(value * 10) / 10]),
      ),
    }),
    setAudience: (next) => {
      window.dispatchEvent(new CustomEvent(AUDIENCE_SET_EVENT, { detail: next }));
      announce(t.webmcp_announce_audience({ query: next.slice(0, 80) }));
      return {
        ok: true,
        message:
          'The audience query was applied. The Audience step shows an error if it is invalid.',
      };
    },
    suggest: () =>
      overviewReady.map((entry) => ({
        font: entry.family,
        kind: entry.kind,
        coverage: Math.round(entry.anyRanking.coverage * 100) / 100,
        picks: [...new Set(entry.picks.map((pick) => pick.system))].map((system) => ({
          system,
          share: shares?.[system as OsId] ?? 0,
          fonts: entry.picks.filter((pick) => pick.system === system).map((pick) => pick.family),
        })),
      })),
    setFallbacks: ({ fontId, system, fonts: ids }) => {
      const font = fonts.find((item) => item.id === fontId);
      if (!font) return { ok: false, message: 'There is no font with this id.' };
      if (!ALL_SYSTEMS.includes(system as OsId)) return { ok: false, message: 'Unknown system.' };
      const ranking = rankOf(
        font,
        system as OsId,
        fitLanguage(font.metrics, locale),
        styleOf(font),
      );
      const known = new Set(ranking?.candidates.map((item) => item.id));
      const unknown = ids.filter((id) => !known.has(id));
      if (ids.length === 0 || unknown.length > 0) {
        return {
          ok: false,
          message: `Unknown fallback fonts for this system: ${unknown.join(', ') || 'none given'}. Valid ids: ${[...known].join(', ')}.`,
        };
      }
      setSelectedId(font.id);
      setPicksByFont((all) => ({
        ...all,
        [font.id]: { ...(all[font.id] ?? presetMap ?? NO_PICKS), [system]: ids },
      }));
      announce(
        t.webmcp_announce_fallbacks({
          system: t[`audience_os_${system as OsId}`](),
          font: displayName(font.metrics.names.family ?? font.fileName),
        }),
      );
      return { ok: true, message: `The fallbacks of ${system} were set to ${ids.join(', ')}.` };
    },
    setKind: (fontId, kindValue) => {
      const font = fonts.find((item) => item.id === fontId);
      if (!font || !CATEGORIES.includes(kindValue as Category)) return false;
      setKindChoices((all) => ({ ...all, [font.id]: kindValue as Category }));
      setPicksByFont((all) => ({ ...all, [font.id]: {} }));
      resetOptimization();
      announce(
        t.webmcp_announce_kind({
          font: displayName(font.metrics.names.family ?? font.fileName),
          kind: kindLabels[kindValue as Category],
        }),
      );
      return true;
    },
    getCss: () => exportInput.css,
    getExport: (format) =>
      (EXPORT_FORMATS as readonly string[]).includes(format)
        ? buildExport(format as ExportFormat, exportInput).text
        : undefined,
    exportFormats: () => EXPORT_FORMATS,
    getShift: () => shiftReport.current,
  };
  useEffect(() => {
    if (!('modelContext' in document) && !('modelContext' in navigator)) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    void import('@/modules/webmcp').then(({ buildTools, registerWebMcp }) => {
      if (!cancelled) stop = registerWebMcp(buildTools(() => toolHost.current as ToolHost));
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, []);
  const manualValuesOf = (fontId: number) => {
    const manual: NonNullable<ShareState['manual']> = {};
    for (const [key, entry] of Object.entries(values)) {
      if (!key.startsWith(`${fontId}:`)) continue;
      const faceId = key.slice(String(fontId).length + 1);
      const numbers: Partial<Record<Field, number>> = {};
      for (const { key: field } of FIELDS) {
        const item = entry[field];
        if (item.mode === 'manual') numbers[field] = item.value;
      }
      if (Object.keys(numbers).length > 0) manual[faceId] = numbers;
    }
    return manual;
  };
  const choicesOf = (font: LoadedFont) => ({
    kind: kindChoices[font.id],
    style: styleChoices[font.id],
    picks: picksByFont[font.id],
    manual: manualValuesOf(font.id),
  });
  const shareInput = (): ShareInput => {
    const letter = spacingValues.letter;
    const word = spacingValues.word;
    return {
      query,
      fontName: selected && !allMode ? selected.fileName : undefined,
      all: allMode,
      preset: presetId,
      basePicks: presetMap,
      selected: selected && { ...choicesOf(selected), picks },
      others: Object.fromEntries(
        fonts
          .filter((font) => font.id !== selected?.id)
          .map((font) => [font.fileName, choicesOf(font)]),
      ),
      sources: fonts.flatMap((font) => (font.origin ? [font.origin] : [])),
      disabled: ALL_SYSTEMS.filter((os) => enabledSystems[os] === false),
      range: rangeOn,
      perScript,
      stackScripts,
      emoji: emojiStack,
      spacing: {
        on: spacingOn,
        letter: letter.mode === 'manual' ? letter.value : undefined,
        word: word.mode === 'manual' ? word.value : undefined,
      },
    };
  };
  const currentShareState = () => buildShareState(shareInput());
  const linkShareState = (pin: boolean): ShareState => {
    const input = shareInput();
    const pinned = pin
      ? pinFitValues(
          Object.fromEntries(
            chosen.map((item) => [
              item.faceId,
              adjustmentOf(baseOf(item.candidate), manualOf(item.faceId)),
            ]),
          ),
        )
      : undefined;
    return buildShareState({
      ...input,
      ...(pinned && input.selected
        ? { selected: { ...input.selected, manual: { ...input.selected.manual, ...pinned } } }
        : {}),
      panel: panel.current,
      os: activeOs,
      face: editId,
      view: viewDiff.current,
      data: DATA_VERSION,
    });
  };
  const stateKey = restored ? JSON.stringify(currentShareState()) : '';
  useEffect(() => {
    if (!restored || stateKey === '' || pending.current || stateKey === forgotten) return;
    const timer = setTimeout(
      () => saveSettings({ ...(JSON.parse(stateKey) as ShareState), data: DATA_VERSION }),
      400,
    );
    return () => clearTimeout(timer);
  }, [stateKey, restored, forgotten]);
  const [dragging, setDragging] = useState(false);
  const [cssDrop, setCssDrop] = useState<{ id: number; files: File[] }>();
  const dropHandler = useRef<(files: File[]) => void>(() => undefined);
  dropHandler.current = (dropped) => {
    const audienceFile = dropped.find(
      (file) => isBrowserslistFile(file.name) || isStatsFile(file.name),
    );
    const listFiles = dropped.filter((file) => isBrowserslistFile(file.name));
    const statsFile = dropped.find((file) => isStatsFile(file.name));
    if (listFiles.length > 0)
      window.dispatchEvent(new CustomEvent(AUDIENCE_FILE_EVENT, { detail: listFiles }));
    if (statsFile)
      window.dispatchEvent(new CustomEvent(AUDIENCE_FILE_EVENT, { detail: statsFile }));
    if (audienceFile)
      window.dispatchEvent(new CustomEvent(DOCK_OPEN_EVENT, { detail: 'audience' }));
    const files = dropped.filter(
      (file) => !isBrowserslistFile(file.name) && !isStatsFile(file.name),
    );
    const fontFiles = files.filter(isFontFile);
    const styleFiles = files.filter(isStyleFile);
    if (fontFiles.length > 0) void addFiles(fontFiles, true, undefined, true);
    if (styleFiles.length > 0) setCssDrop({ id: Date.now(), files: styleFiles });
    if (fontFiles.length > 0 || styleFiles.length > 0) {
      window.dispatchEvent(new CustomEvent(DOCK_OPEN_EVENT, { detail: 'inputs' }));
    } else if (files.length > 0) {
      setError(t.drop_unsupported());
    }
  };
  useEffect(() => {
    let depth = 0;
    const hasFiles = (event: DragEvent) => Boolean(event.dataTransfer?.types.includes('Files'));
    const enter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth++;
      setDragging(true);
    };
    const leave = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const over = (event: DragEvent) => {
      if (hasFiles(event)) event.preventDefault();
    };
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth = 0;
      setDragging(false);
      dropHandler.current([...(event.dataTransfer?.files ?? [])]);
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, []);
  const uploaded = fonts.filter((font) => !font.origin).map((font) => displayName(font.fileName));
  const shareNote =
    uploaded.length > 0 || fonts.length === 0 ? t.share_note() : t.share_note_catalog();
  const forget = async () => {
    setForgotten(stateKey);
    await clearStorage();
    await clearPendingStore();
    clearLayouts();
    location.assign(location.pathname + location.search);
  };
  const winnerOf = (os: OsId) => {
    const winner = plan?.resolution.platforms.find((item) => item.platform === os)?.winner;
    return (
      chosen.find((item) => item.os === os && item.faceId === winner) ??
      chosen.find((item) => item.os === os)
    );
  };
  const shiftCache = new Map<string, number | null>();
  const systemInfo = (os: OsId): SystemInfo => ({
    available: systems.includes(os),
    enabled: isEnabled(os) && chosen.some((item) => item.os === os),
    fonts: [
      ...new Set(chosen.filter((item) => item.os === os).map((item) => item.candidate.family)),
    ].join(', '),
    shift: (variant: Variant) => {
      const key = `${os}:${variant}`;
      if (shiftCache.has(key)) return shiftCache.get(key) ?? null;
      const entry = winnerOf(os);
      let value: number | null = null;
      if (entry && selected && anyRanking) {
        const web = webPredictFont(
          selected.metrics,
          anyRanking,
          variant === 'partial' ? STRATEGY_LINE_HEIGHT : undefined,
          factorOf(selected, entry.candidate.language),
        );
        const font = variantPredictFont(
          entry.candidate,
          adjustmentOf(baseOf(entry.candidate), manualOf(entry.candidate.id)),
          spacingEm,
          variant,
          fallbackFactor(entry.candidate),
        );
        if (font) {
          value = worstShift(
            { web, language: entry.candidate.language, blocks: importedLayout?.blocks },
            font,
          );
        }
      }
      shiftCache.set(key, value);
      return value;
    },
  });
  const matrixKey = JSON.stringify([
    selected?.id,
    language,
    importedLayout?.key,
    kind,
    enabledSystems,
    spacingEm,
    chosen.map((item) => [
      item.os,
      item.faceId,
      adjustmentOf(baseOf(item.candidate), manualOf(item.candidate.id)),
    ]),
    plan?.order,
  ]);
  const matrixGroups = useMemo(
    () =>
      audience && selected && anyRanking
        ? buildMatrix(
            audience.entries,
            DEFAULT_DESKTOP_SPLIT,
            Object.fromEntries(ALL_SYSTEMS.map((os) => [os, systemInfo(os)])),
            { released: audience.released },
          )
        : [],
    [audience, matrixKey],
  );

  const fitFaces = [
    ...new Map(
      [
        ...(chosen[0] ? [chosen[0].candidate] : []),
        ...(previewPick ? [previewPick] : []),
        ...chosen.map((item) => item.candidate),
      ].map((candidate) => [candidate.id, candidate]),
    ).values(),
  ];
  const fitJobs = [
    ...(selected && anyRanking && fitFaces.length > 0
      ? [{ font: selected, language, anyRanking, faces: fitFaces }]
      : []),
    ...overviewReady
      .filter((entry) => entry.font.id !== selected?.id)
      .map((entry) => ({
        font: entry.font,
        language: entry.language,
        anyRanking: entry.anyRanking,
        faces: entry.candidates,
      })),
  ];
  useEffect(() => {
    const found: Record<string, number | null> = {};
    for (const job of fitJobs) {
      for (const candidate of job.faces) {
        const key = calibrationKey(candidate.id, candidate.language);
        if (fallbackK[key] === undefined && found[key] === undefined) {
          found[key] = fallbackRatio(candidate, candidate.language);
        }
      }
    }
    if (Object.keys(found).length > 0) setFallbackK((current) => ({ ...current, ...found }));
  }, [
    fitJobs
      .map((job) => `${job.font.id}:${job.faces.map((candidate) => candidate.id).join(',')}`)
      .join(';'),
  ]);
  const fitKey = JSON.stringify([
    selected?.id,
    language,
    importedLayout?.key,
    kind,
    styleKey,
    spacingOn,
    spacingOn ? [spacingKey, spacingValues] : null,
    fitJobs.map((job) => [
      job.font.id,
      factorOf(job.font),
      factorOf(job.font, 'en'),
      job.faces.map(fallbackFactor),
      job.language,
      styleOf(job.font),
      job.faces.map((candidate) => [candidate.id, manualFor(job.font.id, candidate.id)]),
    ]),
  ]);
  useEffect(() => {
    if (fitJobs.length === 0) return;
    const controller = new AbortController();
    setFitting(true);
    const { letter: letterValue, word: wordValue } = spacingValues;
    const letterManual = letterValue.mode === 'manual';
    const wordManual = wordValue.mode === 'manual';
    void (async () => {
      let spacing = {
        letter: spacingOn && letterValue.mode === 'manual' ? letterValue.value / 100 : 0,
        word: spacingOn && wordValue.mode === 'manual' ? wordValue.value / 100 : 0,
      };
      const found: Record<string, Overrides> = {};
      const missing: string[] = [];
      let spacingFound: SpacingEm | undefined;
      for (const [jobIndex, job] of fitJobs.entries()) {
        const modelOf = (used: Language) => ({
          web: webPredictFont(
            job.font.metrics,
            job.anyRanking,
            undefined,
            factorOf(job.font, used),
          ),
          language: used,
          blocks: importedLayout?.blocks,
        });
        for (const [index, candidate] of job.faces.entries()) {
          const free = spacingOn && jobIndex === 0 && index === 0;
          const result = await optimizeFace({
            candidate,
            manual: manualFor(job.font.id, candidate.id),
            widthK: fallbackFactor(candidate),
            model: modelOf(candidate.language),
            spacing,
            free,
            manualSpacing: { letter: letterManual, word: wordManual },
            signal: controller.signal,
          });
          if (controller.signal.aborted) return;
          const key = valueKeyOf(job.font.id, candidate.id);
          if (!result) {
            missing.push(key);
            continue;
          }
          found[key] = result.adjustment;
          if (free) {
            spacing = result.spacing;
            spacingFound = result.spacing;
          }
        }
      }
      setOptimized((all) => {
        const next = { ...all, ...found };
        for (const key of missing) delete next[key];
        return next;
      });
      setFitting(false);
      if (spacingFound) setSpacingResult({ key: spacingKey, value: spacingFound });
    })();
    return () => {
      controller.abort();
      setFitting(false);
    };
  }, [fitKey]);
  const ratingText = (shift: number) => {
    const rating = ratingOf(shift);
    if (rating === 'good') return { level: 'good' as const, label: t.cls_rating_good() };
    return rating === 'needs-improvement'
      ? { level: 'needs' as const, label: t.cls_rating_needs() }
      : { level: 'poor' as const, label: t.cls_rating_poor() };
  };

  const percent = (value: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value);
  const familyOf = (id: string) =>
    chosen.find((item) => item.faceId === id)?.candidate.family ?? id;
  const currentValues = currentPick ? (values[valueKey(currentPick.id)] ?? AUTO) : AUTO;
  const shadowed = plan?.resolution.platforms.filter((item) => item.status === 'shadowed') ?? [];
  const planIssue =
    plan?.resolution.blockedBy === 'cycle'
      ? t.plan_blocked()
      : shadowed
          .map((item) =>
            t.plan_shadowed({
              system: systemName(item.platform.split('#')[0] as OsId),
              winner: familyOf(item.winner ?? ''),
              font: familyOf(item.preferredFace),
            }),
          )
          .join(' ');
  const scaleFormat = new Intl.NumberFormat(locale, {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const optionOf = (item: Candidate) => {
    const scale = scaleFormat.format(item.adjustment.sizeAdjust);
    return {
      value: item.id,
      label: item.latinOnly ? `${item.family} · ${t.fit_font_latin_only()}` : item.family,
      detail:
        item.shift === null
          ? t.fallback_option_scale({ scale })
          : t.fallback_option_detail({ rating: ratingText(item.shift).label, scale }),
    };
  };

  const unmatchedFonts = [
    ...new Set(
      chosen
        .filter((item) => item.candidate.style === 'regular')
        .map((item) => item.candidate.family),
    ),
  ];
  const fitBody =
    selected && current ? (
      <section
        class="ff-generator__section ff-generator__section--plain"
        aria-label={t.fit_heading()}
      >
        <Select
          label={t.fit_type_label()}
          value={kind}
          options={[
            { value: 'sans-serif', label: t.type_sans() },
            { value: 'serif', label: t.type_serif() },
            { value: 'monospace', label: t.type_mono() },
            { value: 'cursive', label: t.type_cursive() },
          ]}
          onChange={(value) => {
            setKindChoices((all) => ({ ...all, [selected.id]: value as Category }));
            setPicks({});
            resetOptimization();
            setEditId(undefined);
          }}
        />
        {selected.metrics.style.category === null && kindChoices[selected.id] === undefined && (
          <p class="ff-muted">{t.font_type_unknown()}</p>
        )}
        <label>
          <input
            class="ff-control"
            type="checkbox"
            checked={rangeOn}
            onChange={(event) => setRangeOn(event.currentTarget.checked)}
          />{' '}
          {t.range_enable()}
        </label>
        <p class="ff-muted">{t.range_note({ count: coverageRanges.length })}</p>
        {detectedScripts.length > 1 && (
          <>
            <label>
              <input
                class="ff-control"
                type="checkbox"
                checked={perScript}
                onChange={(event) => setPerScript(event.currentTarget.checked)}
              />{' '}
              {t.script_enable()}
            </label>
            <p class="ff-muted">
              {t.script_note({ scripts: detectedScripts.map(scriptLabel).join(', ') })}
            </p>
          </>
        )}
        {(stackCandidates.length > 0 || emojiCandidate) && (
          <fieldset class="ff-generator__stacks">
            <legend>{t.stack_legend()}</legend>
            <p class="ff-muted">{t.stack_note()}</p>
            {STACK_SCRIPTS.filter((script) => stackCandidates.includes(script)).map((script) => (
              <label key={script}>
                <input
                  class="ff-control"
                  type="checkbox"
                  checked={stackScripts.includes(script)}
                  onChange={(event) =>
                    setStackScripts((current) =>
                      event.currentTarget.checked
                        ? [...current, script]
                        : current.filter((item) => item !== script),
                    )
                  }
                />{' '}
                {stackLabel(script)}
              </label>
            ))}
            {emojiCandidate && (
              <label>
                <input
                  class="ff-control"
                  type="checkbox"
                  checked={emojiStack}
                  onChange={(event) => setEmojiStack(event.currentTarget.checked)}
                />{' '}
                {t.stack_emoji()}
              </label>
            )}
          </fieldset>
        )}
        {styleKey !== 'regular' && unmatchedFonts.length > 0 && (
          <p class="ff-muted">{t.style_unmatched({ fonts: unmatchedFonts.join(', ') })}</p>
        )}
        <p class="ff-muted">{t.systems_legend()}</p>
        {systems.map((os) => (
          <Collapsible
            key={os}
            icon={<OsIcon os={os} />}
            title={t.systems_share({ system: systemName(os), share: percent(shares?.[os] ?? 0) })}
            open={(openSystem === undefined ? current : openSystem) === os}
            onToggle={(next) => {
              if (next) {
                setActiveOs(os);
                setEditId(undefined);
                setOpenSystem(os);
              } else {
                setOpenSystem(null);
              }
            }}
            before={
              <input
                class="ff-control"
                type="checkbox"
                aria-label={t.systems_include({ system: systemName(os) })}
                checked={isEnabled(os)}
                onChange={(event) => {
                  const checked = event.currentTarget.checked;
                  setEnabledSystems((all) => ({ ...all, [os]: checked }));
                }}
              />
            }
          >
            {os === current && (
              <>
                <p class="ff-generator__note ff-muted">{t.fallback_options_hint()}</p>
                {currentList.map((pick, index) => (
                  <div class="ff-generator__row" key={`${current}-${index}`} data-slot={index}>
                    <Select
                      label={t.fallback_font_n({ n: index + 1 })}
                      value={pick.id}
                      options={currentCandidates
                        .filter(
                          (item) =>
                            item.id === pick.id ||
                            !currentList.some((other) => other.id === item.id),
                        )
                        .map(optionOf)}
                      onChange={(value) => {
                        const replacement = currentCandidates.find((item) => item.id === value);
                        if (replacement) {
                          setList(
                            current,
                            currentList.map((item) => (item.id === pick.id ? replacement : item)),
                          );
                        }
                      }}
                    />
                    <div class="ff-generator__buttons">
                      {index === currentList.length - 1 && (
                        <Button
                          disabled={
                            currentCandidates.length <= currentList.length ||
                            (faceIds.size >= MAX_FACES &&
                              !currentCandidates.every((item) => faceIds.has(item.id)))
                          }
                          onClick={() => {
                            const next = currentCandidates.find(
                              (item) => !currentList.some((other) => other.id === item.id),
                            );
                            if (!next) return;
                            setList(current, [...currentList, next]);
                            setPlanNote(t.plan_added());
                            setFocusSlot(currentList.length);
                          }}
                        >
                          {t.plan_add()}
                        </Button>
                      )}
                      {currentList.length > 1 && (
                        <Button
                          aria-label={`${t.plan_remove()}: ${t.fallback_font_n({ n: index + 1 })}`}
                          onClick={() => {
                            setList(
                              current,
                              currentList.filter((item) => item.id !== pick.id),
                            );
                            setPlanNote(t.plan_removed());
                            setFocusSlot(Math.max(0, index - 1));
                          }}
                        >
                          {t.plan_remove()}
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
                <p class="ff-muted">{t.fallback_percent_note()}</p>
                {currentCandidates.length <= currentList.length && (
                  <p class="ff-muted">{t.plan_no_more({ system: systemName(current) })}</p>
                )}
                {currentList.length > 1 && currentPick && (
                  <Select
                    label={t.fit_edit_label()}
                    value={currentPick.id}
                    options={currentList.map((item) => ({ value: item.id, label: item.family }))}
                    onChange={setEditId}
                  />
                )}
                {currentPick ? (
                  <>
                    {currentPick.coverage < 0.95 && (
                      <p class="ff-muted" role="status">
                        {t.fit_font_partial({ percent: percent(currentPick.coverage * 100) })}
                      </p>
                    )}
                    {FIELDS.map(({ key, label, min, max }) => (
                      <FitField
                        key={`${currentPick.id}-${key}`}
                        compact
                        locale={locale}
                        label={t[label]()}
                        unit={t.fit_percent_unit()}
                        value={currentValues[key]}
                        autoValue={baseOf(currentPick)[key] * 100}
                        min={min}
                        max={max}
                        step={0.1}
                        onChange={(next) =>
                          setValues((all) => ({
                            ...all,
                            [valueKey(currentPick.id)]: {
                              ...(all[valueKey(currentPick.id)] ?? AUTO),
                              [key]: next,
                            },
                          }))
                        }
                      />
                    ))}
                    <Disclosure summary={t.spacing_heading()}>
                      <p class="ff-muted">{t.spacing_note()}</p>
                      <label>
                        <input
                          class="ff-control"
                          type="checkbox"
                          checked={spacingOn}
                          onChange={(event) => setSpacingOn(event.currentTarget.checked)}
                        />{' '}
                        {t.spacing_enable()}
                      </label>
                      {(spacingOn
                        ? ([
                            ['letter', t.spacing_letter_label(), -5, 5, 0.01],
                            ['word', t.spacing_word_label(), -30, 30, 0.1],
                          ] as const)
                        : []
                      ).map(([name, label, min, max, step]) => (
                        <FitField
                          key={name}
                          compact
                          locale={locale}
                          label={label}
                          unit={t.spacing_unit()}
                          value={spacingValues[name]}
                          autoValue={(optimizedSpacing?.[name] ?? 0) * 100}
                          min={min}
                          max={max}
                          step={step}
                          onChange={(next) => setSpacingValues((all) => ({ ...all, [name]: next }))}
                        />
                      ))}
                    </Disclosure>
                  </>
                ) : (
                  <p class="ff-muted">{t.plan_no_kind({ system: systemName(current) })}</p>
                )}
              </>
            )}
          </Collapsible>
        ))}
      </section>
    ) : null;

  const previewItems: PreviewItem[] = overviewReady.flatMap((entry) =>
    entry.fallback && entry.adjustment
      ? [
          {
            id: entry.font.id,
            name: displayName(entry.font.metrics.names.fullName ?? entry.font.fileName),
            family: entry.family,
            bytes: entry.font.bytes,
            codePoints: entry.font.metrics.codePoints,
            metrics: entry.font.metrics,
            fallback: entry.fallback,
            adjustment: entry.adjustment,
            unicodeRange: entry.range,
            webRange: isSplit(entry.font) ? webRangeOf(entry.font.metrics) : undefined,
            scripts: entry.scripts,
            ...cssDescriptorsOf(entry.fallback.style, entry.font.metrics),
          },
        ]
      : [],
  );
  const presetCover =
    preset && systems.length > 0
      ? presetCoverage(preset, osFontsDataset, systems.filter(isEnabled), hasMetrics)
      : undefined;
  const presetNote = presetCover
    ? !presetCover.applied
      ? t.preset_no_fit()
      : presetCover.unfitted.length > 0
        ? t.preset_unfitted({ fonts: presetCover.unfitted.join(', ') })
        : ''
    : '';
  const ratioFailed = allMode
    ? fonts.some((font) => webKFailed[calibrationKey(font.id, fitLanguage(font.metrics, locale))])
    : selected !== undefined && webKFailed[calibrationKey(selected.id, language)];
  const warnings = (
    <>
      {ratioFailed && (
        <p class="ff-error" role="status">
          {t.fit_ratio_failed()}
        </p>
      )}
      {!allMode && output && selected && coverage < LOW_COVERAGE && (
        <p class="ff-error" role="status">
          {t.fit_low_coverage()} {Math.round(coverage * 100)}%
        </p>
      )}
      {!allMode &&
        plan &&
        (shadowed.length > 0 || plan.resolution.blockedBy === 'cycle' || uncovered.length > 0) && (
          <div class="ff-generator__notes" id="ff-notes" tabIndex={-1}>
            {shadowed.map((item) => (
              <p key={item.platform} class="ff-generator__note ff-error">
                {t.plan_shadowed({
                  system: systemName(item.platform.split('#')[0] as OsId),
                  winner: familyOf(item.winner ?? ''),
                  font: familyOf(item.preferredFace),
                })}
              </p>
            ))}
            {plan.resolution.blockedBy === 'cycle' && (
              <p class="ff-generator__note ff-error">{t.plan_blocked()}</p>
            )}
            {uncovered.length > 0 && shares && (
              <p class="ff-generator__note ff-muted">
                {t.plan_uncovered({
                  systems: uncovered.map(systemName).join(', '),
                  share: percent(uncovered.reduce((sum, os) => sum + shares[os], 0)),
                })}
              </p>
            )}
          </div>
        )}
      {!allMode && plan && !output && selected && <p role="alert">{t.css_error()}</p>}
    </>
  );
  const showResults = allMode ? overviewReady.length > 0 : Boolean(output && selected);
  const exportFormat = effectiveFormat(exportChoice, allMode);
  const exportFile = showResults ? exportFileFor(exportFormat, exportInput, reportText) : undefined;
  const exportLabel = exportFormat === 'css' ? t.css_code_label() : (exportFile?.fileName ?? '');
  const archiveDownload = async () => {
    setSelfHostFailed(false);
    try {
      const { buildSelfHostArchive } = await loadSelfHostArchive();
      const zip = buildSelfHostArchive(
        archiveFonts.map(({ font, ...face }) => ({
          ...face,
          bytes: new Uint8Array(font.bytes),
          copyright: font.metrics.details.names.copyright,
          trademark: font.metrics.details.names.trademark,
          license: font.metrics.details.names.license,
          licenseUrl: font.metrics.details.names.licenseUrl,
          fsType: font.metrics.details.fsType,
        })),
        exportInput.css,
        exportFile ? { fileName: exportFile.fileName, text: exportFile.text } : undefined,
      );
      const url = URL.createObjectURL(new Blob([new Uint8Array(zip)], { type: 'application/zip' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'fallback-fonts.zip';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setSelfHostFailed(true);
    }
  };
  const fontDetails = fonts.map((font) => {
    const isOpen = fonts.length === 1 ? fontOpen : !allMode && font.id === selected?.id;
    return (
      <Collapsible
        key={font.id}
        title={displayName(font.metrics.names.fullName ?? font.fileName)}
        detail={faceOf(font)}
        toggleId={fitToggleId(font.id)}
        open={isOpen}
        onToggle={(next) => {
          if (fonts.length === 1) setFontOpen(next);
          else if (next) {
            setSelectedId(font.id);
            setOpenSystem(undefined);
          } else setSelectedId('all');
        }}
        after={
          <>
            <Select
              compact
              hideLabel
              label={t.style_label()}
              value={styleOf(font)}
              options={[
                { value: 'regular', label: t.style_regular() },
                { value: 'italic', label: t.style_italic() },
                { value: 'bold', label: t.style_bold() },
                { value: 'bold-italic', label: t.style_bold_italic() },
              ]}
              onChange={(next) => {
                const key = next as FontStyleKey;
                setStyleChoices((choices) => ({ ...choices, [font.id]: key }));
                resetOptimization();
              }}
            />
            <button
              type="button"
              class="ff-control ff-icon-button"
              aria-label={`${t.upload_remove()}: ${font.fileName}`}
              onClick={() => removeFont(font, fitToggleId)}
            >
              <Icon name="forget" />
            </button>
          </>
        }
      >
        {isOpen && fitBody}
      </Collapsible>
    );
  });
  return (
    <div class="ff-generator">
      {dragging && (
        <div class="ff-dropzone" aria-hidden="true">
          {t.drop_anywhere()}
        </div>
      )}
      <LiveRegion>{announcement}</LiveRegion>
      <LiveRegion>{planIssue || planNote}</LiveRegion>
      <Dock
        id="ff-dock"
        controllable
        storageKey="dock"
        defaultOpen={DEFAULT_PANEL}
        onChange={(id) => {
          panel.current = (id as PanelId | undefined) ?? NO_PANEL;
        }}
        nextLabel={(label) => t.dock_next({ label })}
        backLabel={t.dock_back()}
        items={[
          {
            id: 'inputs',
            label: t.col_inputs(),
            icon: <Icon name="download" />,
            content: (
              <div class="ff-generator__settings" id="ff-settings">
                <FontInput
                  locale={locale}
                  busy={busy}
                  compact={fonts.length > 0}
                  slots={fontLimit - fonts.length}
                  limit={{ value: fontLimit, min: MIN_FONT_LIMIT, max: MAX_FONT_LIMIT }}
                  loaded={fonts.length}
                  averageBytes={
                    fonts.length === 0
                      ? 0
                      : fonts.reduce((sum, font) => sum + font.bytes.byteLength, 0) / fonts.length
                  }
                  onLimitChange={changeFontLimit}
                  dragging={dragging}
                  dropped={cssDrop}
                  onFiles={(files, origins) => addFiles(files, true, origins, true)}
                  onImport={setIncoming}
                />
                {incoming && (
                  <LazyImportConfirm
                    locale={locale}
                    value={incoming}
                    onAccept={acceptImport}
                    onDiscard={() => {
                      setIncoming(null);
                      void discardPending();
                    }}
                  />
                )}
                {scriptless.length > 0 && (
                  <p class="ff-generator__text ff-error" role="status">
                    {t.script_not_covered({
                      fonts: scriptless.map(displayName).join(', '),
                      script: localeScriptName(locale),
                    })}
                  </p>
                )}
                {staleLink && (
                  <div class="ff-offer" role="status">
                    <p class="ff-generator__text ff-error">{t.share_stale()}</p>
                    <Button onClick={() => setStaleLink(false)}>{t.share_stale_dismiss()}</Button>
                  </div>
                )}
                {offer.length > 0 && (
                  <section class="ff-offer" aria-label={t.share_offer_label()}>
                    <p class="ff-generator__text">{t.share_offer({ count: offer.length })}</p>
                    <Button variant="primary" disabled={busy} onClick={() => void acceptOffer()}>
                      {t.share_offer_accept()}
                    </Button>
                    <Button
                      onClick={() => {
                        setOffer([]);
                        if (fonts.length === 0) pending.current = null;
                        openLinkPanel();
                      }}
                    >
                      {t.share_offer_dismiss()}
                    </Button>
                  </section>
                )}
                {error && (
                  <p class="ff-generator__text ff-error" role="alert">
                    {error}
                  </p>
                )}
                {selected && rankings.noCoverage && Object.keys(rankings.result).length === 0 && (
                  <p class="ff-generator__text" role="alert">
                    {t.fit_no_coverage()}
                  </p>
                )}
                {selected && !shares && (
                  <p class="ff-generator__text ff-muted">{t.plan_waiting()}</p>
                )}
                {fonts.length > 0 && (
                  <LazyFontDetails
                    locale={locale}
                    fonts={fonts.map((font) => ({
                      id: font.id,
                      title: displayName(font.metrics.names.fullName ?? font.fileName),
                      face: faceOf(font),
                      metrics: font.metrics,
                    }))}
                    onRemove={(id) => {
                      const font = fonts.find((item) => item.id === id);
                      if (font) removeFont(font, detailsToggleId);
                    }}
                  />
                )}
              </div>
            ),
          },
          {
            id: 'audience',
            label: t.col_audience(),
            clientOnly: true,
            icon: <Icon name="browserslist" />,
            content: (
              <div class="ff-generator__settings">
                {restored && (
                  <AudienceEditor
                    bare
                    initialQuery={initialQuery}
                    onQueryChange={setQuery}
                    locale={locale}
                    onShares={handleShares}
                    onEntries={setAudience}
                    active={fonts.length > 0}
                  />
                )}
              </div>
            ),
          },
          {
            id: 'tuning',
            label: t.col_tuning(),
            icon: <Icon name="ruler" />,
            content: (
              <div class="ff-generator__settings">
                {warnings}
                {preset && (
                  <section class="ff-generator__section" aria-label={t.preset_applied_heading()}>
                    <p class="ff-generator__text">
                      {t.preset_applied({ name: presetName(t, preset.id) })}
                    </p>
                    <p class="ff-generator__text ff-muted">{cssStack(preset)}</p>
                    {presetNote && <p class="ff-generator__text ff-muted">{presetNote}</p>}
                    <Button
                      onClick={() => {
                        setPresetId(undefined);
                        setPicksByFont({});
                        setKindChoices({});
                        resetOptimization();
                      }}
                    >
                      {t.preset_clear()}
                    </Button>
                  </section>
                )}
                {fonts.length === 0 && (
                  <p class="ff-generator__text ff-muted">{t.tuning_empty()}</p>
                )}
                {allMode && <p class="ff-generator__text ff-muted">{t.tuning_all_note()}</p>}
                {fontDetails}
              </div>
            ),
          },
          {
            id: 'export',
            label: t.col_export(),
            icon: <Icon name="css" />,
            footer: exportFile && (
              <CodeActions
                locale={locale}
                code={exportFile.text}
                label={exportLabel}
                fileName={
                  selfHost && selfHostFonts.length > 0 ? 'fallback-fonts.zip' : exportFile.fileName
                }
                onDownload={
                  selfHost && selfHostFonts.length > 0 ? () => void archiveDownload() : undefined
                }
              />
            ),
            content: exportFile ? (
              <>
                <LazyExportPanel
                  locale={locale}
                  chosen={exportChoice}
                  onFormat={setExportChoice}
                  file={exportFile}
                  reordered={reordered}
                  multi={allMode}
                  label={exportLabel}
                  selfHost={
                    selfHostFonts.length > 0
                      ? {
                          checked: selfHost,
                          onChange: setSelfHost,
                          failed: selfHostFailed || selfHostCssFailed,
                        }
                      : undefined
                  }
                />
                {fonts.length > 0 && (
                  <LazyFontKitPanel
                    locale={locale}
                    sources={fonts.map(({ id, fileName, bytes, metrics }) => ({
                      id,
                      fileName,
                      bytes,
                      license: {
                        copyright: metrics.details.names.copyright,
                        trademark: metrics.details.names.trademark,
                        license: metrics.details.names.license,
                        licenseUrl: metrics.details.names.licenseUrl,
                        fsType: metrics.details.fsType,
                      },
                    }))}
                  />
                )}
              </>
            ) : (
              <p class="ff-generator__empty">{t.results_empty()}</p>
            ),
          },
        ]}
      />
      <Splitter sidebar={sidebar} side="start" label={t.sidebar_left_resize()} controls="ff-dock" />
      <div class="ff-generator__stage">
        <LiveRegion>{fitting ? t.fit_running() : ''}</LiveRegion>
        <ArticleView
          locale={locale}
          items={previewItems}
          fitting={fitting}
          restore={viewRestore}
          start={
            <button
              type="button"
              class="ff-control ff-button ff-button--secondary ff-tool-button ff-toolbar__panel-toggle"
              aria-expanded={sidebar.open}
              aria-controls="ff-dock"
              aria-label={t.sidebar_left_toggle()}
              title={t.sidebar_left_toggle()}
              onClick={sidebar.toggle}
            >
              <ToolIcon name="panel-start" />
            </button>
          }
          onView={(diff) => {
            viewDiff.current = diff;
          }}
          actions={
            <div class="ff-share">
              <ShareDialog
                locale={locale}
                build={linkShareState}
                canPin={chosen.length > 0 && selected !== undefined}
                files={uploaded}
                note={shareNote}
              />
              <Button
                class="ff-tool-button"
                aria-label={t.share_forget_short()}
                title={t.share_forget_short()}
                onClick={() => void forget()}
              >
                <Icon name="forget" />
              </Button>
            </div>
          }
          onShift={(report) => {
            shiftReport.current = report;
          }}
        />
        {showResults && (
          <Accordion
            storageKey="preview-details"
            resizable={false}
            resizeLabel={(above, below) => t.accordion_resize({ above, below })}
            items={[
              {
                id: 'coverage',
                label: t.coverage_heading(),
                open: false,
                content: allMode ? (
                  <p class="ff-muted">{t.results_pick_font()}</p>
                ) : (
                  selected && (
                    <LazyCoverageMap
                      locale={locale}
                      metrics={selected.metrics}
                      bytes={selected.bytes}
                    />
                  )
                ),
              },
              {
                id: 'support',
                label: t.matrix_heading(),
                open: false,
                content: allMode ? (
                  <p class="ff-muted">{t.results_pick_font()}</p>
                ) : (
                  <>
                    <SupportMatrix locale={locale} groups={matrixGroups} rating={ratingText} />
                    {simulation && output && (
                      <LazyLayoutShiftPanel
                        locale={locale}
                        verify={simulation}
                        signature={`${importedLayout?.key ?? ''}|${output.fontFaces}`}
                        layoutOrigin={importedLayout?.origin}
                        onResetLayout={() => setImportedLayout(undefined)}
                      />
                    )}
                  </>
                ),
              },
            ]}
          />
        )}
      </div>
    </div>
  );
}
