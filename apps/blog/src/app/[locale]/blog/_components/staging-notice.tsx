import { useTranslations } from 'next-intl';
import { isStaging } from '@/shared/env';
import styles from './staging-notice.module.css';

// Tells whoever opens staging that it is not the real site. The landing has its own copy (apps/landing/src/app/[locale]/(site)/_components)
export const StagingNotice = () => {
  const t = useTranslations('Staging');

  return isStaging() ? <p className={`${styles.notice} t-body-sm`}>{t('notice')}</p> : null;
};
