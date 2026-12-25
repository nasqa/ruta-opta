'use client';

import { type ReactNode, useId, useSyncExternalStore } from 'react';
import styles from './theme-switch.module.css';

const choices = ['auto', 'light', 'dark'] as const;
export type ThemeChoice = (typeof choices)[number];

// The root layout's script (theme-script.ts) owns the choice and writes it on <html>: this reads it there and asks for another
const subscribe = (notify: () => void) => {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributeFilter: ['data-theme-choice'] });
  return () => observer.disconnect();
};
const chosen = () => choices.find((choice) => choice === document.documentElement.dataset.themeChoice) ?? 'auto';
const server = () => 'auto' as const;
const choose = (detail: ThemeChoice) => window.dispatchEvent(new CustomEvent('themechoice', { detail }));

type ThemeChoicesProps = { title: string; options: Record<ThemeChoice, { label: string; state: string; icon: ReactNode }> };

// The browser's own popover: it opens, closes with Escape or a tap outside and gives the focus back with no code of ours. The button shows the icon of
// the choice from the stylesheet, so the first paint is already right, and its name says the choice in words
export const ThemeChoices = ({ title, options }: ThemeChoicesProps) => {
  const id = useId();
  const choice = useSyncExternalStore(subscribe, chosen, server);

  return (
    <div className={styles.switch}>
      <button type="button" popoverTarget={id} aria-label={options[choice].state} className={styles.toggle}>
        {choices.map((each) => (
          <span key={each} data-icon={each}>
            {options[each].icon}
          </span>
        ))}
      </button>
      <div id={id} popover="auto" role="group" aria-label={title} className={styles.menu}>
        {choices.map((each) => (
          <button key={each} type="button" popoverTarget={id} popoverTargetAction="hide" aria-pressed={each === choice} onClick={() => choose(each)} className={`${styles.option} t-label`}>
            {options[each].icon}
            {options[each].label}
          </button>
        ))}
      </div>
    </div>
  );
};
