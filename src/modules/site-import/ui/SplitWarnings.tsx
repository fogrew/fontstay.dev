import { useMemo } from 'preact/hooks';
import { type Locale, messagesFor } from '@/common/i18n';
import { auditSplit, type FaceRule, MAX_AUDIT_RULES, MAX_ISSUES } from '@/modules/fallback-fit';

const MAX_CHARACTERS = 120;
const list = (rules: readonly number[]) => rules.map((index) => index + 1).join(', ');
const clip = (text: string) =>
  text.length > MAX_CHARACTERS ? `${text.slice(0, MAX_CHARACTERS)}…` : text;

export function SplitWarnings({ locale, rules }: { locale: Locale; rules: readonly FaceRule[] }) {
  const t = messagesFor(locale);
  const { issues, skipped, capped } = useMemo(() => auditSplit(rules), [rules]);
  if (issues.length === 0 && skipped === 0 && !capped) return null;
  return (
    <div>
      {issues.length > 0 && (
        <>
          <h3 class="ff-heading">{t.split_title()}</h3>
          <p class="ff-muted">{t.split_note()}</p>
        </>
      )}
      <ul class="ff-generator__list">
        {issues.map((issue) => {
          const base = {
            family: issue.family,
            weight: issue.weight,
            style: issue.style,
            characters: clip(issue.characters),
            count: issue.count,
          };
          const first = issue.rules[0] ?? 0;
          const second = issue.rules[1] ?? 0;
          const text =
            issue.kind === 'latin-split'
              ? t.split_latin({ ...base, rules: list(issue.rules) })
              : issue.kind === 'late-real-face'
                ? t.split_late({ ...base, first: first + 1, second: second + 1 })
                : t.split_overlap({ ...base, rules: list(issue.rules) });
          return (
            <li class="ff-generator__item" key={`${issue.kind}-${issue.rules.join('-')}`}>
              {text}
            </li>
          );
        })}
      </ul>
      {capped && <p class="ff-muted">{t.limit_issues({ limit: MAX_ISSUES })}</p>}
      {skipped > 0 && (
        <p class="ff-muted">{t.limit_audit({ count: skipped, limit: MAX_AUDIT_RULES })}</p>
      )}
    </div>
  );
}
