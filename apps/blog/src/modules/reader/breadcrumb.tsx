import { useTranslations } from 'next-intl';
import styles from './breadcrumb.module.css';

export type Crumb = { name: string; href?: string };

// The visible trail: its items are the BreadcrumbList in the page's JSON-LD, built from the same array. The last one is the page itself
export const Breadcrumb = ({ crumbs }: { crumbs: Crumb[] }) => {
  const t = useTranslations('Breadcrumb');

  return (
    <nav aria-label={t('label')} className={styles.trail} data-trail="">
      <ol role="list" className="t-body-sm">
        {crumbs.map(({ name, href }, index) => (
          <li key={name}>
            {href && index < crumbs.length - 1 ? <a href={href}>{name}</a> : <span aria-current={index === crumbs.length - 1 ? 'page' : undefined}>{name}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
};
