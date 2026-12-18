import { Button } from '@mantine/core';
import { useTranslations } from 'next-intl';
import { eventProps } from '@/modules/analytics/server';
import { MediaPicture, mediaOn } from '@/modules/site-shell';
import { mailtoHref, whatsappHref } from './contact-links';
import layout from './layout.module.css';
import styles from './infancia.module.css';

// An editorial band with one photo of a session, served from the media host only when the media are on (decision 0006): the children
// in it are identifiable, so it follows the privacy actions in docs/privacy/register.json and is removed when a family asks.
// Its one call to action is for adults (families and institutions) and collects nothing: it opens a written WhatsApp message or e-mail
export const Infancia = () => {
  const t = useTranslations('Prelaunch');
  const address = t('allies.email.address');
  const cta = t('infancia.cta');

  return (
    <section id="infancia" className={`${layout.band} ${layout.canvas} ${styles.band}`} aria-labelledby="infancia-title">
      <div className={layout.inner}>
        <div className={mediaOn ? `${styles.layout} ${styles.withPhoto}` : styles.layout}>
          <h2 id="infancia-title" className="t-heading-lg">
            {t('infancia.title')}
          </h2>
          <div className={styles.body}>
            <p className="t-body-lg">{t('infancia.text')}</p>
            <p className={`${styles.audience} t-label`}>{t('infancia.audience')}</p>
            <div className={styles.actions}>
              <Button
                {...eventProps('infancia-whatsapp')}
                component="a"
                href={whatsappHref(t('allies.whatsapp.number'), t('infancia.message'))}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t('allies.whatsapp.opensNewTab', { label: cta })}
              >
                {cta}
              </Button>
              <a
                {...eventProps('infancia-email', `${styles.byEmail} t-body-md`)}
                href={mailtoHref(address, t('infancia.subject'))}
                aria-label={t('allies.byEmailFor', { label: t('allies.byEmail'), route: t('infancia.title') })}
              >
                {t('allies.byEmail')}
              </a>
            </div>
          </div>
          {mediaOn && (
            <figure className={styles.photo}>
              <MediaPicture id="infancia" crop="3x2" sizes="(min-width: 62em) 36rem, 100vw" alt={t('media.infancia')} className={styles.picture} />
            </figure>
          )}
        </div>
      </div>
    </section>
  );
};
