import am from '../../../messages/am.json';
import ar from '../../../messages/ar.json';
import bn from '../../../messages/bn.json';
import el from '../../../messages/el.json';
import en from '../../../messages/en.json';
import es from '../../../messages/es.json';
import gu from '../../../messages/gu.json';
import he from '../../../messages/he.json';
import hi from '../../../messages/hi.json';
import hy from '../../../messages/hy.json';
import ja from '../../../messages/ja.json';
import km from '../../../messages/km.json';
import kn from '../../../messages/kn.json';
import ko from '../../../messages/ko.json';
import lo from '../../../messages/lo.json';
import ml from '../../../messages/ml.json';
import pa from '../../../messages/pa.json';
import pt from '../../../messages/pt.json';
import ru from '../../../messages/ru.json';
import si from '../../../messages/si.json';
import ta from '../../../messages/ta.json';
import te from '../../../messages/te.json';
import th from '../../../messages/th.json';
import uk from '../../../messages/uk.json';
import vi from '../../../messages/vi.json';
import zh from '../../../messages/zh.json';
import zh_Hant from '../../../messages/zh-Hant.json';
import type { Locale } from './paraglide/runtime.js';

type MessageKey = Exclude<keyof typeof en, '$schema'>;

export const catalogs = {
  en,
  ru,
  ar,
  es,
  pt,
  vi,
  th,
  el,
  zh,
  ja,
  he,
  hi,
  bn,
  ta,
  ko,
  'zh-Hant': zh_Hant,
  km,
  te,
  gu,
  pa,
  kn,
  ml,
  si,
  am,
  hy,
  lo,
  uk,
} satisfies Record<Locale, Record<MessageKey, string>>;
