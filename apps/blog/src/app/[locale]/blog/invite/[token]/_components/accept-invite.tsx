'use client';

import { Button } from '@mantine/core';
import { useTranslations } from 'next-intl';
import { useActionState, useSyncExternalStore } from 'react';
import { Link } from '@/i18n/navigation';
import { initialAcceptState } from '@/modules/accounts';
import { acceptInvite } from '@/modules/accounts/actions';
import styles from './accept-invite.module.css';

// False while the server renders and while the page hydrates, true after: the button must not work before the form has its handler
const subscribeToNothing = () => () => {};

const messageKeys = { unavailable: 'unavailable', wrongAccount: 'wrongAccount', signIn: 'signInFirst', handleTaken: 'errors.handleTaken', generic: 'errors.generic' } as const;

export const AcceptInvite = ({ token }: { token: string }) => {
  const t = useTranslations('Invite');
  const [state, action, pending] = useActionState(acceptInvite, initialAcceptState);
  const hydrated = useSyncExternalStore(subscribeToNothing, () => true, () => false);

  if (state.status === 'accepted') {
    return (
      <div role="status" className={styles.done}>
        <p className="t-title">{t('accepted', { handle: state.handle })}</p>
        <Link href="/blog/desk">{t('toDesk')}</Link>
      </div>
    );
  }

  return (
    <form action={action} className={styles.form}>
      <input type="hidden" name="token" value={token} />
      {state.status === 'error' && (
        <p role="alert" className={`${styles.alert} t-body-md`}>
          {t(messageKeys[state.error])}
        </p>
      )}
      {/* Disabled until hydrated: a press before that is a plain form post, which accepts the invitation and then answers with a page that no longer knows it (the token is used), so the person would read "unavailable" */}
      <Button type="submit" loading={pending} disabled={!hydrated}>
        {t('accept')}
      </Button>
    </form>
  );
};
