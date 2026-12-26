import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { paths } from '@/shared/paths';
import { AccountLink } from './account-link';
import { LanguageSwitch } from './language-switch';
import { SiteBar } from './site-bar';
import styles from './site-header.module.css';
import { ThemeSwitch } from './theme-switch';

// The blog's first shell: the brand, which leads to the landing, the way to the blog's own list, and the way in. The landing's header, footer and
// menu come with the shell workstream
export const SiteHeader = () => {
  const locale = useLocale();
  const t = useTranslations('SiteShell');
  const common = useTranslations('Common');
  const account = useTranslations('Account');
  const desk = useTranslations('Desk');

  return (
    // The second class is react-remove-scroll's (Mantine's dialogs): when one takes the page's scrollbar away, a fixed bar keeps its width with it
    <SiteBar className={`${styles.header} right-scroll-bar-position`}>
      <div className={styles.brand}>
        {/* The landing is the other app: a plain anchor loads it whole, where next-intl's Link would build a blog URL, and a prefetch would be a request
            outside /blog-static and /es/blog. The logo has no text of its own, so the link's name says where it goes */}
        <a href={paths.landingHome(locale)} className={styles.home} aria-label={t('home')}>
          <span className={styles.logo} />
        </a>
        <Link href="/blog" prefetch={false} className={`${styles.product} t-label`}>
          {common('blog')}
        </Link>
      </div>
      {/* The page is cached and the same for everyone, so it leaves the server saying "Entrar"; the island asks who is there once the page has loaded */}
      <div className={styles.end}>
        <LanguageSwitch />
        <ThemeSwitch />
        <AccountLink
          className={`${styles.account} t-label`}
          choices={{
            none: { href: paths.signIn(locale), label: t('signIn') },
            reader: { href: paths.account(locale), label: account('title') },
            writer: { href: paths.desk(locale), label: desk('title') },
          }}
        />
      </div>
    </SiteBar>
  );
};
