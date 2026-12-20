import { getTranslations } from 'next-intl/server';
import { ActionLink } from '@/modules/reader';
import { ShareButton } from './share-button';
import styles from './view.module.css';

// WhatsApp first, as a plain link: it is how this audience shares (the same wa.me form as the landing's contact link, with the post's address
// in the text). The system share sheet is a small island beside it. Nothing here is tracked: a share is not a conversion, and the blog
// measures no one
export const ShareLinks = async ({ title, url }: { title: string; url: string }) => {
  const t = await getTranslations('Share');

  return (
    <section aria-labelledby="share-heading" className={styles.share}>
      <h2 id="share-heading" className="t-heading-sm">
        {t('heading')}
      </h2>
      <div className={styles.actions}>
        <ActionLink href={`https://wa.me/?text=${encodeURIComponent(`${title} ${url}`)}`} target="_blank" rel="noopener noreferrer">
          {t('whatsapp')}
        </ActionLink>
        <ShareButton label={t('more')} title={title} url={url} />
      </div>
    </section>
  );
};
