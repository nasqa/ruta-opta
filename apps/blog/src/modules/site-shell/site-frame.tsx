import { getImageProps } from 'next/image';
import { getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import horizon from './assets/footer-horizon.webp';
import horizonDark from './assets/footer-horizon-dark.webp';
import logo from './assets/opta-horizontal-light.svg';
import { currentYear } from './year';
import styles from './site-frame.module.css';

// DUPLICATED from apps/landing/src/modules/site-shell (site-frame.tsx and its CSS): the footer and its reveal. Promoting it to packages/ so
// both apps share one copy needs Santiago's approval (AGENTS.md); until then a change to the landing's footer is made here too.
// Differences from the landing's: no language switch or mobile menu (one locale, a one-line header), no floating WhatsApp button, no
// analytics attributes (the blog measures nothing), no hairlines (a tone in dark, space over the rights), the dark tokens on the band and
// not on the whole footer (the sky fades into the end of a post), a night drawing of the horizon (the landing is light only), and the links to the landing are literal paths because the two apps do not share routing

// The same mark as the header's, with the wordmark in the paper colour for the dark band. Below the fold on every page, so lazy
const { props: logoProps } = getImageProps({ src: logo, alt: '', width: 176, loading: 'lazy' });
// One drawing per scheme: the CSS hides the other, and a hidden lazy image is never fetched. The dark one is the same art at night, its sky cut out
const { props: horizonProps } = getImageProps({ src: horizon, alt: '', sizes: '100vw', loading: 'lazy' });
const { props: horizonDarkProps } = getImageProps({ src: horizonDark, alt: '', sizes: '100vw', loading: 'lazy' });

// The landing's home sections, in page order. /{locale}#{section} is the landing's address, not this app's: no next-intl Link here, which
// would build a blog URL. Plain anchors also never prefetch from a footer that is always in the viewport
const sections = ['about', 'how', 'tourism', 'infancia', 'allies'] as const;
const landingPrivacy = (locale: string) => `/${locale}/privacidad`;

const SiteFooter = async () => {
  const [locale, t, year] = await Promise.all([getLocale(), getTranslations('SiteShell'), currentYear()]);

  return (
    // The band re-resolves the theme's tokens to dark; the horizon above it keeps the page's, so its sky fades into what ends the page
    <footer className={styles.footer}>
      <div className={styles.horizon}>
        <img {...horizonProps} alt="" decoding="async" className={`${styles.horizonArt} ${styles.day}`} />
        <img {...horizonDarkProps} alt="" decoding="async" className={`${styles.horizonArt} ${styles.night}`} />
      </div>
      <div data-theme="dark" className={styles.band}>
        <div className={styles.columns}>
          <div className={styles.brand}>
            {/* Decorative: the line below names Ruta Opta and its foundation */}
            <img {...logoProps} alt="" className={styles.logo} />
            <p className={`${styles.mission} t-body-lg`}>{t('footer.mission')}</p>
            <p className="t-body-sm">{t('footer.initiative')}</p>
          </div>
          <nav aria-labelledby="footer-explore" className={styles.column}>
            <h2 id="footer-explore" className="t-overline">
              {t('footer.explore')}
            </h2>
            {/* list-style: none drops the list role in Safari */}
            <ul role="list" className="t-body-md">
              {sections.map((section) => (
                <li key={section}>
                  <a href={`/${locale}#${section}`}>{t(`sections.${section}`)}</a>
                </li>
              ))}
            </ul>
          </nav>
          <div className={styles.column}>
            <h2 className="t-overline">{t('footer.contact')}</h2>
            <ul role="list" className="t-body-md">
              <li>
                <a className={styles.phone} href={`https://wa.me/${t('footer.whatsappNumber')}`}>
                  {t('footer.whatsapp')}
                </a>
              </li>
              <li>
                <a href={`mailto:${t('footer.infoEmail')}`}>{t('footer.infoEmail')}</a>
              </li>
              <li>
                {/* The glyph is decorative: the link's text already says the network and the handle */}
                <a className={styles.social} href={t('footer.instagramUrl')}>
                  <svg viewBox="0 0 24 24" width="1.25em" height="1.25em" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
                    <path d="M4 8a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z" />
                    <path d="M9 12a3 3 0 1 0 6 0a3 3 0 0 0-6 0" />
                    <path d="M16.5 7.5v.01" />
                  </svg>
                  {t('footer.instagram')}
                </a>
              </li>
              <li>{t('footer.place')}</li>
            </ul>
          </div>
          <div className={styles.column}>
            <h2 className="t-overline">{t('footer.legal')}</h2>
            <ul role="list" className="t-body-md">
              <li>
                <a href={landingPrivacy(locale)}>{t('footer.privacy')}</a>
              </li>
              <li>
                <a href={`mailto:${t('footer.email')}`}>{t('footer.email')}</a>
              </li>
            </ul>
          </div>
        </div>
        <div className={styles.rights}>
          {/* A string, so the year is not formatted as a number (2,026 in English) */}
          <p className="t-body-sm">{t('footer.rights', { year: String(year) })}</p>
        </div>
      </div>
    </footer>
  );
};

// The reveal footer: the page sits on an opaque layer above the footer, which the end of the scroll uncovers where the whole footer fits
export const SiteFrame = ({ children }: { children: ReactNode }) => (
  <>
    <div className={styles.content}>{children}</div>
    <SiteFooter />
  </>
);
