import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { Skeleton } from '@mantine/core';
import { SignInPanel, SignOutButton } from '@/modules/accounts';
import { getInviteForToken, getSignInOptions } from '@/modules/accounts/server';
import { paths } from '@/shared/paths';
import { AcceptInvite } from './_components/accept-invite';
import styles from './page.module.css';

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations('Invite');

  // The token is in the URL: no robot indexes it, and next.config.ts sends Referrer-Policy: strict-origin for this path, so no request carries it
  return { title: t('title'), robots: { index: false, follow: false } };
};

// A copy of a namespace without its e-mail copy, for the browser
const withoutMail = (namespace: object) => Object.fromEntries(Object.entries(namespace).filter(([key]) => key !== 'mail'));

const InviteContent = async ({ params }: { params: PageProps<'/[locale]/blog/invite/[token]'>['params'] }) => {
  const [{ token }, locale, t] = await Promise.all([params, getLocale(), getTranslations('Invite')]);
  const lookup = await getInviteForToken(token);

  if (lookup.status === 'unavailable') {
    return (
      <>
        <h1 className="t-display-md">{t('title')}</h1>
        <p className="t-body-lg">{t('unavailable')}</p>
      </>
    );
  }

  const { invite, viewer } = lookup;
  const messages = await getMessages();

  return (
    <>
      <h1 className="t-display-md">{t('title')}</h1>
      <p className="t-body-lg">{t('intro', { role: t(`roles.${invite.role}`), name: invite.displayName, handle: invite.handle })}</p>
      <p className="t-body-md">{t('forAddress', { email: invite.maskedEmail })}</p>
      {viewer === 'invited' && (
        <NextIntlClientProvider messages={{ Invite: withoutMail(messages.Invite) }}>
          <AcceptInvite token={token} />
        </NextIntlClientProvider>
      )}
      {viewer === 'other' && (
        <>
          <p role="alert" className={`${styles.alert} t-body-md`}>
            {t('wrongAccount')}
          </p>
          <div>
            <SignOutButton label={t('signOut')} to={paths.invite(locale, token)} />
          </div>
        </>
      )}
      {viewer === 'anonymous' && (
        <>
          <p className="t-body-md">{t('signInFirst')}</p>
          {/* Signing in here, not through /entrar?next=: the token never travels in another URL, and no request from this page carries it as a Referer */}
          <NextIntlClientProvider messages={{ SignIn: withoutMail(messages.SignIn) }}>
            <SignInPanel next={paths.invite(locale, token)} options={getSignInOptions()} />
          </NextIntlClientProvider>
        </>
      )}
    </>
  );
};

const InviteSkeleton = () => (
  <div className={styles.skeleton} aria-hidden="true">
    <Skeleton height="var(--space-7)" />
    <Skeleton height="var(--space-8)" />
    <Skeleton height="var(--control-height-lg)" />
  </div>
);

// Reads the session and the token's row, so it renders per request behind a Suspense boundary
const InvitePage = ({ params }: PageProps<'/[locale]/blog/invite/[token]'>) => (
  <article className={styles.page}>
    <Suspense fallback={<InviteSkeleton />}>
      <InviteContent params={params} />
    </Suspense>
  </article>
);

export default InvitePage;
