// Theme CSS, in this order: Mantine's layered base, then Opta's tokens, type and fonts, then Trama's scopes and skin, then the one text size that
// depends on the screen, and what a touch screen needs of them all
import '@mantine/core/styles.layer.css';
import '@nasqa/trama-theme-opta/tokens.css';
import '@nasqa/trama-theme-opta/type.css';
import '@nasqa/trama-theme-opta/fonts.css';
import './font-fallbacks.css';
import '@nasqa/trama-react/scopes.css';
import '@nasqa/trama-react/system.css';
import './quiet-action.css';
import './reading-grid.css';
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
import { ThemeRerun, themeScript, themeScriptId } from '@/modules/site-shell';
import { siteUrl } from '@/shared/env';
import { ThemeProvider } from './_components/theme-provider';

export const generateStaticParams = () => routing.locales.map((locale) => ({ locale }));

const canvas = { light: resolved.light['color.surface.canvas'].hex, dark: resolved.dark['color.surface.canvas'].hex };

// The browser's chrome takes the canvas of the scheme the page renders in (themeScript puts a choice made here before these two); color-scheme lets form
// controls and scrollbars follow it, and data-theme narrows it to one (Trama's system.css)
export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: canvas.light },
    { media: '(prefers-color-scheme: dark)', color: canvas.dark },
  ],
  colorScheme: 'light dark',
};

// Netlify's free plan injects a comment wrapped in line breaks into <head>. React fails to hydrate a document whose <head> has text nodes and re-renders it all on the client
const dropHeadWhitespace = 'for (const node of [...document.head.childNodes]) if (node.nodeType === 3 && !node.data.trim()) node.remove()';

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
        <script id={themeScriptId} dangerouslySetInnerHTML={{ __html: themeScript(canvas) }} />
      </head>
      <body>
        <ThemeRerun />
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
