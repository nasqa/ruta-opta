// Theme CSS, in this order: Mantine's layered base, then Opta's tokens, type and fonts, then Trama's scopes and skin, then the one text size that
// depends on the screen, and what a touch screen needs of them all
import '@mantine/core/styles.layer.css';
import '@nasqa/trama-theme-opta/tokens.css';
import '@nasqa/trama-theme-opta/type.css';
import '@nasqa/trama-theme-opta/fonts.css';
import '@nasqa/trama-react/scopes.css';
import '@nasqa/trama-react/system.css';
import './reading-type.css';
import './touch.css';
import { mantineHtmlProps } from '@mantine/core';
import { theme } from '@nasqa/trama-theme-opta';
import resolved from '@nasqa/trama-theme-opta/tokens.resolved.json' with { type: 'json' };
import comfortaa from '@nasqa/trama-theme-opta/fonts/comfortaa-latin-wght-normal.woff2';
import inter from '@nasqa/trama-theme-opta/fonts/inter-latin-opsz-normal.woff2';
import type { Metadata, Viewport } from 'next';
import { preload } from 'react-dom';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import { routing } from '@/i18n/routing';
import { siteUrl } from '@/shared/env';
import { ThemeProvider } from './_components/theme-provider';

export const generateStaticParams = () => routing.locales.map((locale) => ({ locale }));

// The browser's chrome takes the canvas of the scheme the page renders in; color-scheme lets form controls and scrollbars follow it
export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: resolved.light['color.surface.canvas'].hex },
    { media: '(prefers-color-scheme: dark)', color: resolved.dark['color.surface.canvas'].hex },
  ],
  colorScheme: 'light dark',
};

// Netlify's free plan injects a comment wrapped in line breaks into <head>. React fails to hydrate a document whose <head> has text nodes and re-renders it all on the client
const dropHeadWhitespace = 'for (const node of [...document.head.childNodes]) if (node.nodeType === 3 && !node.data.trim()) node.remove()';

// Light or dark from the system preference, with no cookie and no storage. Trama's tokens switch on data-theme and Mantine's own styles on
// data-mantine-color-scheme; both are set while the HTML parses, before first paint, and follow the preference when it changes. Without
// JavaScript the server's light stays, which is a readable page
const followColorScheme =
  "const media = matchMedia('(prefers-color-scheme: dark)'); const set = () => { const scheme = media.matches ? 'dark' : 'light'; document.documentElement.dataset.theme = scheme; document.documentElement.dataset.mantineColorScheme = scheme; }; set(); media.addEventListener('change', set);";

// A page sets only its own title and the template adds the site name; pages without one, such as the 404, get the default
export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations('Site');

  return { metadataBase: siteUrl(), title: { default: t('name'), template: t('titleTemplate', { page: '%s' }) }, description: t('description') };
};

const LocaleLayout = async ({ children }: LayoutProps<'/[locale]'>) => {
  const locale = await getLocale();
  const { Common } = await getMessages();
  const t = await getTranslations('Common');
  // The fonts download alongside the CSS instead of after it (React adds the crossorigin a font preload needs)
  [comfortaa, inter].forEach((font) => preload(font, { as: 'font', type: 'font/woff2' }));

  return (
    <html lang={locale} data-theme="light" {...mantineHtmlProps}>
      <head>
        {/* Run while the HTML parses, before React hydrates */}
        <script dangerouslySetInnerHTML={{ __html: dropHeadWhitespace }} />
        <script dangerouslySetInnerHTML={{ __html: followColorScheme }} />
      </head>
      <body>
        {/* Client islands get only the namespaces they use */}
        <NextIntlClientProvider messages={{ Common }}>
          <ThemeProvider theme={theme} labels={{ close: t('close') }}>
            {children}
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
};

export default LocaleLayout;
