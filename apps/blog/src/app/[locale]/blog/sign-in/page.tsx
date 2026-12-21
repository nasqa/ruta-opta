import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { Skeleton } from '@mantine/core';
import { Link } from '@/i18n/navigation';
import { SignInPanel, type SignInErrorKey, safeNextPath } from '@/modules/accounts';
import { getMyAccount, getSignInOptions } from '@/modules/accounts/server';
import { paths } from '@/shared/paths';
import styles from './page.module.css';

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations('SignIn');

  return { title: t('title'), robots: { index: false, follow: false } };
};

// What Better Auth puts in ?error= when Google sign-in is refused by our checks; anything else it sends reads as a plain failure
const errorKeys: Record<string, SignInErrorKey> = { not_allowed: 'notAllowed', email_not_verified: 'emailNotVerified' };
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

const SignInContent = async ({ searchParams }: { searchParams: PageProps<'/[locale]/blog/sign-in'>['searchParams'] }) => {
  const [locale, t, query, account] = await Promise.all([getLocale(), getTranslations('SignIn'), searchParams, getMyAccount()]);

  if (account) {
    return (
      <>
        <h1 className="t-display-md">{t('title')}</h1>
        <p className="t-body-lg">{t('signedIn.text', { email: account.email })}</p>
        <p className="t-body-md">
          <Link href="/blog/account">{t('signedIn.account')}</Link>
        </p>
        <p className="t-body-md">
          <Link href="/blog">{t('signedIn.back')}</Link>
        </p>
      </>
    );
  }

  const error = first(query.error);
  const options = getSignInOptions();
  // The sheet's copy goes to the browser; the e-mail's stays on the server
  const SignIn = Object.fromEntries(Object.entries((await getMessages()).SignIn).filter(([key]) => key !== 'mail'));

  return (
    <>
      <h1 className="t-display-md">{t('title')}</h1>
      <p className="t-body-lg">{t(options.email ? 'intro' : 'introGoogle')}</p>
      <NextIntlClientProvider messages={{ SignIn }}>
        <SignInPanel
          next={safeNextPath(first(query.next), paths.index(locale))}
          options={options}
          error={error ? (Object.hasOwn(errorKeys, error) ? errorKeys[error] : 'generic') : undefined}
        />
      </NextIntlClientProvider>
    </>
  );
};

const SignInSkeleton = () => (
  <div className={styles.skeleton} aria-hidden="true">
    <Skeleton height="var(--space-7)" />
    <Skeleton height="var(--control-height-lg)" />
    <Skeleton height="var(--control-height-lg)" />
  </div>
);

// Reads the session cookie and the query, so it renders per request behind a Suspense boundary (the shell around it is static)
const SignInPage = ({ searchParams }: PageProps<'/[locale]/blog/sign-in'>) => (
  <article className={styles.page}>
    <Suspense fallback={<SignInSkeleton />}>
      <SignInContent searchParams={searchParams} />
    </Suspense>
  </article>
);

export default SignInPage;
