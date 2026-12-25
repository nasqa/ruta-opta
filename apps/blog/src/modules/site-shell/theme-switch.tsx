import { useTranslations } from 'next-intl';
import { ThemeChoices, type ThemeChoice } from './theme-choices';
import styles from './theme-switch.module.css';

// 24 px strokes in the text's colour: a disc half full, a sun and a moon
const paths = {
  auto: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 3v18M12 8l5.5-3.5M12 13l8.5-5M12 18l8.5-5',
  light: 'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  dark: 'M20 14.5A8.5 8.5 0 0 1 9.5 4A8.5 8.5 0 1 0 20 14.5z',
};

// Automatic, light or dark, in one control of 44 px for any bar of the blog, or with `open` the three choices in sight, for a sheet or a menu that has room for them. It
// stays hidden where the root layout's script did not run
export const ThemeSwitch = ({ open = false }: { open?: boolean }) => {
  const t = useTranslations('SiteShell.theme');
  const option = (choice: ThemeChoice) => ({
    label: t(choice),
    state: t('state', { choice: t(choice) }),
    icon: (
      <svg viewBox="0 0 24 24" className={styles.icon} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d={paths[choice]} />
      </svg>
    ),
  });

  return <ThemeChoices open={open} title={t('title')} options={{ auto: option('auto'), light: option('light'), dark: option('dark') }} />;
};
