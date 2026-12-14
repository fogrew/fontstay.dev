import frequencies from '../../src/modules/fallback-fit/lib/frequencies-cjk.json' with {
  type: 'json',
};

const GOOGLE_FONTS = 'bd8f81ddb5c74d5c8897b36ad88b440266245103';
const googleFonts = (path: string) =>
  `https://raw.githubusercontent.com/google/fonts/${GOOGLE_FONTS}/${path}`;
const DEJAVU =
  'https://github.com/dejavu-fonts/dejavu-fonts/releases/download/version_2_37/dejavu-fonts-ttf-2.37.zip';
const LIBERATION =
  'https://github.com/liberationfonts/liberation-fonts/files/7261482/liberation-fonts-ttf-2.1.5.tar.gz';
const NOTO_CJK = 'f8d157532fbfaeda587e826d4cd5b21a49186f7c';
const notoCjk = (path: string) =>
  `https://raw.githubusercontent.com/notofonts/noto-cjk/${NOTO_CJK}/${path}`;
const AOSP_DROID_MONO =
  'https://android.googlesource.com/platform/frameworks/base/+/refs/tags/android-10.0.0_r1/data/fonts/DroidSansMono.ttf?format=TEXT';

export interface Download {
  url: string;
  member?: string;
  base64?: boolean;
  license: string;
}

export interface MetricsSource {
  id: string;
  family: string;
  files: readonly string[];
  // family name of the collection member to measure (the first member by default)
  member?: string;
  localNames?: readonly string[];
  // axis position to measure instead of the font's default instance
  variation?: Readonly<Record<string, number>>;
  // written to the lazily loaded CJK metrics
  cjk?: boolean;
  script?: 'ar' | 'th' | 'ka' | 'hy' | readonly ('ka' | 'hy')[];
  // systems whose file of this family draws the script (a file of the same name elsewhere may not)
  drawsOn?: Partial<Record<'ka' | 'hy', readonly string[]>>;
  download?: Download;
}

export const METRICS_SOURCES: readonly MetricsSource[] = [
  { id: 'arial', family: 'Arial', files: ['arial.ttf'], drawsOn: { hy: ['windows'] } },
  { id: 'verdana', family: 'Verdana', files: ['verdana.ttf'] },
  { id: 'tahoma', family: 'Tahoma', files: ['tahoma.ttf'], drawsOn: { hy: ['windows'] } },
  { id: 'trebuchet-ms', family: 'Trebuchet MS', files: ['trebuc.ttf'] },
  { id: 'times-new-roman', family: 'Times New Roman', files: ['times.ttf'] },
  { id: 'georgia', family: 'Georgia', files: ['georgia.ttf'] },
  { id: 'courier-new', family: 'Courier New', files: ['cour.ttf'] },
  { id: 'comic-sans-ms', family: 'Comic Sans MS', files: ['comic.ttf'] },
  { id: 'segoe-script', family: 'Segoe Script', files: ['segoesc.ttf'] },
  { id: 'segoe-ui', family: 'Segoe UI', files: ['segoeui.ttf'] },
  { id: 'calibri', family: 'Calibri', files: ['calibri.ttf'] },
  { id: 'candara', family: 'Candara', files: ['Candara.ttf'] },
  { id: 'corbel', family: 'Corbel', files: ['corbel.ttf'] },
  { id: 'cambria', family: 'Cambria', files: ['cambria.ttc'] },
  { id: 'constantia', family: 'Constantia', files: ['constan.ttf'] },
  { id: 'palatino-linotype', family: 'Palatino Linotype', files: ['pala.ttf'] },
  { id: 'consolas', family: 'Consolas', files: ['consola.ttf'] },
  { id: 'lucida-console', family: 'Lucida Console', files: ['lucon.ttf'] },
  { id: 'helvetica', family: 'Helvetica', files: ['Helvetica.ttc'] },
  { id: 'helvetica-neue', family: 'Helvetica Neue', files: ['HelveticaNeue.ttc'] },
  { id: 'lucida-grande', family: 'Lucida Grande', files: ['LucidaGrande.ttc'] },
  { id: 'sylfaen', family: 'Sylfaen', files: ['sylfaen.ttf'], script: ['ka', 'hy'] },
  {
    id: 'arial-unicode-ms',
    family: 'Arial Unicode MS',
    files: ['Arial Unicode.ttf'],
    script: ['ka', 'hy'],
  },
  { id: 'mshtakan', family: 'Mshtakan', files: ['Mshtakan.ttc'], member: 'Mshtakan', script: 'hy' },
  {
    id: 'noto-sans-georgian',
    family: 'Noto Sans Georgian',
    script: 'ka',
    files: [],
    download: {
      url: googleFonts('ofl/notosansgeorgian/NotoSansGeorgian%5Bwdth%2Cwght%5D.ttf'),
      license: 'OFL-1.1',
    },
  },
  {
    id: 'noto-sans-armenian',
    family: 'Noto Sans Armenian',
    script: 'hy',
    files: [],
    download: {
      url: googleFonts('ofl/notosansarmenian/NotoSansArmenian%5Bwdth%2Cwght%5D.ttf'),
      license: 'OFL-1.1',
    },
  },
  {
    id: 'roboto',
    family: 'Roboto',
    files: [],
    download: { url: googleFonts('ofl/roboto/Roboto%5Bwdth%2Cwght%5D.ttf'), license: 'OFL-1.1' },
  },
  {
    id: 'noto-sans',
    family: 'Noto Sans',
    files: [],
    download: {
      url: googleFonts('ofl/notosans/NotoSans%5Bwdth%2Cwght%5D.ttf'),
      license: 'OFL-1.1',
    },
  },
  {
    id: 'noto-serif',
    family: 'Noto Serif',
    files: [],
    download: {
      url: googleFonts('ofl/notoserif/NotoSerif%5Bwdth%2Cwght%5D.ttf'),
      license: 'OFL-1.1',
    },
  },
  {
    id: 'noto-naskh-arabic',
    family: 'Noto Naskh Arabic',
    script: 'ar',
    files: [],
    download: {
      url: googleFonts('ofl/notonaskharabic/NotoNaskhArabic%5Bwght%5D.ttf'),
      license: 'OFL-1.1',
    },
  },
  {
    id: 'noto-sans-thai',
    family: 'Noto Sans Thai',
    script: 'th',
    files: [],
    download: {
      url: googleFonts('ofl/notosansthai/NotoSansThai%5Bwdth%2Cwght%5D.ttf'),
      license: 'OFL-1.1',
    },
  },
  {
    id: 'arimo',
    family: 'Arimo',
    files: [],
    download: { url: googleFonts('ofl/arimo/Arimo%5Bwght%5D.ttf'), license: 'OFL-1.1' },
  },
  {
    id: 'tinos',
    family: 'Tinos',
    files: [],
    download: { url: googleFonts('ofl/tinos/Tinos-Regular.ttf'), license: 'OFL-1.1' },
  },
  {
    id: 'cousine',
    family: 'Cousine',
    files: [],
    download: { url: googleFonts('ofl/cousine/Cousine-Regular.ttf'), license: 'OFL-1.1' },
  },
  {
    id: 'carlito',
    family: 'Carlito',
    files: [],
    download: { url: googleFonts('ofl/carlito/Carlito-Regular.ttf'), license: 'OFL-1.1' },
  },
  {
    id: 'caladea',
    family: 'Caladea',
    files: [],
    download: { url: googleFonts('ofl/caladea/Caladea-Regular.ttf'), license: 'OFL-1.1' },
  },
  {
    id: 'ubuntu',
    family: 'Ubuntu',
    files: [],
    download: { url: googleFonts('ufl/ubuntu/Ubuntu-Regular.ttf'), license: 'UFL-1.0' },
  },
  {
    id: 'ubuntu-mono',
    family: 'Ubuntu Mono',
    files: [],
    download: { url: googleFonts('ufl/ubuntumono/UbuntuMono-Regular.ttf'), license: 'UFL-1.0' },
  },
  {
    id: 'lato',
    family: 'Lato',
    files: [],
    download: { url: googleFonts('ofl/lato/Lato-Regular.ttf'), license: 'OFL-1.1' },
  },
  {
    id: 'dejavu-sans',
    family: 'DejaVu Sans',
    files: [],
    download: {
      url: DEJAVU,
      member: 'dejavu-fonts-ttf-2.37/ttf/DejaVuSans.ttf',
      license: 'Bitstream-Vera',
    },
  },
  {
    id: 'dejavu-serif',
    family: 'DejaVu Serif',
    files: [],
    download: {
      url: DEJAVU,
      member: 'dejavu-fonts-ttf-2.37/ttf/DejaVuSerif.ttf',
      license: 'Bitstream-Vera',
    },
  },
  {
    id: 'dejavu-sans-mono',
    family: 'DejaVu Sans Mono',
    files: [],
    download: {
      url: DEJAVU,
      member: 'dejavu-fonts-ttf-2.37/ttf/DejaVuSansMono.ttf',
      license: 'Bitstream-Vera',
    },
  },
  {
    id: 'liberation-sans',
    family: 'Liberation Sans',
    files: [],
    download: {
      url: LIBERATION,
      member: 'liberation-fonts-ttf-2.1.5/LiberationSans-Regular.ttf',
      license: 'OFL-1.1',
    },
  },
  {
    id: 'liberation-serif',
    family: 'Liberation Serif',
    files: [],
    download: {
      url: LIBERATION,
      member: 'liberation-fonts-ttf-2.1.5/LiberationSerif-Regular.ttf',
      license: 'OFL-1.1',
    },
  },
  {
    id: 'liberation-mono',
    family: 'Liberation Mono',
    files: [],
    download: {
      url: LIBERATION,
      member: 'liberation-fonts-ttf-2.1.5/LiberationMono-Regular.ttf',
      license: 'OFL-1.1',
    },
  },
  { id: 'yu-gothic', family: 'Yu Gothic', files: ['YuGothR.ttc'], cjk: true },
  { id: 'microsoft-yahei', family: 'Microsoft YaHei', files: ['msyh.ttc'], cjk: true },
  { id: 'simsun', family: 'SimSun', files: ['simsun.ttc'], cjk: true },
  {
    id: 'noto-sans-cjk',
    family: 'Noto Sans CJK JP',
    files: [],
    localNames: ['Noto Sans CJK JP Regular', 'NotoSansCJKjp-Regular'],
    cjk: true,
    download: {
      url: notoCjk('Sans/SubsetOTF/SC/NotoSansSC-Regular.otf'),
      license: 'OFL-1.1',
    },
  },
  {
    id: 'noto-serif-cjk',
    family: 'Noto Serif CJK JP',
    files: [],
    localNames: ['Noto Serif CJK JP Regular', 'NotoSerifCJKjp-Regular'],
    cjk: true,
    download: {
      url: notoCjk('Serif/SubsetOTF/JP/NotoSerifJP-Regular.otf'),
      license: 'OFL-1.1',
    },
  },
  { id: 'ms-gothic', family: 'MS Gothic', files: ['msgothic.ttc'], cjk: true },
  { id: 'ms-mincho', family: 'MS Mincho', files: ['msmincho.ttc'], cjk: true },
  { id: 'meiryo', family: 'Meiryo', files: ['meiryo.ttc'], cjk: true },
  { id: 'yu-mincho', family: 'Yu Mincho', files: ['yumin.ttf'], cjk: true },
  {
    id: 'pmingliu',
    family: 'PMingLiU',
    files: ['mingliu.ttc'],
    member: 'PMingLiU',
    cjk: true,
  },
  {
    id: 'hiragino-sans',
    family: 'Hiragino Sans',
    files: ['ヒラギノ角ゴシック W3.ttc'],
    member: 'Hiragino Sans W3',
    cjk: true,
  },
  {
    id: 'hiragino-mincho-pron',
    family: 'Hiragino Mincho ProN',
    files: ['ヒラギノ明朝 ProN.ttc'],
    member: 'Hiragino Mincho ProN W3',
    cjk: true,
  },
  {
    id: 'pingfang-sc',
    family: 'PingFang SC',
    files: ['PingFangUI.ttc'],
    member: 'PingFang SC',
    variation: { wght: 400 },
    cjk: true,
  },
  {
    id: 'pingfang-tc',
    family: 'PingFang TC',
    files: ['PingFangUI.ttc'],
    member: 'PingFang TC',
    variation: { wght: 400 },
    cjk: true,
  },
  { id: 'songti-sc', family: 'Songti SC', files: ['Songti.ttc'], member: 'Songti SC', cjk: true },
  { id: 'songti-tc', family: 'Songti TC', files: ['Songti.ttc'], member: 'Songti TC', cjk: true },
  {
    id: 'apple-sd-gothic-neo',
    family: 'Apple SD Gothic Neo',
    files: ['AppleSDGothicNeo.ttc'],
    member: 'Apple SD Gothic Neo',
  },
  { id: 'geeza-pro', family: 'Geeza Pro', files: ['GeezaPro.ttc'], script: 'ar' },
  { id: 'thonburi', family: 'Thonburi', files: ['Thonburi.ttc'], script: 'th' },
  { id: 'apple-chancery', family: 'Apple Chancery', files: ['Apple Chancery.ttf'] },
  { id: 'snell-roundhand', family: 'Snell Roundhand', files: ['SnellRoundhand.ttc'] },
  {
    id: 'bradley-hand',
    family: 'Bradley Hand',
    files: ['Bradley Hand Bold.ttf'],
    localNames: ['Bradley Hand Bold', 'BradleyHandITCTT-Bold'],
  },
  { id: 'marker-felt', family: 'Marker Felt', files: ['MarkerFelt.ttc'] },
  { id: 'brush-script-mt', family: 'Brush Script MT', files: ['Brush Script.ttf'] },
  { id: 'microsoft-jhenghei', family: 'Microsoft JhengHei', files: ['msjh.ttc'], cjk: true },
  {
    id: 'noto-serif-cjk-sc',
    family: 'Noto Serif CJK SC',
    files: [],
    localNames: ['Noto Serif CJK SC Regular', 'NotoSerifCJKsc-Regular'],
    cjk: true,
    download: {
      url: notoCjk('Serif/SubsetOTF/SC/NotoSerifSC-Regular.otf'),
      license: 'OFL-1.1',
    },
  },
  {
    id: 'noto-sans-cjk-tc',
    family: 'Noto Sans CJK TC',
    files: [],
    localNames: ['Noto Sans CJK TC Regular', 'NotoSansCJKtc-Regular'],
    cjk: true,
    download: {
      url: notoCjk('Sans/SubsetOTF/TC/NotoSansTC-Regular.otf'),
      license: 'OFL-1.1',
    },
  },
  {
    id: 'noto-serif-cjk-tc',
    family: 'Noto Serif CJK TC',
    files: [],
    localNames: ['Noto Serif CJK TC Regular', 'NotoSerifCJKtc-Regular'],
    cjk: true,
    download: {
      url: notoCjk('Serif/SubsetOTF/TC/NotoSerifTC-Regular.otf'),
      license: 'OFL-1.1',
    },
  },
  {
    id: 'droid-sans-mono',
    family: 'Droid Sans Mono',
    files: [],
    download: { url: AOSP_DROID_MONO, base64: true, license: 'Apache-2.0' },
  },
];

// the ideographs and kana of the ja, zh and zh-Hant letter profiles (only these are measured)
export const CJK_POINTS: readonly number[] = [
  ...new Set(
    [...frequencies.ja, ...frequencies.zh, ...frequencies['zh-Hant']]
      .map((entry) => entry.codePoint)
      .filter((codePoint) => codePoint >= 0x2e80),
  ),
].sort((a, b) => a - b);

export const SCRIPT_RANGES: readonly (readonly [number, number])[] = [
  [0x20, 0x7e],
  [0xa0, 0x24f],
  [0x370, 0x3ff],
  [0x400, 0x4ff],
  [0x531, 0x58a],
  [0x60c, 0x60c],
  [0x61b, 0x61b],
  [0x61f, 0x61f],
  [0x621, 0x652],
  [0x660, 0x669],
  [0xe01, 0xe3a],
  [0xe3f, 0xe5b],
  [0x10d0, 0x10ff],
  [0x1ea0, 0x1ef9],
  [0x2010, 0x2027],
  [0x2030, 0x203a],
  [0x20ac, 0x20ac],
  [0x2116, 0x2116],
  [0x2122, 0x2122],
];
