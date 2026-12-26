'use client';

import { Button, Modal, Select } from '@mantine/core';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import type { InviteSummary, MemberSummary, TeamResult } from '@/modules/accounts';
import { renewInvite, revokeInvite, setMemberRole } from '@/modules/accounts/actions';
import { InviteLink } from './invite-link';
import styles from './team.module.css';

type Props = { members: MemberSummary[]; invites: InviteSummary[]; manages: boolean };
const roles = ['contributor', 'editor', 'admin'] as const;

// The lists are the server's: every action refreshes the route, so what is on the screen is what the database holds
export const TeamList = ({ members, invites, manages }: Props) => {
  const t = useTranslations('Team');
  const locale = useLocale();
  const format = useFormatter();
  const [pending, start] = useTransition();
  const [problem, setProblem] = useState<Extract<TeamResult, { status: 'error' }>['error'] | null>(null);
  const [renewed, setRenewed] = useState<{ id: string; link: string } | null>(null);
  const [leaving, setLeaving] = useState<MemberSummary | null>(null);

  const run = (action: () => Promise<TeamResult>, done?: (result: Extract<TeamResult, { status: 'ok' }>) => void) =>
    start(async () => {
      setProblem(null);
      const result = await action().catch((): TeamResult => ({ status: 'error', error: 'generic' }));
      if (result.status === 'ok') done?.(result);
      else setProblem(result.error);
    });

  return (
    <>
      {problem && (
        <p role="alert" className={`${styles.alert} t-body-md`}>
          {t(`errors.${problem}`)}
        </p>
      )}
      <section aria-labelledby="members" className={styles.section}>
        <h2 id="members" className="t-heading-sm">
          {t('members')}
        </h2>
        <ul className={styles.list} role="list">
          {members.map((member) => {
            const name = member.displayName ?? member.email ?? '';

            return (
              <li key={member.id} className={styles.row}>
                <div className={styles.who}>
                  <span className="t-title">{member.self ? t('you', { name }) : name}</span>
                  <span className={`${styles.quiet} t-body-sm`}>{[member.handle && t('handle', { handle: member.handle }), member.displayName && member.email].filter(Boolean).join(' · ')}</span>
                </div>
                {manages ? (
                  <span className={styles.actions}>
                    <Select
                      size="sm"
                      aria-label={t('roleOf', { name })}
                      data={roles.map((role) => ({ value: role, label: t(`roles.${role}`) }))}
                      value={member.role}
                      allowDeselect={false}
                      disabled={pending}
                      onChange={(role) => role && run(() => setMemberRole({ id: member.id, role }))}
                    />
                    <Button type="button" size="sm" variant="default" disabled={pending} aria-label={t('removeLabel', { name })} onClick={() => setLeaving(member)}>
                      {t('remove')}
                    </Button>
                  </span>
                ) : (
                  <span className="t-body-sm">{t(`roles.${member.role}`)}</span>
                )}
              </li>
            );
          })}
        </ul>
      </section>
      {invites.length > 0 && (
        <section aria-labelledby="invites" className={styles.section}>
          <h2 id="invites" className="t-heading-sm">
            {t('list.title')}
          </h2>
          <ul className={styles.list} role="list">
            {invites.map((invite) => (
              <li key={invite.id} className={styles.row}>
                <div className={styles.who}>
                  <span className="t-title">{invite.email}</span>
                  <span className={`${styles.quiet} t-body-sm`}>
                    {t(invite.status === 'expired' ? 'list.expired' : 'list.open', { role: t(`roles.${invite.role}`), date: format.dateTime(new Date(invite.expiresAt), { dateStyle: 'medium' }) })}
                  </span>
                </div>
                {invite.canManage && (
                  <span className={styles.actions}>
                    <Button type="button" size="sm" variant="default" disabled={pending} aria-label={t('list.linkLabel', { email: invite.email })} onClick={() => run(() => renewInvite({ id: invite.id, locale }), ({ link }) => link && setRenewed({ id: invite.id, link }))}>
                      {t('list.link')}
                    </Button>
                    <Button type="button" size="sm" variant="default" disabled={pending} aria-label={t('list.cancelLabel', { email: invite.email })} onClick={() => run(() => revokeInvite({ id: invite.id }))}>
                      {t('list.cancel')}
                    </Button>
                  </span>
                )}
                {renewed?.id === invite.id && <InviteLink link={renewed.link} label={t('link.renewed')} />}
              </li>
            ))}
          </ul>
        </section>
      )}
      <Modal opened={leaving !== null} onClose={() => setLeaving(null)} title={t('removeTitle', { name: leaving?.displayName ?? leaving?.email ?? '' })} centered>
        <div className={styles.section}>
          <p className="t-body-md">{t('removeText')}</p>
          <Button
            type="button"
            loading={pending}
            onClick={() => {
              const member = leaving;
              setLeaving(null);
              if (member) run(() => setMemberRole({ id: member.id, role: 'reader' }));
            }}
          >
            {t('removeConfirm')}
          </Button>
        </div>
      </Modal>
    </>
  );
};
