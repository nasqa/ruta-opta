'use client';

import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import styles from './theme-switch.module.css';

const themes = ['auto', 'light', 'dark'] as const;
export type Theme = (typeof themes)[number];

const systemDark = '(prefers-color-scheme: dark)';
// How long the new state is said, and how long a pointer rests before it is told what a press does (and may take to reach those words)
const said = 2000;
const rest = 300;

// The root layout's script (theme-script.ts) owns the choice and writes it on <html>: this reads it there and asks for another
const subscribe = (notify: () => void) => {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributeFilter: ['data-theme-choice'] });
  const system = matchMedia(systemDark);
  system.addEventListener('change', notify);

  return () => {
    observer.disconnect();
    system.removeEventListener('change', notify);
  };
};
const chosen = () => themes.find((theme) => theme === document.documentElement.dataset.themeChoice) ?? 'auto';
// From automatic, first the one the system is not in: a first press always changes what is seen
const following = (): Theme => {
  const [other, same] = matchMedia(systemDark).matches ? (['light', 'dark'] as const) : (['dark', 'light'] as const);
  return { auto: other, [other]: same, [same]: 'auto' }[chosen()] as Theme;
};
const server = () => 'auto' as const;
const serverNext = () => 'dark' as const;

type Words = { icon: ReactNode; now: string; row: string; press: Record<Theme, string> };

// The icon is the stylesheet's choice, so the first paint is already right. The button's name says the state and what a press does, and it is the one thing that
// speaks to a screen reader: the button has the focus when its name changes, so a live region would say it a second time, and the label beside it is only for the eye
export const ThemeButton = ({ row, words }: { row: boolean; words: Record<Theme, Words> }) => {
  const current = useSyncExternalStore(subscribe, chosen, server);
  const next = useSyncExternalStore(subscribe, following, serverNext);
  const label = useRef<HTMLSpanElement>(null);
  const timer = useRef<number>(undefined);
  const [note, setNote] = useState<'now' | 'press' | null>(null);
  // The same, for a handler that runs before the next render: a pointer and a press may come together
  const saying = useRef(note);

  const say = (what: typeof note) => {
    saying.current = what;
    setNote(what);
  };
  const show = (what: typeof note, after = 0) => {
    clearTimeout(timer.current);
    if (after) timer.current = window.setTimeout(() => say(what), after);
    else say(what);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  // The browser's own popover, over everything and cut by nothing. A browser without it has the button and its name
  useEffect(() => {
    label.current?.togglePopover?.(note !== null);
    if (note !== 'press') return;
    // Escape takes it away, and so does going on with the page: a pointer that happens to rest here must not hold the bar over the text (site-header.module.css)
    const listening = new AbortController();
    const { signal } = listening;
    const dismiss = () => {
      saying.current = null;
      setNote(null);
    };
    document.addEventListener('keydown', ({ key }) => key === 'Escape' && dismiss(), { signal });
    window.addEventListener('scroll', dismiss, { passive: true, signal });
    return () => listening.abort();
  }, [note]);

  const press = () => {
    window.dispatchEvent(new CustomEvent('themechoice', { detail: following() }));
    if (row) return;
    show('now');
    show(null, said);
  };
  // What was just said has its time: neither a pointer that stays nor one that goes cuts it short
  const hint = (what: 'press' | null, after = 0) => void (saying.current !== 'now' && show(what, after));

  const button = (
    <button
      type="button"
      aria-label={words[current].press[next]}
      className={row ? styles.row : styles.toggle}
      onClick={press}
      onFocus={(event) => !row && event.currentTarget.matches(':focus-visible') && hint('press')}
      onBlur={() => hint(null)}
    >
      {themes.map((theme) => (
        <span key={theme} className={styles.state} data-icon={theme}>
          {words[theme].icon}
        </span>
      ))}
      {row && words[current].row}
    </button>
  );
  if (row) return button;

  return (
    <span className={styles.switch} onPointerEnter={({ pointerType }) => pointerType !== 'touch' && hint('press', rest)} onPointerLeave={() => hint(null, rest)}>
      {button}
      <span ref={label} popover="manual" aria-hidden="true" data-note={note ?? undefined} onPointerDown={() => show(null)} className={`${styles.label} t-body-sm`}>
        {note === 'press' ? words[current].press[next] : words[current].now}
      </span>
    </span>
  );
};
