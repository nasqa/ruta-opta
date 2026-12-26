import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { redirect } from '@/i18n/navigation';
import { BylineForm } from '@/modules/accounts';
import { saveByline } from '@/modules/accounts/actions';
import { getMyAccount } from '@/modules/accounts/server';
import { type Actor, can, getActor } from '@/shared/auth/actor';
import { PlainBar } from '../../../../_components/plain-bar';
import styles from './desk-access.module.css';

// The door of every desk page. Not signed in: to the sign-in page and back. No part in the desk: the same 404 as a path that does not exist (what each
// page then shows is still decided in the data layer, by who is asking)
export const deskActor = async (next: string): Promise<Actor> => {
  const actor = await getActor();
  if (!actor) return redirect({ href: { pathname: '/blog/sign-in', query: { next } }, locale: await getLocale() });
  if (!can(actor, 'post:create')) notFound();

  return actor;
};

// Someone who may write and does not sign yet: one question, before anything else
export const AskByline = async () => {
  const [t, { Byline }, account] = await Promise.all([getTranslations('Byline'), getMessages(), getMyAccount()]);

  return (
    <section className={styles.ask}>
      <h1 className="t-display-md">{t('question')}</h1>
      <NextIntlClientProvider messages={{ Byline }}>
        <BylineForm action={saveByline} suggestedName={account?.name ?? ''} submitLabel={t('submit')} />
      </NextIntlClientProvider>
    </section>
  );
};

// The same question on an address that is a screen of its own, with nothing of the desk's around it
export const AskBylineAlone = () => (
  <>
    <PlainBar />
    <main>
      <AskByline />
    </main>
  </>
);
