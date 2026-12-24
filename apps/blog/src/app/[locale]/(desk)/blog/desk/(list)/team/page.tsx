import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { Skeleton } from '@mantine/core';
import { getTeam, inviteDelivery } from '@/modules/accounts/server';
import { can } from '@/shared/auth/policy';
import { paths } from '@/shared/paths';
import { deskActor } from '../../_components/desk-access';
import styles from '../page.module.css';
import { InviteForm } from './_components/invite-form';
import { TeamList } from './_components/team-list';

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations('Team');

  return { title: t('title'), robots: { index: false, follow: false } };
};

const inviteRoles = ['contributor', 'editor', 'admin'] as const;

const TeamContent = async () => {
  const locale = await getLocale();
  const actor = await deskActor(paths.deskTeam(locale));
  // Someone who may not see the team gets the same 404 as a path that does not exist
  const [t, { Team }, team] = await Promise.all([getTranslations('Team'), getMessages(), getTeam()]);
  if (!team) notFound();

  return (
    <>
      <h1 className="story-title">{t('title')}</h1>
      <NextIntlClientProvider messages={{ Team }}>
        <InviteForm roles={inviteRoles.filter((role) => can(actor, 'invite:create', { role }))} delivery={inviteDelivery()} />
        <TeamList members={team.members} invites={team.invites} manages={can(actor, 'member:manage')} />
      </NextIntlClientProvider>
    </>
  );
};

const TeamSkeleton = () => (
  <div className={`${styles.page} ${styles.reads}`} aria-hidden="true">
    <Skeleton height="var(--space-7)" />
    <Skeleton height="var(--control-height-md)" />
    <Skeleton height="var(--space-9)" />
  </div>
);

// Reads the session, so it renders per request behind a Suspense boundary. The rule (editor or admin) is checked in the data layer, here and in the actions
const TeamPage = () => (
  <div className={`${styles.page} ${styles.reads}`}>
    <Suspense fallback={<TeamSkeleton />}>
      <TeamContent />
    </Suspense>
  </div>
);

export default TeamPage;
