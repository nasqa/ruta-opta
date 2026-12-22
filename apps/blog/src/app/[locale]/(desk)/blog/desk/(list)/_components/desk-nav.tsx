'use client';

import { usePathname } from '@/i18n/navigation';
import styles from './desk-nav.module.css';

export const DeskNav = ({ label, items }: { label: string; items: { href: string; route: string; name: string }[] }) => {
  const route = usePathname();

  return (
    <nav aria-label={label} className={styles.nav}>
      {items.map(({ href, route: own, name }) => (
        <a key={href} href={href} aria-current={route === own ? 'page' : undefined} className={`${styles.link} t-label`}>
          {name}
        </a>
      ))}
    </nav>
  );
};
