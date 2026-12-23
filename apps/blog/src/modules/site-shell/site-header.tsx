import { getImageProps } from 'next/image';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { paths } from '@/shared/paths';
import onDark from './assets/opta-horizontal-light.svg';
import onLight from './assets/opta-horizontal-mono.svg';
import styles from './site-header.module.css';

// 120 px wide. The mono lockup's ink is fixed (#2B2521): on the dark canvas it vanishes, so dark gets the lockup with the paper-coloured wordmark
const { props: logoProps } = getImageProps({ src: onLight, alt: '', width: 120, loading: 'eager' });
const { props: darkLogoProps } = getImageProps({ src: onDark, alt: '', width: 120 });

// The blog's first shell: the brand, which leads to the landing, the way to the blog's own list, and the way in. The landing's header, footer and
// menu come with the shell workstream
export const SiteHeader = () => {
  const locale = useLocale();
  const t = useTranslations('SiteShell');
  const common = useTranslations('Common');

  return (
    <header className={styles.header}>
      <div className={styles.brand}>
        {/* The landing is the other app: a plain anchor loads it whole, where next-intl's Link would build a blog URL, and a prefetch would be a request
            outside /blog-static and /es/blog. The logo has no text of its own, so the link's name says where it goes */}
        <a href={paths.landingHome(locale)} className={styles.home} aria-label={t('home')}>
          {/* The page follows the system preference (layout.tsx), so the browser's own media query picks the file: one request, no script */}
          <picture>
            <source media="(prefers-color-scheme: dark)" srcSet={darkLogoProps.src} />
            <img {...logoProps} alt="" className={styles.logo} />
          </picture>
        </a>
        <span className={styles.divider} />
        <Link href="/blog" prefetch={false} className={`${styles.product} t-label`}>
          {common('blog')}
        </Link>
      </div>
      {/* The same static link for everyone, so no page reads the session to draw it and every page stays cached: the sign-in page sends someone
          already signed in to their account, or to the desk if they publish */}
      <Link href="/blog/sign-in" prefetch={false} className={`${styles.account} t-label`}>
        {t('signIn')}
      </Link>
    </header>
  );
};
