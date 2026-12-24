import { IconBrandWhatsapp, IconCheck, IconLink, IconShare2 } from '@tabler/icons-react';
import { getTranslations } from 'next-intl/server';
import styles from './post-actions.module.css';
import { ReactionsSlot } from './reactions-slot';
import { ShareButton } from './share-button';

// What a reader can do about the post they have just read, in one line that closes it: support it at one end, take it to someone at the other. WhatsApp is a
// plain link, because it is how this audience shares and it needs no script (the same wa.me form as the landing's contact link, with the post's address in the
// text). Beside it, the phone's own share sheet or a copy of the link. Nothing here is tracked: a share is not a conversion, and the blog measures no one.
// The icons are drawn on the server, so none of them reaches the browser as code
export const PostActions = async ({ postId, path, title, url }: { postId: string; path: string; title: string; url: string }) => {
  const t = await getTranslations('Share');

  return (
    <div role="group" aria-label={t('group')} className={styles.actions}>
      <ReactionsSlot postId={postId} path={path} />
      <span className={styles.share}>
        <a className="quiet-action t-label" href={`https://wa.me/?text=${encodeURIComponent(`${title} ${url}`)}`} target="_blank" rel="noopener noreferrer" aria-label={t('whatsappName')}>
          <IconBrandWhatsapp size={20} aria-hidden="true" />
          <span className={styles.brand}>{t('whatsapp')}</span>
        </a>
        <ShareButton
          title={title}
          url={url}
          words={{ share: t('share'), copy: t('copy'), copied: t('copied'), failed: t('failed') }}
          icons={{ share: <IconShare2 size={20} aria-hidden="true" />, copy: <IconLink size={20} aria-hidden="true" />, copied: <IconCheck size={20} aria-hidden="true" /> }}
        />
      </span>
    </div>
  );
};
