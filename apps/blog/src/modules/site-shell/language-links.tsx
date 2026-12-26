'use client';

import type { Locale } from 'next-intl';
import { Fragment, type MouseEvent } from 'react';
import { inLanguage } from '@/i18n/in-language';
import { useAddress } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import styles from './language-switch.module.css';

type Props = { current: Locale; names: Record<Locale, string> };

// The query is only in the browser (reading it while the page is drawn would take the page out of the cache): it joins the address at the press
const withQuery = (language: Locale) => ({ currentTarget }: MouseEvent<HTMLAnchorElement>) => {
  currentTarget.href = inLanguage(`${window.location.pathname}${window.location.search}`, language);
};

const Links = ({ current, names, hrefs, onPress }: Props & { hrefs: Record<Locale, string>; onPress?: typeof withQuery }) =>
  routing.locales.map((language, index) => (
    <Fragment key={language}>
      {index > 0 && <span className={styles.dot} />}
      {/* The name starts with the visible code (WCAG 2.5.3) and says the language in itself. A plain link: the whole document changes language */}
      <a
        href={hrefs[language]}
        lang={language}
        hrefLang={language}
        aria-label={`${language.toUpperCase()} ${names[language]}`}
        aria-current={language === current ? 'true' : undefined}
        className={`${styles.language} t-label`}
        onClick={onPress?.(language)}
      >
        {language.toUpperCase()}
      </a>
    </Fragment>
  ));

const LinksHere = (props: Props) => {
  const address = useAddress();
  const hrefs = Object.fromEntries(routing.locales.map((language) => [language, inLanguage(address, language)])) as Record<Locale, string>;

  return <Links {...props} hrefs={hrefs} onPress={withQuery} />;
};

export const LanguageLinks = ({ hrefs, ...props }: Props & { hrefs?: Record<Locale, string> }) => (hrefs ? <Links {...props} hrefs={hrefs} /> : <LinksHere {...props} />);
