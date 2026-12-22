import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { Skeleton } from '@mantine/core';
import { BylineForm, SignInPanel, type SignInErrorKey, SignOutButton } from '@/modules/accounts';
import { acceptInvite } from '@/modules/accounts/actions';
import { getInviteForToken, getSignInOptions } from '@/modules/accounts/server';
import { paths } from '@/shared/paths';
import styles from './page.module.css';

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations('Invite');

  // The token is in the URL: no robot indexes it, and next.config.ts sends Referrer-Policy: strict-origin for this path, so no request carries it
  return { title: t('title'), robots: { index: false, follow: false } };
};

// A copy of a namespace without its e-mail copy, for the browser
const withoutMail = (namespace: object) => Object.fromEntries(Object.entries(namespace).filter(([key]) => key !== 'mail'));

// What Better Auth puts in ?error= when it refuses the account Google came back with
const errorKeys: Record<string, SignInErrorKey> = { not_allowed: 'notAllowed', email_not_verified: 'emailNotVerified' };

const InviteContent = async ({ params, searchParams }: PageProps<'/[locale]/blog/invite/[token]'>) => {
  const [{ token }, { error }, locale, t] = await Promise.all([params, searchParams, getLocale(), getTranslations('Invite')]);
  const lookup = await getInviteForToken(token);

  if (lookup.status === 'unavailable') {
    return (
      <>
        <h1 className="t-display-md">{t('title')}</h1>
        <p className="t-body-lg">{t('unavailable')}</p>
      </>
    );
  }

  const { role, account } = lookup;
  const messages = await getMessages();

  return (
    <>
      <h1 className="t-display-md">{t('title')}</h1>
      <p className="t-body-lg">{t('intro', { role: t(`roles.${role}`) })}</p>
      {account ? (
        <>
          {/* Any account may accept, so the person sees which one is about to, and can change it */}
          <div className={styles.account}>
            <p className="t-body-md">{t.rich('as', { email: account.email, strong: (chunks) => <strong>{chunks}</strong> })}</p>
            <SignOutButton label={t('changeAccount')} to={paths.invite(locale, token)} />
          </div>
          <NextIntlClientProvider messages={{ Byline: messages.Byline }}>
            <BylineForm action={acceptInvite} token={token} suggestedName={account.suggestedName} signsAs={account.handle} submitLabel={t('accept')} />
          </NextIntlClientProvider>
        </>
      ) : (
        // Signing in here, not through /entrar?next=: the token never travels in another URL, and no request from this page carries it as a Referer
        <NextIntlClientProvider messages={{ SignIn: withoutMail(messages.SignIn) }}>
          <SignInPanel next={paths.invite(locale, token)} invite={token} options={getSignInOptions()} error={typeof error === 'string' ? (errorKeys[error] ?? 'generic') : undefined} />
        </NextIntlClientProvider>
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
const InvitePage = (props: PageProps<'/[locale]/blog/invite/[token]'>) => (
  <article className={styles.page}>
    <Suspense fallback={<InviteSkeleton />}>
      <InviteContent {...props} />
    </Suspense>
  </article>
);

export default InvitePage;
