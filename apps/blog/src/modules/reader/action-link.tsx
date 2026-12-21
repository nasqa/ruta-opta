import type { ComponentPropsWithoutRef } from 'react';
import styles from './action-link.module.css';

// A link that looks like a button, in Trama's button tokens, so it follows the light and the dark theme with no Mantine component and no
// client JavaScript. `secondary` is the quiet outline; `primary` is the one filled action on a page
export const ActionLink = ({ variant = 'secondary', className, ...props }: ComponentPropsWithoutRef<'a'> & { variant?: 'primary' | 'secondary' }) => (
  <a {...props} className={[styles.link, styles[variant], 't-label', className].filter(Boolean).join(' ')} />
);
