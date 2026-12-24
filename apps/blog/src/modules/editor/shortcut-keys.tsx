'use client';

import { VisuallyHidden } from '@mantine/core';
import { useOs } from '@mantine/hooks';
import { useTranslations } from 'next-intl';
import styles from './shortcut-keys.module.css';
import { type ShortcutId, keysOf } from './shortcuts';

export const useMac = () => ['macos', 'ios'].includes(useOs());

const named = ['Mod', 'Shift', 'Alt', 'Tab', 'Enter', 'ArrowUp', 'ArrowDown'] as const;

// A shortcut as the keyboard in front of the person has it: ⌘⇧7 on a Mac, Ctrl+Mayús+7 on the rest. A screen reader hears the names, not the drawings
export const ShortcutKeys = ({ id }: { id: ShortcutId }) => {
  const t = useTranslations('Editor.keys');
  const mac = useMac();
  const say = (kind: 'mac' | 'pc' | 'spokenMac' | 'spokenPc') =>
    keysOf(id).map((key) => {
      const name = named.find((each) => each === key);

      return name ? t(`${kind}.${name}`) : key.toUpperCase();
    });

  return (
    <span className={`${styles.keys} t-caption`}>
      <VisuallyHidden>{say(mac ? 'spokenMac' : 'spokenPc').join(' ')}</VisuallyHidden>
      <span aria-hidden="true">{say(mac ? 'mac' : 'pc').join(mac ? '' : '+')}</span>
    </span>
  );
};
