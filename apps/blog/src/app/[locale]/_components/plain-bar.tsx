import { ThemeSwitch } from '@/modules/site-shell';
import styles from './plain-bar.module.css';

// The top of a screen that has no bar of its own (a question of the desk, the page that is not there): light and dark, where every other page has them
export const PlainBar = () => (
  <header className={styles.bar}>
    <ThemeSwitch />
  </header>
);
