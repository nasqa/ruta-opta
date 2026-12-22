import type { Locale } from 'next-intl';
import { paths } from '@/shared/paths';

export const editorLinks = (locale: Locale, id: string) => ({
  desk: paths.desk(locale),
  // Where the post's own screen goes once it is in the trash: the desk, which offers to undo it
  trashed: `${paths.desk(locale)}?deshacer=${id}`,
  self: paths.deskPost(locale, id),
  preview: paths.deskPreview(locale, id),
  live: paths.post(locale, 'slug-placeholder'),
  // In its own tab, back to the desk: the one with the text stays as it is
  signIn: paths.signIn(locale, paths.desk(locale)),
});
