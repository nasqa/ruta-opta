import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getFormatter, getLocale, getMessages, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { Button, Skeleton } from '@mantine/core';
import { redirect } from '@/i18n/navigation';
import { revokeInvite } from '@/modules/accounts/actions';
import { inviteDelivery, listInvites } from '@/modules/accounts/server';
import { getActor } from '@/shared/auth/actor';
import { can } from '@/shared/auth/policy';
import { paths } from '@/shared/paths';
import { InviteForm } from './_components/invite-form';
import styles from './page.module.css';

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations('Team');

  return { title: t('title'), robots: { index: false, follow: false } };
};

const inviteRoles = ['contributor', 'editor', 'admin'] as const;

const TeamContent = async () => {
  const [locale, t, format, actor] = await Promise.all([getLocale(), getTranslations('Team'), getFormatter(), getActor()]);
  if (!actor) return redirect({ href: { pathname: '/blog/sign-in', query: { next: paths.deskTeam(locale) } }, locale });
  // Someone who may not manage the team gets the same 404 as a path that does not exist
  const invites = await listInvites();
  if (!invites) notFound();

  const { Team } = await getMessages();
  const delivery = inviteDelivery();

  return (
    <>
      <header className={styles.head}>
        <h1 className="t-display-md">{t('title')}</h1>
        <p className="t-body-lg">{t(delivery === 'link' ? 'introLink' : 'intro')}</p>
      </header>
      <section aria-labelledby="new-invite" className={styles.section}>
        <h2 id="new-invite" className="t-heading-sm">
          {t('form.title')}
        </h2>
        <NextIntlClientProvider messages={{ Team }}>
          <InviteForm roles={inviteRoles.filter((role) => can(actor, 'invite:create', { role }))} delivery={delivery} />
        </NextIntlClientProvider>
      </section>
      <section aria-labelledby="invites" className={styles.section}>
        <h2 id="invites" className="t-heading-sm">
          {t('list.title')}
        </h2>
        {invites.length === 0 ? (
          <p className="t-body-md">{t('list.empty')}</p>
        ) : (
          <ul className={styles.list}>
            {invites.map((invite) => (
              <li key={invite.id} className={styles.item}>
                <p className="t-title">{invite.email || invite.handle}</p>
                <p className="t-body-sm">
                  {invite.status === 'open'
                    ? t('list.metaOpen', { role: t(`roles.${invite.role}`), status: t(`list.status.${invite.status}`), date: format.dateTime(new Date(invite.expiresAt), { dateStyle: 'medium' }) })
                    : t('list.meta', { role: t(`roles.${invite.role}`), status: t(`list.status.${invite.status}`) })}
                </p>
                {invite.displayName && invite.handle && <p className="t-body-sm">{t('list.profile', { name: invite.displayName, handle: invite.handle })}</p>}
                {invite.canRevoke && (
                  <form action={revokeInvite}>
                    <input type="hidden" name="id" value={invite.id} />
                    <Button type="submit" variant="default" size="xs">
                      {t('list.revoke')}
                    </Button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
};

const TeamSkeleton = () => (
  <div className={styles.skeleton} aria-hidden="true">
    <Skeleton height="var(--space-7)" />
    <Skeleton height="var(--space-10)" />
    <Skeleton height="var(--space-10)" />
  </div>
);

// Reads the session, so it renders per request behind a Suspense boundary. The rule (editor or admin) is checked in the data layer, here and in the actions
const TeamPage = () => (
  <div className={styles.page}>
    <Suspense fallback={<TeamSkeleton />}>
      <TeamContent />
    </Suspense>
  </div>
);

export default TeamPage;
