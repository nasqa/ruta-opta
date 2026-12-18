'use client';

import { Burger } from '@mantine/core';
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
      <Burger ref={button} opened={open} onClick={() => setOpen(!open)} aria-label={label} aria-expanded={open} aria-controls="site-menu" className={styles.menuButton} />
      <nav id="site-menu" aria-label={label} hidden={!open} className={styles.panel}>
        {sections.map(({ id, label: text }) => (
          <a key={id} href={`#${id}`} className={`${styles.panelLink} t-body-md`} onClick={() => setOpen(false)}>
            {text}
          </a>
        ))}
      </nav>
    </div>
  );
};
