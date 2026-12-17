import { Button } from '@mantine/core';
import { useTranslations } from 'next-intl';
import { allyRoutes, eventProps } from '@/modules/analytics/server';
import { mailtoHref, whatsappHref } from './contact-links';
import layout from './layout.module.css';
import styles from './allies.module.css';

export const Allies = () => {
  const t = useTranslations('Prelaunch');
  const address = t('allies.email.address');
  const number = t('allies.whatsapp.number');

  return (
    <section id="allies" className={`${layout.band} ${layout.subtle}`} aria-labelledby="allies-title">
      <div className={`${layout.inner} ${styles.layout}`}>
        <div className={styles.intro}>
          <h2 id="allies-title" className="t-heading-lg">
            {t('allies.title')}
          </h2>
          <p className="t-body-lg">{t('allies.text')}</p>
        </div>
        {/* list-style: none drops the list role in Safari */}
        <ul role="list" aria-labelledby="allies-title" className={styles.routes}>
          {allyRoutes.map((route) => {
            const label = t(`allies.routes.${route}.label`);
            const cta = t(`allies.routes.${route}.cta`);
            return (
              <li key={route} className={styles.route}>
                <h3 className="t-heading-md">{label}</h3>
                <p className="t-body-md">{t(`allies.routes.${route}.offer`)}</p>
                <div className={styles.routeActions}>
                  <Button
                    {...eventProps(`ally-${route}-whatsapp`)}
                    component="a"
                    href={whatsappHref(number, t(`allies.routes.${route}.message`))}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={t('allies.whatsapp.opensNewTab', { label: cta })}
                  >
                    {cta}
                  </Button>
                  <a
                    {...eventProps(`ally-${route}-email`, `${styles.byEmail} t-body-md`)}
                    href={mailtoHref(address, t(`allies.routes.${route}.subject`))}
                    aria-label={t('allies.byEmailFor', { label: t('allies.byEmail'), route: label })}
                  >
                    {t('allies.byEmail')}
                  </a>
                </div>
              </li>
            );
          })}
        </ul>
        <p className={`${styles.ask} t-body-md`}>{t('allies.ask')}</p>
      </div>
    </section>
  );
};
