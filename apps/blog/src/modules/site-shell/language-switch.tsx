import type { Locale } from 'next-intl';
import { useLocale, useTranslations } from 'next-intl';
import { Suspense } from 'react';
import { routing } from '@/i18n/routing';
import { paths } from '@/shared/paths';
import { LanguageLinks } from './language-links';
import styles from './language-switch.module.css';

// The landing's switch: this same page in each language, by its code, no flags. Any bar of the blog takes it. On a phone, whose bars have no room for a choice of two, it
// is the one language the page is not in. A page whose address is only known when it is asked for (an invitation) has the two blogs' until then
export const LanguageSwitch = () => {
  const locale = useLocale();
  const t = useTranslations('SiteShell');
  const names = Object.fromEntries(routing.locales.map((language) => [language, t(`languages.${language}`)])) as Record<Locale, string>;
  const homes = Object.fromEntries(routing.locales.map((language) => [language, paths.index(language)])) as Record<Locale, string>;

  return (
    <nav aria-label={t('languageNav')} className={styles.switch}>
      <Suspense fallback={<LanguageLinks current={locale} names={names} hrefs={homes} />}>
        <LanguageLinks current={locale} names={names} />
      </Suspense>
    </nav>
  );
};
