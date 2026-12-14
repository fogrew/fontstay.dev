import type { Category } from '../../src/modules/os-fonts/lib/model.ts';

export interface FamilySpec {
  id: string;
  family: string;
  category: Category;
  windows?: string;
  apple?: string;
  appleAliases?: readonly string[];
  androidFiles?: RegExp;
  linuxPackages?: readonly string[];
  chromeosPackages?: readonly string[];
}

const shared = (id: string, family: string, category: Category): FamilySpec => ({
  id,
  family,
  category,
  windows: family,
  apple: family,
});

interface NotoOptions {
  android?: RegExp;
  linux?: boolean;
  chromeos?: boolean;
  apple?: boolean;
  windows?: string;
}

const noto = (
  style: 'Sans' | 'Serif',
  script: string,
  { android, linux = true, chromeos = true, apple, windows }: NotoOptions = {},
): FamilySpec => {
  const file = script.replaceAll(' ', '');
  return {
    id: `noto-${style.toLowerCase()}-${script.toLowerCase().replaceAll(' ', '-')}`,
    family: `Noto ${style} ${script}`,
    category: style === 'Sans' ? 'sans-serif' : 'serif',
    ...(apple ? { apple: `Noto ${style} ${script}` } : {}),
    ...(windows ? { windows } : {}),
    androidFiles: android ?? new RegExp(`^Noto${style}${file}-`),
    ...(linux ? { linuxPackages: ['fonts-noto-core'] } : {}),
    ...(chromeos ? { chromeosPackages: ['notofonts'] } : {}),
  };
};

const sans = (id: string, family: string, apple?: string, windows?: string): FamilySpec => ({
  id,
  family,
  category: 'sans-serif',
  ...(apple ? { apple } : {}),
  ...(windows ? { windows } : {}),
});

const sangam = (script: string): FamilySpec =>
  sans(`${script.toLowerCase()}-sangam-mn`, `${script} Sangam MN`, `${script} Sangam MN`);

const SCRIPT_FONTS: readonly FamilySpec[] = [
  noto('Sans', 'Arabic'),
  noto('Sans', 'Hebrew'),
  noto('Sans', 'Syriac', { chromeos: false, apple: true }),
  noto('Sans', 'Thaana'),
  noto('Sans', 'Devanagari'),
  noto('Sans', 'Bengali'),
  noto('Sans', 'Tamil'),
  noto('Sans', 'Gujarati'),
  noto('Sans', 'Gurmukhi'),
  noto('Sans', 'Telugu'),
  noto('Sans', 'Kannada', { apple: true }),
  noto('Sans', 'Malayalam'),
  noto('Sans', 'Oriya', { apple: true }),
  noto('Sans', 'Sinhala'),
  noto('Sans', 'Tibetan', { linux: false }),
  noto('Serif', 'Tibetan', { chromeos: false }),
  noto('Sans', 'Lao'),
  noto('Sans', 'Khmer'),
  noto('Sans', 'Myanmar', { android: /^NotoSansMyanmar-(?!.*ZawDecode)/, apple: true }),
  noto('Sans', 'Ethiopic'),
  noto('Sans', 'Mongolian'),
  ...(['Estrangela', 'Eastern', 'Western'] as const).map((variant) => ({
    id: `noto-sans-syriac-${variant.toLowerCase()}`,
    family: `Noto Sans Syriac ${variant}`,
    category: 'sans-serif' as const,
    androidFiles: new RegExp(`^NotoSansSyriac${variant}-`),
  })),
  ...(['KR', 'SC'] as const).map((region) => ({
    id: `noto-sans-cjk-${region.toLowerCase()}`,
    family: `Noto Sans CJK ${region}`,
    category: 'sans-serif' as const,
    androidFiles: /^NotoSansCJK-/,
    linuxPackages: ['fonts-noto-cjk'],
    chromeosPackages: ['noto-cjk'],
  })),
  sans('nirmala-ui', 'Nirmala UI', undefined, 'Nirmala UI'),
  sans('leelawadee-ui', 'Leelawadee UI', undefined, 'Leelawadee UI'),
  sans('myanmar-text', 'Myanmar Text', undefined, 'Myanmar Text'),
  sans('ebrima', 'Ebrima', undefined, 'Ebrima'),
  { ...sans('nyala', 'Nyala', undefined, 'Nyala'), category: 'serif' },
  sans('microsoft-himalaya', 'Microsoft Himalaya', undefined, 'Microsoft Himalaya'),
  sans('mongolian-baiti', 'Mongolian Baiti', undefined, 'Mongolian Baiti'),
  sans('segoe-ui-historic', 'Segoe UI Historic', undefined, 'Segoe UI Historic'),
  sans('mv-boli', 'MV Boli', undefined, 'MV Boli'),
  sans('malgun-gothic', 'Malgun Gothic', undefined, 'Malgun Gothic'),
  sans('arial-hebrew', 'Arial Hebrew', 'Arial Hebrew'),
  sans('apple-sd-gothic-neo', 'Apple SD Gothic Neo', 'Apple SD Gothic Neo'),
  sans('kailasa', 'Kailasa', 'Kailasa'),
  sans('kefa', 'Kefa', 'Kefa'),
  sans('kefa-iii', 'Kefa III', 'Kefa III'),
  sans('kohinoor-bangla', 'Kohinoor Bangla', 'Kohinoor Bangla'),
  sans('kohinoor-gujarati', 'Kohinoor Gujarati', 'Kohinoor Gujarati'),
  sans('kohinoor-telugu', 'Kohinoor Telugu', 'Kohinoor Telugu'),
  sans('mukta-mahee', 'Mukta Mahee', 'MuktaMahee'),
  ...[
    'Devanagari',
    'Bangla',
    'Tamil',
    'Gujarati',
    'Gurmukhi',
    'Telugu',
    'Kannada',
    'Malayalam',
    'Oriya',
    'Sinhala',
    'Lao',
    'Khmer',
    'Myanmar',
  ].map(sangam),
];

export const FAMILIES: readonly FamilySpec[] = [
  shared('arial', 'Arial', 'sans-serif'),
  shared('verdana', 'Verdana', 'sans-serif'),
  shared('tahoma', 'Tahoma', 'sans-serif'),
  shared('trebuchet-ms', 'Trebuchet MS', 'sans-serif'),
  shared('times-new-roman', 'Times New Roman', 'serif'),
  shared('georgia', 'Georgia', 'serif'),
  shared('courier-new', 'Courier New', 'monospace'),
  shared('comic-sans-ms', 'Comic Sans MS', 'cursive'),
  { id: 'segoe-script', family: 'Segoe Script', category: 'cursive', windows: 'Segoe Script' },
  { id: 'segoe-ui', family: 'Segoe UI', category: 'sans-serif', windows: 'Segoe UI' },
  { id: 'calibri', family: 'Calibri', category: 'sans-serif', windows: 'Calibri' },
  { id: 'candara', family: 'Candara', category: 'sans-serif', windows: 'Candara' },
  { id: 'corbel', family: 'Corbel', category: 'sans-serif', windows: 'Corbel' },
  { id: 'cambria', family: 'Cambria', category: 'serif', windows: 'Cambria' },
  { id: 'constantia', family: 'Constantia', category: 'serif', windows: 'Constantia' },
  {
    id: 'palatino-linotype',
    family: 'Palatino Linotype',
    category: 'serif',
    windows: 'Palatino Linotype',
  },
  { id: 'consolas', family: 'Consolas', category: 'monospace', windows: 'Consolas' },
  {
    id: 'lucida-console',
    family: 'Lucida Console',
    category: 'monospace',
    windows: 'Lucida Console',
  },
  { id: 'helvetica', family: 'Helvetica', category: 'sans-serif', apple: 'Helvetica' },
  {
    id: 'helvetica-neue',
    family: 'Helvetica Neue',
    category: 'sans-serif',
    apple: 'Helvetica Neue',
  },
  { id: 'lucida-grande', family: 'Lucida Grande', category: 'sans-serif', apple: 'Lucida Grande' },
  {
    id: 'roboto',
    family: 'Roboto',
    category: 'sans-serif',
    androidFiles: /^Roboto(Static)?-/,
    chromeosPackages: ['robotofonts'],
  },
  {
    id: 'noto-serif',
    family: 'Noto Serif',
    category: 'serif',
    androidFiles: /^NotoSerif-/,
    linuxPackages: ['fonts-noto-core'],
    chromeosPackages: ['notofonts'],
  },
  {
    id: 'noto-sans',
    family: 'Noto Sans',
    category: 'sans-serif',
    androidFiles: /^NotoSans-/,
    linuxPackages: ['fonts-noto-core'],
    chromeosPackages: ['notofonts'],
  },
  { id: 'yu-gothic', family: 'Yu Gothic', category: 'sans-serif', windows: 'Yu Gothic' },
  { id: 'ms-gothic', family: 'MS Gothic', category: 'sans-serif', windows: 'MS Gothic' },
  { id: 'ms-mincho', family: 'MS Mincho', category: 'serif', windows: 'MS Mincho' },
  { id: 'meiryo', family: 'Meiryo', category: 'sans-serif', windows: 'Meiryo' },
  { id: 'yu-mincho', family: 'Yu Mincho', category: 'serif', windows: 'Yu Mincho' },
  { id: 'pmingliu', family: 'PMingLiU', category: 'serif', windows: 'MingLiU' },
  {
    id: 'hiragino-sans',
    family: 'Hiragino Sans',
    category: 'sans-serif',
    apple: 'Hiragino Sans',
    appleAliases: ['Hiragino Sans W3'],
  },
  {
    id: 'hiragino-mincho-pron',
    family: 'Hiragino Mincho ProN',
    category: 'serif',
    apple: 'Hiragino Mincho ProN',
  },
  { id: 'pingfang-sc', family: 'PingFang SC', category: 'sans-serif', apple: 'PingFang SC' },
  { id: 'pingfang-tc', family: 'PingFang TC', category: 'sans-serif', apple: 'PingFang TC' },
  { id: 'songti-sc', family: 'Songti SC', category: 'serif', apple: 'Songti SC' },
  { id: 'songti-tc', family: 'Songti TC', category: 'serif', apple: 'Songti TC' },
  { id: 'geeza-pro', family: 'Geeza Pro', category: 'sans-serif', apple: 'Geeza Pro' },
  { id: 'thonburi', family: 'Thonburi', category: 'sans-serif', apple: 'Thonburi' },
  { id: 'apple-chancery', family: 'Apple Chancery', category: 'cursive', apple: 'Apple Chancery' },
  {
    id: 'snell-roundhand',
    family: 'Snell Roundhand',
    category: 'cursive',
    apple: 'Snell Roundhand',
  },
  { id: 'bradley-hand', family: 'Bradley Hand', category: 'cursive', apple: 'Bradley Hand' },
  { id: 'marker-felt', family: 'Marker Felt', category: 'cursive', apple: 'Marker Felt' },
  {
    id: 'brush-script-mt',
    family: 'Brush Script MT',
    category: 'cursive',
    windows: 'Brush Script MT',
    apple: 'Brush Script MT',
  },
  {
    id: 'microsoft-yahei',
    family: 'Microsoft YaHei',
    category: 'sans-serif',
    windows: 'Microsoft YaHei',
  },
  { id: 'simsun', family: 'SimSun', category: 'serif', windows: 'SimSun' },
  {
    id: 'noto-sans-cjk',
    family: 'Noto Sans CJK JP',
    category: 'sans-serif',
    androidFiles: /^NotoSansCJK-/,
    linuxPackages: ['fonts-noto-cjk'],
    chromeosPackages: ['noto-cjk'],
  },
  {
    id: 'noto-serif-cjk',
    family: 'Noto Serif CJK JP',
    category: 'serif',
    androidFiles: /^NotoSerifCJK-/,
    linuxPackages: ['fonts-noto-cjk-extra'],
    chromeosPackages: ['noto-cjk'],
  },
  {
    id: 'noto-naskh-arabic',
    family: 'Noto Naskh Arabic',
    category: 'sans-serif',
    androidFiles: /^NotoNaskhArabic-/,
  },
  {
    id: 'noto-sans-thai',
    family: 'Noto Sans Thai',
    category: 'sans-serif',
    androidFiles: /^NotoSansThai-/,
    linuxPackages: ['fonts-noto-core'],
    chromeosPackages: ['notofonts'],
  },
  { id: 'sylfaen', family: 'Sylfaen', category: 'serif', windows: 'Sylfaen' },
  {
    id: 'arial-unicode-ms',
    family: 'Arial Unicode MS',
    category: 'sans-serif',
    apple: 'Arial Unicode MS',
  },
  { id: 'mshtakan', family: 'Mshtakan', category: 'serif', apple: 'Mshtakan' },
  {
    id: 'noto-sans-georgian',
    family: 'Noto Sans Georgian',
    category: 'sans-serif',
    androidFiles: /^NotoSansGeorgian-/,
    linuxPackages: ['fonts-noto-core'],
    chromeosPackages: ['notofonts'],
  },
  {
    id: 'noto-sans-armenian',
    family: 'Noto Sans Armenian',
    category: 'sans-serif',
    androidFiles: /^NotoSansArmenian-/,
    linuxPackages: ['fonts-noto-core'],
    chromeosPackages: ['notofonts'],
  },
  {
    id: 'microsoft-jhenghei',
    family: 'Microsoft JhengHei',
    category: 'sans-serif',
    windows: 'Microsoft JhengHei',
  },
  {
    id: 'noto-serif-cjk-sc',
    family: 'Noto Serif CJK SC',
    category: 'serif',
    androidFiles: /^NotoSerifCJK-/,
    linuxPackages: ['fonts-noto-cjk-extra'],
    chromeosPackages: ['noto-cjk'],
  },
  {
    id: 'noto-sans-cjk-tc',
    family: 'Noto Sans CJK TC',
    category: 'sans-serif',
    androidFiles: /^NotoSansCJK-/,
    linuxPackages: ['fonts-noto-cjk'],
    chromeosPackages: ['noto-cjk'],
  },
  {
    id: 'noto-serif-cjk-tc',
    family: 'Noto Serif CJK TC',
    category: 'serif',
    androidFiles: /^NotoSerifCJK-/,
    linuxPackages: ['fonts-noto-cjk-extra'],
    chromeosPackages: ['noto-cjk'],
  },
  {
    id: 'droid-sans-mono',
    family: 'Droid Sans Mono',
    category: 'monospace',
    androidFiles: /^DroidSansMono\./,
  },
  {
    id: 'dejavu-sans',
    family: 'DejaVu Sans',
    category: 'sans-serif',
    linuxPackages: ['fonts-dejavu-core'],
  },
  {
    id: 'dejavu-serif',
    family: 'DejaVu Serif',
    category: 'serif',
    linuxPackages: ['fonts-dejavu-core'],
  },
  {
    id: 'dejavu-sans-mono',
    family: 'DejaVu Sans Mono',
    category: 'monospace',
    linuxPackages: ['fonts-dejavu-core', 'fonts-dejavu-mono'],
  },
  {
    id: 'liberation-sans',
    family: 'Liberation Sans',
    category: 'sans-serif',
    linuxPackages: ['fonts-liberation', 'fonts-liberation2'],
  },
  {
    id: 'liberation-serif',
    family: 'Liberation Serif',
    category: 'serif',
    linuxPackages: ['fonts-liberation', 'fonts-liberation2'],
  },
  {
    id: 'liberation-mono',
    family: 'Liberation Mono',
    category: 'monospace',
    linuxPackages: ['fonts-liberation', 'fonts-liberation2'],
  },
  { id: 'ubuntu', family: 'Ubuntu', category: 'sans-serif', linuxPackages: ['fonts-ubuntu'] },
  {
    id: 'ubuntu-mono',
    family: 'Ubuntu Mono',
    category: 'monospace',
    linuxPackages: ['fonts-ubuntu'],
  },
  { id: 'lato', family: 'Lato', category: 'sans-serif', linuxPackages: ['fonts-lato'] },
  { id: 'arimo', family: 'Arimo', category: 'sans-serif', chromeosPackages: ['croscorefonts'] },
  { id: 'tinos', family: 'Tinos', category: 'serif', chromeosPackages: ['croscorefonts'] },
  { id: 'cousine', family: 'Cousine', category: 'monospace', chromeosPackages: ['croscorefonts'] },
  {
    id: 'carlito',
    family: 'Carlito',
    category: 'sans-serif',
    chromeosPackages: ['crosextrafonts-carlito'],
  },
  { id: 'caladea', family: 'Caladea', category: 'serif', chromeosPackages: ['crosextrafonts'] },
  ...SCRIPT_FONTS,
];

const chromeosEbuild = (ref: string) =>
  `https://chromium.googlesource.com/chromiumos/overlays/chromiumos-overlay/+/refs/heads/${ref}/chromeos-base/chromeos-fonts/chromeos-fonts-0.0.1.ebuild`;

export const CHROMEOS_SOURCES = [
  ['R100', chromeosEbuild('release-R100-14526.B')],
  ['R110', chromeosEbuild('release-R110-15278.B')],
  ['R120', chromeosEbuild('release-R120-15662.B')],
  ['R130', chromeosEbuild('release-R130-16033.B')],
  ['R140', chromeosEbuild('release-R140-16371.B')],
  ['R150', chromeosEbuild('release-R150-16700.B')],
  ['current', chromeosEbuild('main')],
] as const;

export const ANDROID_TAGS = [
  ['10', 'android-10.0.0_r1'],
  ['11', 'android-11.0.0_r1'],
  ['12', 'android-12.0.0_r1'],
  ['13', 'android-13.0.0_r1'],
  ['14', 'android-14.0.0_r1'],
  ['15', 'android-15.0.0_r1'],
  ['16', 'android-16.0.0_r1'],
] as const;

export const UBUNTU_MANIFESTS = [
  ['ubuntu-20.04', 'https://releases.ubuntu.com/20.04/ubuntu-20.04.6-desktop-amd64.manifest'],
  ['ubuntu-22.04', 'https://releases.ubuntu.com/22.04/ubuntu-22.04.5-desktop-amd64.manifest'],
  ['ubuntu-24.04', 'https://releases.ubuntu.com/24.04/ubuntu-24.04.5.1-desktop-amd64.manifest'],
  ['ubuntu-26.04', 'https://releases.ubuntu.com/26.04/ubuntu-26.04.1-desktop-amd64.manifest'],
] as const;

export const DEBIAN_MANIFESTS = [
  [
    'debian-12',
    'https://cdimage.debian.org/cdimage/archive/12.15.0-live/amd64/iso-hybrid/debian-live-12.15.0-amd64-gnome.iso.packages',
  ],
  [
    'debian-13',
    'https://cdimage.debian.org/cdimage/archive/13.6.0-live/amd64/iso-hybrid/debian-live-13.6.0-amd64-gnome.iso.packages',
  ],
] as const;

export const WINDOWS_LISTS = [
  ['7', 'https://learn.microsoft.com/en-us/typography/fonts/windows_7_font_list'],
  ['8.1', 'https://learn.microsoft.com/en-us/typography/fonts/windows_81_font_list'],
  ['10', 'https://learn.microsoft.com/en-us/typography/fonts/windows_10_font_list'],
  ['11', 'https://learn.microsoft.com/en-us/typography/fonts/windows_11_font_list'],
] as const;

export const WINDOWS_WITHOUT_ON_DEMAND: ReadonlySet<string> = new Set(['7', '8.1']);

export const APPLE_SOURCE = 'https://developer.apple.com/fonts/system-fonts/';

export const OS_FONT_LIST_MACOS = [
  [
    '10.15',
    'https://raw.githubusercontent.com/adrg/os-font-list/master/csv/macOS/macOS-10.15_Catalina.csv',
  ],
] as const;

export const MACOS_SUPPORT_PAGES = [
  ['11', 'https://support.apple.com/en-us/HT211240'],
  ['12', 'https://support.apple.com/en-us/HT212587'],
  ['13', 'https://support.apple.com/en-us/HT213266'],
  ['14', 'https://support.apple.com/en-us/108939'],
  ['15', 'https://support.apple.com/en-us/120414'],
  ['26', 'https://support.apple.com/en-us/122869'],
] as const;
