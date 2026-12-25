import { useLocale, useTranslations } from 'next-intl';
import { paths } from '@/shared/paths';
import type { PostTerm } from './dto';
import styles from './term-line.module.css';

// "HISTORIA · TURISMO · QUINDÍO": what the post is and what it is about, in the one quiet line over its title. Topics, then territories (the DTO is already in that
// order, the primary topic first). Only a term whose own page is indexable is a link: it never lands a reader on a page of one post. The term the trail
// over the line already names (inTrail) is marked: it is drawn only where the trail is not (article-opening.module.css), so it is never said twice
export const TermLine = ({ format, terms, inTrail }: { format: string; terms: PostTerm[]; inTrail?: string }) => {
  const locale = useLocale();
  const t = useTranslations('Term');
  const groups = (['topic', 'territory'] as const).map((kind) => ({ kind, items: terms.filter((term) => term.kind === kind) })).filter(({ items }) => items.length > 0);

  return (
    <div className={`${styles.line} t-overline`}>
      <span className={styles.part}>{format}</span>
      {groups.map(({ kind, items }) => (
        <ul key={kind} role="list" aria-label={t(`${kind}Plural`)} className={styles.group} data-trail-twin={items.every((term) => term.id === inTrail) ? '' : undefined}>
          {items.map((term) => (
            <li key={term.id} lang={term.locale === locale ? undefined : term.locale} className={styles.part} data-trail-twin={term.id === inTrail ? '' : undefined}>
              {term.live ? <a href={kind === 'topic' ? paths.topic(locale, term.slug) : paths.territory(locale, term.slug)}>{term.name}</a> : term.name}
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
};
