import { useLocale, useTranslations } from 'next-intl';
import { paths } from '@/shared/paths';
import type { PostTerm } from './dto';
import styles from './term-chips.module.css';

// Topics, then territories (the DTO is already in that order, the primary topic first). Only a term whose own page is indexable is a link:
// a chip never lands a reader on a page of one post
export const TermChips = ({ terms }: { terms: PostTerm[] }) => {
  const locale = useLocale();
  const t = useTranslations('Term');
  const groups = (['topic', 'territory'] as const).map((kind) => ({ kind, items: terms.filter((term) => term.kind === kind) })).filter(({ items }) => items.length > 0);

  return (
    <div className={styles.groups}>
      {groups.map(({ kind, items }) => (
        <ul key={kind} role="list" aria-label={t(`${kind}Plural`)} className={styles.chips}>
          {items.map((term) => (
            <li key={term.id}>
              {term.live ? (
                <a href={kind === 'topic' ? paths.topic(locale, term.slug) : paths.territory(locale, term.slug)} className={`${styles.chip} ${styles.link} t-label`}>
                  {term.name}
                </a>
              ) : (
                <span className={`${styles.chip} t-label`}>{term.name}</span>
              )}
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
};
