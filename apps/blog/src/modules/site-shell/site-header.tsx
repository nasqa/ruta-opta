import { getImageProps } from 'next/image';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import onDark from './assets/opta-horizontal-light.svg';
import onLight from './assets/opta-horizontal-mono.svg';
import styles from './site-header.module.css';

// 120 px wide. The mono lockup's ink is fixed (#2B2521): on the dark canvas it vanishes, so dark gets the lockup with the paper-coloured wordmark
const { props: logoProps } = getImageProps({ src: onLight, alt: '', width: 120, loading: 'eager' });
const { props: darkLogoProps } = getImageProps({ src: onDark, alt: '', width: 120 });

// The blog's first shell: the brand and the way home. The landing's header, footer and menu come with the shell workstream
export const SiteHeader = () => {
  const t = useTranslations('Common');

  return (
    <header className={styles.header}>
      {/* The accessible name contains the visible «Ruta Opta» (WCAG 2.5.3), so the logo inside is decorative */}
      <Link href="/blog" prefetch={false} className={styles.brand} aria-label={t('blogHome')}>
        {/* The page follows the system preference (layout.tsx), so the browser's own media query picks the file: one request, no script */}
        <picture>
          <source media="(prefers-color-scheme: dark)" srcSet={darkLogoProps.src} />
          <img {...logoProps} alt="" className={styles.logo} />
        </picture>
        <span className={styles.divider} />
        <span className={`${styles.product} t-label`}>{t('blog')}</span>
      </Link>
    </header>
  );
};
