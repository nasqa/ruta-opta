import type { Locale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { contentLocale, routing } from '@/i18n/routing';
import { paths } from '@/shared/paths';

export const editorLinks = (locale: Locale, id: string) => ({
  desk: paths.desk(locale),
  // Where the post's own screen goes once it is in the trash: the desk, which offers to undo it
  trashed: `${paths.desk(locale)}?deshacer=${id}`,
  self: paths.deskPost(locale, id),
  preview: paths.deskPreview(locale, id),
  // The post's page is in the language it is written in, whatever the desk's
  live: paths.post(contentLocale, 'slug-placeholder'),
  // In its own tab, back to the desk: the one with the text stays as it is
  signIn: paths.signIn(locale, paths.desk(locale)),
});

// The same screen in the other language, for the "…" of the writing bars. `blank` is a sheet nothing was written on, which has no address of its own yet
export const editorLanguage = async (locale: Locale, id: string, query = '') => {
  const language = routing.locales.find((each) => each !== locale) ?? locale;
  const t = await getTranslations('SiteShell');

  return { language, name: t(`languages.${language}`), self: `${paths.deskPost(language, id)}${query}`, blank: paths.deskNew(language) };
};
