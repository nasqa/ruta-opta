'use client';

import { type ReactNode, useEffect, useRef } from 'react';

// A hand at rest moves the page a few pixels: less than this, added up since the page last turned, says nothing
const slack = 8;

// Puts data-away on the bar while the page is read downwards and takes it off once it goes up a little, however slowly and from any depth. The stylesheet
// does the rest: it moves the bar, and keeps it in sight while a keyboard's focus or an open menu is in it (site-header.module.css). Nothing here renders
const follow = (bar: HTMLElement) => {
  const sized = () => `${window.innerWidth} ${window.innerHeight}`;
  let [frame, last, turn, size] = [0, window.scrollY, window.scrollY, sized()];

  const read = () => {
    frame = 0;
    const { innerHeight, scrollY } = window;
    const end = document.documentElement.scrollHeight - innerHeight;
    const jumped = Math.abs(scrollY - last) > innerHeight;
    const resized = size !== (size = sized());
    const away = 'away' in bar.dataset;
    last = scrollY;

    // The top is the bar's own place, past it too (Safari's bounce)
    if (scrollY <= bar.offsetHeight) delete bar.dataset.away;
    // What nobody scrolled: the bounce at the end, Safari's own bars that come and go, an anchor, a position the browser restores
    else if (scrollY < end - 1 && !jumped && !resized && (away ? scrollY < turn : scrollY > turn)) {
      if (Math.abs(scrollY - turn) <= slack) return;
      bar.toggleAttribute('data-away', !away);
    }
    turn = scrollY;
  };
  const scrolled = () => void (frame ||= requestAnimationFrame(read));

  // data-pointed: a pointer brought the focus into the bar, so it does not hold it. :focus-visible alone cannot say so: a menu gives the focus back to
  // its button once it closes, and WebKit on Linux may show that focus after a click too. Any key gives the bar back to the keyboard
  let pointer = false;
  const pressed = () => void (pointer = true);
  const typed = () => {
    pointer = false;
    delete bar.dataset.pointed;
  };
  const focused = () => void bar.toggleAttribute('data-pointed', pointer);

  const listening = new AbortController();
  const { signal } = listening;
  window.addEventListener('scroll', scrolled, { passive: true, signal });
  window.addEventListener('pointerdown', pressed, { capture: true, passive: true, signal });
  window.addEventListener('keydown', typed, { capture: true, signal });
  bar.addEventListener('focusin', focused, { signal });

  return () => {
    listening.abort();
    cancelAnimationFrame(frame);
  };
};

export const SiteBar = ({ children, className }: { children: ReactNode; className: string }) => {
  const bar = useRef<HTMLElement>(null);
  useEffect(() => (bar.current ? follow(bar.current) : undefined), []);

  return (
    <header ref={bar} className={className}>
      {children}
    </header>
  );
};
