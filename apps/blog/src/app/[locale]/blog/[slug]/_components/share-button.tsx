'use client';

import { useSyncExternalStore } from 'react';
import styles from './share-button.module.css';

type ShareButtonProps = { label: string; title: string; url: string };

const subscribe = () => () => undefined;
const canShare = () => typeof navigator.share === 'function';

// The only JavaScript on a post page besides the framework: the system share sheet where the browser has one (phones, Safari, Edge). The
// button is in the server HTML, hidden, so showing it moves nothing; without JavaScript or the API the WhatsApp and mailto links remain.
// Labels come in as props: the island gets no message namespace
export const ShareButton = ({ label, title, url }: ShareButtonProps) => {
  const supported = useSyncExternalStore(subscribe, canShare, () => false);

  const share = async () => {
    try {
      await navigator.share({ title, url });
    } catch {
      // The reader closed the sheet (AbortError) or the browser refused it: sharing is best effort and the links beside it still work
    }
  };

  return (
    <button type="button" hidden={!supported} onClick={share} className={`${styles.button} t-label`}>
      {label}
    </button>
  );
};
