import type { Download } from './metrics-sources';

const GOOGLE_FONTS = 'bd8f81ddb5c74d5c8897b36ad88b440266245103';
const noto = (path: string): Download => ({
  url: `https://raw.githubusercontent.com/google/fonts/${GOOGLE_FONTS}/ofl/${path}`,
  license: 'OFL-1.1',
});

export interface ScriptSource {
  id: string;
  family: string;
  aliases?: readonly string[];
  files: readonly string[];
  member?: string;
  download?: Download;
}

export const SCRIPT_SOURCES: readonly ScriptSource[] = [
  { id: 'segoe-ui', family: 'Segoe UI', files: ['segoeui.ttf'] },
  { id: 'tahoma', family: 'Tahoma', files: ['tahoma.ttf'] },
  { id: 'arial', family: 'Arial', files: ['arial.ttf'] },
  { id: 'nirmala-ui', family: 'Nirmala UI', files: ['Nirmala.ttc'] },
  { id: 'myanmar-text', family: 'Myanmar Text', files: ['mmrtext.ttf'] },
  { id: 'sylfaen', family: 'Sylfaen', files: ['sylfaen.ttf'] },
  { id: 'leelawadee-ui', family: 'Leelawadee UI', files: ['LeelawUI.ttf'] },
  { id: 'yu-gothic', family: 'Yu Gothic', files: ['YuGothR.ttc'] },
  { id: 'ms-gothic', family: 'MS Gothic', files: ['msgothic.ttc'] },
  { id: 'malgun-gothic', family: 'Malgun Gothic', files: ['malgun.ttf'] },
  { id: 'microsoft-yahei', family: 'Microsoft YaHei', files: ['msyh.ttc'] },
  { id: 'simsun', family: 'SimSun', files: ['simsun.ttc'] },
  { id: 'microsoft-jhenghei', family: 'Microsoft JhengHei', files: ['msjh.ttc'] },
  { id: 'meiryo', family: 'Meiryo', files: ['meiryo.ttc'] },
  { id: 'ms-mincho', family: 'MS Mincho', files: ['msmincho.ttc'] },
  { id: 'yu-mincho', family: 'Yu Mincho', files: ['yumin.ttf'] },
  { id: 'pmingliu', family: 'PMingLiU', files: ['mingliu.ttc'], member: 'PMingLiU' },
  { id: 'geeza-pro', family: 'Geeza Pro', files: ['GeezaPro.ttc'] },
  { id: 'arial-hebrew', family: 'Arial Hebrew', files: ['ArialHB.ttc'] },
  { id: 'thonburi', family: 'Thonburi', files: ['Thonburi.ttc'] },
  {
    id: 'hiragino-sans',
    family: 'Hiragino Sans',
    files: ['ヒラギノ角ゴシック W3.ttc'],
    member: 'Hiragino Sans W3',
  },
  { id: 'apple-sd-gothic-neo', family: 'Apple SD Gothic Neo', files: ['AppleSDGothicNeo.ttc'] },
  { id: 'pingfang-sc', family: 'PingFang SC', files: ['PingFangUI.ttc'], member: 'PingFang SC' },
  { id: 'pingfang-tc', family: 'PingFang TC', files: ['PingFangUI.ttc'], member: 'PingFang TC' },
  { id: 'helvetica', family: 'Helvetica', files: ['Helvetica.ttc'] },
  { id: 'helvetica-neue', family: 'Helvetica Neue', files: ['HelveticaNeue.ttc'] },
  { id: 'mshtakan', family: 'Mshtakan', files: ['Mshtakan.ttc'] },
  { id: 'arial-unicode-ms', family: 'Arial Unicode MS', files: ['Arial Unicode.ttf'] },
  {
    id: 'devanagari-sangam-mn',
    family: 'Devanagari Sangam MN',
    files: ['Devanagari Sangam MN.ttc'],
  },
  { id: 'bangla-sangam-mn', family: 'Bangla Sangam MN', files: ['Bangla Sangam MN.ttc'] },
  { id: 'tamil-sangam-mn', family: 'Tamil Sangam MN', files: ['Tamil Sangam MN.ttc'] },
  { id: 'gujarati-sangam-mn', family: 'Gujarati Sangam MN', files: ['Gujarati Sangam MN.ttc'] },
  { id: 'gurmukhi-sangam-mn', family: 'Gurmukhi Sangam MN', files: ['Gurmukhi Sangam MN.ttc'] },
  { id: 'telugu-sangam-mn', family: 'Telugu Sangam MN', files: ['Telugu Sangam MN.ttc'] },
  { id: 'kannada-sangam-mn', family: 'Kannada Sangam MN', files: ['Kannada Sangam MN.ttc'] },
  { id: 'malayalam-sangam-mn', family: 'Malayalam Sangam MN', files: ['Malayalam Sangam MN.ttc'] },
  { id: 'sinhala-sangam-mn', family: 'Sinhala Sangam MN', files: ['Sinhala Sangam MN.ttc'] },
  { id: 'khmer-sangam-mn', family: 'Khmer Sangam MN', files: ['Khmer Sangam MN.ttf'] },
  { id: 'lao-sangam-mn', family: 'Lao Sangam MN', files: ['Lao Sangam MN.ttf'] },
  { id: 'myanmar-sangam-mn', family: 'Myanmar Sangam MN', files: ['Myanmar Sangam MN.ttc'] },
  {
    id: 'noto-sans-arabic',
    family: 'Noto Sans Arabic',
    files: [],
    download: noto('notosansarabic/NotoSansArabic%5Bwdth%2Cwght%5D.ttf'),
  },
  {
    id: 'noto-naskh-arabic',
    family: 'Noto Naskh Arabic',
    files: [],
    download: noto('notonaskharabic/NotoNaskhArabic%5Bwght%5D.ttf'),
  },
  {
    id: 'noto-sans-hebrew',
    family: 'Noto Sans Hebrew',
    files: [],
    download: noto('notosanshebrew/NotoSansHebrew%5Bwdth%2Cwght%5D.ttf'),
  },
  {
    id: 'noto-sans-devanagari',
    family: 'Noto Sans Devanagari',
    files: [],
    download: noto('notosansdevanagari/NotoSansDevanagari%5Bwdth%2Cwght%5D.ttf'),
  },
  {
    id: 'noto-sans-thai',
    family: 'Noto Sans Thai',
    files: [],
    download: noto('notosansthai/NotoSansThai%5Bwdth%2Cwght%5D.ttf'),
  },
  {
    id: 'noto-sans-bengali',
    family: 'Noto Sans Bengali',
    files: [],
    download: noto('notosansbengali/NotoSansBengali%5Bwdth%2Cwght%5D.ttf'),
  },
  {
    id: 'noto-sans-tamil',
    family: 'Noto Sans Tamil',
    files: [],
    download: noto('notosanstamil/NotoSansTamil%5Bwdth%2Cwght%5D.ttf'),
  },
  {
    id: 'noto-sans-gujarati',
    family: 'Noto Sans Gujarati',
    files: [],
    download: noto('notosansgujarati/NotoSansGujarati%5Bwdth%2Cwght%5D.ttf'),
  },
  {
    id: 'noto-sans-gurmukhi',
    family: 'Noto Sans Gurmukhi',
    files: [],
    download: noto('notosansgurmukhi/NotoSansGurmukhi%5Bwdth%2Cwght%5D.ttf'),
  },
  {
    id: 'noto-sans-kannada',
    family: 'Noto Sans Kannada',
    files: [],
    download: noto('notosanskannada/NotoSansKannada%5Bwdth%2Cwght%5D.ttf'),
  },
  {
    id: 'noto-sans-malayalam',
    family: 'Noto Sans Malayalam',
    files: [],
    download: noto('notosansmalayalam/NotoSansMalayalam%5Bwdth%2Cwght%5D.ttf'),
  },
  {
    id: 'noto-sans-telugu',
    family: 'Noto Sans Telugu',
    files: [],
    download: noto('notosanstelugu/NotoSansTelugu%5Bwdth%2Cwght%5D.ttf'),
  },
  {
    id: 'noto-sans-sinhala',
    family: 'Noto Sans Sinhala',
    files: [],
    download: noto('notosanssinhala/NotoSansSinhala%5Bwdth%2Cwght%5D.ttf'),
  },
  {
    id: 'noto-sans-khmer',
    family: 'Noto Sans Khmer',
    files: [],
    download: noto('notosanskhmer/NotoSansKhmer%5Bwdth%2Cwght%5D.ttf'),
  },
  {
    id: 'noto-sans-lao',
    family: 'Noto Sans Lao',
    files: [],
    download: noto('notosanslao/NotoSansLao%5Bwdth%2Cwght%5D.ttf'),
  },
  {
    id: 'noto-sans-myanmar',
    family: 'Noto Sans Myanmar',
    files: [],
    download: noto('notosansmyanmar/NotoSansMyanmar%5Bwdth%2Cwght%5D.ttf'),
  },
  {
    id: 'noto-sans-georgian',
    family: 'Noto Sans Georgian',
    files: [],
    download: noto('notosansgeorgian/NotoSansGeorgian%5Bwdth%2Cwght%5D.ttf'),
  },
  {
    id: 'noto-sans-armenian',
    family: 'Noto Sans Armenian',
    files: [],
    download: noto('notosansarmenian/NotoSansArmenian%5Bwdth%2Cwght%5D.ttf'),
  },
  {
    id: 'noto-sans-jp',
    family: 'Noto Sans JP',
    aliases: ['Noto Sans CJK JP'],
    files: [],
    download: noto('notosansjp/NotoSansJP%5Bwght%5D.ttf'),
  },
  {
    id: 'noto-sans-kr',
    family: 'Noto Sans KR',
    aliases: ['Noto Sans CJK KR'],
    files: [],
    download: noto('notosanskr/NotoSansKR%5Bwght%5D.ttf'),
  },
  {
    id: 'noto-sans-sc',
    family: 'Noto Sans SC',
    aliases: ['Noto Sans CJK SC'],
    files: [],
    download: noto('notosanssc/NotoSansSC%5Bwght%5D.ttf'),
  },
  {
    id: 'noto-sans-tc',
    family: 'Noto Sans TC',
    aliases: ['Noto Sans CJK TC'],
    files: [],
    download: noto('notosanstc/NotoSansTC%5Bwght%5D.ttf'),
  },
];
