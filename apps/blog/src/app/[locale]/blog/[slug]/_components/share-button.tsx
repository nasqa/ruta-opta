'use client';

import { type ReactNode, useEffect, useState, useSyncExternalStore } from 'react';
import styles from './share-button.module.css';

type Words = { share: string; copy: string; copied: string; failed: string };
type ShareButtonProps = { title: string; url: string; words: Words; icons: Record<'share' | 'copy' | 'copied', ReactNode> };

const subscribe = () => () => undefined;
// A phone has a share sheet with the reader's own apps; on a desktop, where the system's is a detour, what helps is the link
const way = () => (typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches ? 'share' : 'copy');
const saidFor = 2500;

// The page's only script besides the framework and the support button. The server draws it unseen, in its place, so nothing moves when it is known which of the two it
// is; without JavaScript the WhatsApp link beside it still works. Its words and icons come in as props: the island gets no message namespace and no icon code
export const ShareButton = ({ title, url, words, icons }: ShareButtonProps) => {
  const does = useSyncExternalStore<'share' | 'copy' | null>(subscribe, way, () => null);
  const [done, setDone] = useState<'copied' | 'failed' | null>(null);
  useEffect(() => {
    if (!done) return;
    const timer = window.setTimeout(() => setDone(null), saidFor);
    return () => window.clearTimeout(timer);
  }, [done]);

  const press = async () => {
    // The reader closed the sheet (AbortError) or the browser refused it: sharing is best effort
    if (does === 'share') return navigator.share({ title, url }).catch(() => undefined);
    // A page inside another app may have no clipboard at all: that is said too
    try {
      await navigator.clipboard.writeText(url);
      setDone('copied');
    } catch {
      setDone('failed');
    }
  };
  const face = done ?? does ?? 'copy';

  return (
    <>
      <button type="button" className={`${styles.button} quiet-action t-label`} data-does={does ?? undefined} onClick={() => void press()}>
        {icons[face === 'failed' ? 'copy' : face]}
        {/* All its words have one place, as wide as the longest this device may show, so the line does not move when they change (share-button.module.css) */}
        <span className={styles.words}>
          {(['share', 'copy', 'copied', 'failed'] as const).map((each) => (
            <span key={each} data-word={each} hidden={each !== face}>
              {words[each]}
            </span>
          ))}
        </span>
      </button>
      <span role="status" className="quiet-action-said">
        {done && words[done]}
      </span>
    </>
  );
};
