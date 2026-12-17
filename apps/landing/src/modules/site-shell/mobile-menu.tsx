'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './site-header.module.css';

type MobileMenuProps = { sections: { id: string; label: string }[]; label: string };

// Below 62em the section links do not fit on the header's line, so they wait behind this button in a panel under the header. Each one is a
// plain fragment link; the panel closes on a tap on one, on Escape and on a tap outside it
export const MobileMenu = ({ sections, label }: MobileMenuProps) => {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = ({ key }: KeyboardEvent) => {
      if (key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    const onPointer = ({ target }: PointerEvent) => {
      if (!(target instanceof Node && root.current?.contains(target))) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  return (
    <div ref={root} className={styles.menu}>
      <button ref={button} type="button" className={styles.menuButton} aria-label={label} aria-expanded={open} aria-controls="site-menu" onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true" className={styles.menuIcon}>
          <path d={open ? 'M6 6l12 12M18 6L6 18' : 'M4 7h16M4 12h16M4 17h16'} />
        </svg>
      </button>
      <nav id="site-menu" aria-label={label} hidden={!open} className={styles.panel}>
        {sections.map(({ id, label: text }) => (
          <a key={id} href={`#${id}`} className={`${styles.panelLink} t-label`} onClick={() => setOpen(false)}>
            {text}
          </a>
        ))}
      </nav>
    </div>
  );
};
