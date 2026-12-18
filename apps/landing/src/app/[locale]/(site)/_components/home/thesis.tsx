import { useTranslations } from 'next-intl';
import { MediaPicture, mediaOn } from '@/modules/site-shell';
import layout from './layout.module.css';
import styles from './thesis.module.css';

const approach = ['listen', 'recognize', 'connect', 'decide'] as const;

// The page's pause, and the header's "who we are": why Ruta Opta exists, in the founder's own words, and how it understands the work: four orientations, described and never promised.
// With the media on, a photo of a session sits beside them (decision 0006)
export const Thesis = () => {
  const t = useTranslations('Prelaunch');

  return (
    <section id="about" className={`${layout.band} ${layout.subtle}`} aria-labelledby="thesis-title">
      <div className={`${layout.inner} ${styles.layout}`}>
        <h2 id="thesis-title" className={`${styles.title} t-display-md`}>
          {t('thesis.title')}
        </h2>
        <div className={styles.text}>
          <p className="t-body-lg">{t('thesis.text')}</p>
          <p className="t-body-lg">{t('thesis.text2')}</p>
        </div>
        <figure className={styles.stance}>
          {/* A signed statement approved by its author, not a quotation of something she said: no blockquote */}
          <div className={`${styles.quote} t-heading-sm`}>
            <p>{t('thesis.stance')}</p>
          </div>
          <figcaption className="t-label">{t('thesis.stanceAuthor')}</figcaption>
        </figure>
        <div className={mediaOn ? `${styles.foot} ${styles.withPhoto}` : styles.foot}>
          {mediaOn && (
            <figure className={styles.photo}>
              <MediaPicture id="method" crop="3x2" sizes="(min-width: 62em) 28rem, (min-width: 48em) 48rem, 100vw" alt={t('media.method')} className={styles.picture} />
            </figure>
          )}
          <div className={styles.approach}>
            <p id="thesis-approach" className={`${styles.approachLabel} t-label`}>
              {t('thesis.approachLabel')}
            </p>
            {/* list-style: none drops the list role in Safari */}
            <ul role="list" aria-labelledby="thesis-approach" className={styles.list}>
              {approach.map((item) => (
                <li key={item} className={styles.item}>
                  <h3 className="t-heading-md">{t(`thesis.approach.${item}.title`)}</h3>
                  <p className="t-body-md">{t(`thesis.approach.${item}.text`)}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
};
