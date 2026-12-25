import { getImageProps } from 'next/image';
import { useLocale, useTranslations } from 'next-intl';
import { Fragment } from 'react';
import type { Href } from '@/i18n/coverage';
import { Link } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import logo from './assets/opta-horizontal-mono.svg';
import { blogHref } from './blog';
import { MobileMenu } from './mobile-menu';
import styles from './site-header.module.css';
import { type Tracking, tagged } from './tracking';

// 120 px wide on desktop; the CSS module narrows it to 96 px on phones
const { props: logoProps } = getImageProps({ src: logo, alt: '', width: 120, loading: 'eager' });

type Section = { id: string; label: string };
export type HeaderTracking = Record<'blog' | 'menuBlog', Tracking>;
// The sections and the blog link's attributes come together: a link to the blog with no event fails the policy
type SiteHeaderProps = { href: Href; query?: Record<string, string> } & ({ sections?: undefined; tracking?: undefined } | { sections: Section[]; tracking: HeaderTracking });

// The switch opens this same page in each locale, query included (/confirm's token), so the page passes its own href. A long page
// passes its sections, which become in-page links on wide screens and a menu on phones, and the attributes of the blog link beside them
export const SiteHeader = ({ href, query, sections, tracking }: SiteHeaderProps) => {
  const locale = useLocale();
  const t = useTranslations('SiteShell');

  return (
    <header className={styles.header}>
      {/* The accessible name contains the visible «Ruta Opta» (WCAG 2.5.3), so the logo inside is decorative. No prefetch: this link is in
          view on every page, and prefetching the home would load its form's JS everywhere */}
      <Link href="/" prefetch={false} className={styles.brand} aria-label={t('home')}>
        <img {...logoProps} alt="" className={styles.logo} />
        <span className={styles.divider} />
        <span className={`${styles.product} t-label`}>{t('product')}</span>
      </Link>
      <div className={styles.end}>
        {sections && (
          // Plain links: no client navigation and no JS; hidden below 66em, where they would not fit on one line. The blog is not on this
          // page, so it sits beside the nav that says "on this page", not in it
          <div className={styles.links}>
            <nav aria-label={t('sections.label')} className={styles.sections}>
              {sections.map(({ id, label }) => (
                <a key={id} href={`#${id}`} className={`${styles.section} t-label`}>
                  {label}
                </a>
              ))}
            </nav>
            <a {...tagged(tracking.blog, `${styles.section} t-label`)} href={blogHref(locale)}>
              {t('sections.blog')}
            </a>
          </div>
        )}
        <nav aria-label={t('languageNav')} className={styles.switcher}>
          {routing.locales.map((language, index) => (
            <Fragment key={language}>
              {index > 0 && <span className={styles.dot} />}
              {/* The name starts with the visible code (WCAG 2.5.3) and names the language in itself. next-intl sets hreflang only on a
                  link that changes the locale; the current one gets it here */}
              <Link
                href={{ pathname: href, query }}
                locale={language}
                lang={language}
                hrefLang={language}
                aria-label={`${language.toUpperCase()} ${t(`languages.${language}`)}`}
                aria-current={language === locale ? 'true' : undefined}
                className={`${styles.language} t-label`}
              >
                {language.toUpperCase()}
              </Link>
            </Fragment>
          ))}
        </nav>
        {sections && <MobileMenu sections={sections} label={t('menu')} blog={{ label: t('sections.blog'), href: blogHref(locale), tracking: tracking.menuBlog }} />}
      </div>
    </header>
  );
};
