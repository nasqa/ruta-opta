'use client';

import { type ReactNode, useEffect, useRef } from 'react';

// A hand at rest moves the page a few pixels: less than this, added up since the page last turned, says nothing
const slack = 8;

// Puts data-away on the bar while the page is read downwards and takes it off once it goes up a little, however slowly and from any depth. The stylesheet
// does the rest: it moves the bar, and keeps it in sight while the focus or an open menu is in it (site-header.module.css). Nothing here renders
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

  window.addEventListener('scroll', scrolled, { passive: true });

  return () => {
    window.removeEventListener('scroll', scrolled);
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
