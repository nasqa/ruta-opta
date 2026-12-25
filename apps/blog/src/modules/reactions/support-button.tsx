'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { getMySupport, setSupport } from './actions';
import type { MySupport, SupportResult } from './dto';
import { supportAnchor, takeSupportIntent } from './intent';
import styles from './support-button.module.css';

type View = { known: boolean; signedIn: boolean; supported: boolean; count: number };

// A heart: the outline says "not yet", the fill says "yours"; the state is also aria-pressed, so colour is never the only signal
const Heart = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" className={styles.icon} aria-hidden="true" focusable="false">
    <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
  </svg>
);

// "Apoyo": one toggle with a count. The page around it is static and shared by everyone, so the count arrives with it (cached, public) and
// the reader's own state is asked for after hydration, once the button is near the screen (or at once on a return from sign-in). A reader who
// is not signed in is handed to `onSignInNeeded`, which opens the sheet; the sheet's `next` carries the marker that applies the reaction on return
export const SupportButton = ({ postId, count, onSignInNeeded }: { postId: string; count: number; onSignInNeeded: () => Promise<void> }) => {
  const t = useTranslations('Reactions');
  const [view, setView] = useState<View>({ known: false, signedIn: false, supported: false, count });
  const [failure, setFailure] = useState<'tooFast' | 'failed' | null>(null);
  const [pending, setPending] = useState(false);
  // Said to a screen reader after a tap, never on arrival: the number in the button is there to be read
  const [said, setSaid] = useState('');
  const root = useRef<HTMLButtonElement>(null);
  const latest = useRef(view);
  const read = useRef<Promise<MySupport | null> | null>(null);
  const working = useRef(false);

  const show = (next: View) => {
    latest.current = next;
    setView(next);
  };

  // One read per mount; a failed one is forgotten, so the next tap tries again and the server decides
  const load = () =>
    (read.current ??= getMySupport({ postId }).then(
      (mine) => {
        show(mine.signedIn ? { known: true, signedIn: true, supported: mine.supported, count: mine.count } : { ...latest.current, known: true, signedIn: false });
        return mine;
      },
      () => {
        read.current = null;
        return null;
      },
    ));

  // The way in did not arrive: said here, like any other thing that did not work
  const askToSignIn = () => onSignInNeeded().catch(() => setFailure('failed'));

  // Shows the wanted state at once and settles it with the server's answer; a refusal puts everything back
  const apply = async (supported: boolean) => {
    const before = latest.current;
    setFailure(null);
    show({ ...before, supported, count: Math.max(0, before.count + (supported ? 1 : -1)) });
    const result = await setSupport({ postId, supported }).catch((): SupportResult => ({ status: 'unavailable' }));
    if (result.status === 'ok') {
      show({ known: true, signedIn: true, supported: result.supported, count: result.count });
      setSaid(t('count', { count: result.count }));
    } else if (result.status === 'unauthenticated') {
      show({ ...before, known: true, signedIn: false });
      await askToSignIn();
    } else {
      show(before);
      setFailure(result.status === 'tooFast' ? 'tooFast' : 'failed');
    }
  };

  // One thing at a time: taps while a write is out are ignored, and a tap before the read came back waits for it
  const run = async (task: () => Promise<void>) => {
    if (working.current) return;
    working.current = true;
    setPending(true);
    try {
      await task();
    } finally {
      working.current = false;
      setPending(false);
    }
  };

  const press = () =>
    run(async () => {
      setFailure(null);
      if (!latest.current.known) await load();
      if (latest.current.known && !latest.current.signedIn) return askToSignIn();
      await apply(!latest.current.supported);
    });

  const start = useEffectEvent(() => {
    const { intent, clean } = takeSupportIntent(window.location.href);
    if (intent) {
      window.history.replaceState(window.history.state, '', clean);
      // Back from signing in: apply the reaction the person tapped for, only when the session is the one they just made, so a link someone
      // else sent cannot react for a reader who was already signed in
      void load().then((mine) => (mine?.signedIn && mine.recent && !mine.supported ? run(() => apply(true)) : undefined));
      return;
    }
    const node = root.current;
    if (!node) return;
    const watcher = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        watcher.disconnect();
        void load();
      },
      { rootMargin: '300px' },
    );
    watcher.observe(node);

    return () => watcher.disconnect();
  });

  useEffect(() => start(), []);

  return (
    <>
      <button ref={root} id={supportAnchor} type="button" className={`${styles.button} quiet-action t-label`} aria-pressed={view.supported} aria-disabled={pending} onClick={() => void press()}>
        <Heart />
        {t('label')}
        {/* None yet is not a number to show: it only says that nobody has */}
        {view.count > 0 && (
          <span className={styles.count} data-count="">
            {t('number', { count: view.count })}
          </span>
        )}
      </button>
      <span role="status" className="quiet-action-said">
        {said}
      </span>
      {failure && (
        <p role="alert" className={`${styles.alert} t-body-sm`}>
          {t(`errors.${failure}`)}
        </p>
      )}
    </>
  );
};
