'use client';

import { Button, Select, TextInput } from '@mantine/core';
import { useLocale, useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { initialInviteState } from '@/modules/accounts';
import { createInvite } from '@/modules/accounts/actions';
import { InviteLink } from './invite-link';
import styles from './team.module.css';

type Role = 'contributor' | 'editor' | 'admin';

// delivery is how the invitation reaches the person: by mail, or (mail off) as a link for the inviter to pass on
export const InviteForm = ({ roles, delivery }: { roles: Role[]; delivery: 'mail' | 'link' }) => {
  const t = useTranslations('Team');
  const locale = useLocale();
  const [state, action, pending] = useActionState(createInvite, initialInviteState);

  return (
    <form action={action} noValidate className={styles.form}>
      <input type="hidden" name="locale" value={locale} />
      <div className={styles.fields}>
        <TextInput className={styles.email} name="email" type="email" inputMode="email" autoComplete="off" label={t('form.email')} required withAsterisk={false} />
        <Select
          name="role"
          label={t('form.role')}
          data={roles.map((role) => ({ value: role, label: t(`roles.${role}`) }))}
          defaultValue={roles[0]}
          allowDeselect={false}
          comboboxProps={{ withinPortal: false }}
        />
        <Button type="submit" loading={pending}>
          {t(delivery === 'link' ? 'form.submitLink' : 'form.submit')}
        </Button>
      </div>
      {state.status === 'error' && (
        <p role="alert" className={`${styles.alert} t-body-md`}>
          {t(`errors.${state.error}`)}
        </p>
      )}
      {state.status === 'sent' && (
        <p role="status" className="t-body-md">
          {t('sent', { email: state.email })}
        </p>
      )}
      {state.status === 'link' && <InviteLink link={state.link} label={t('link.ready', { email: state.email })} />}
    </form>
  );
};
