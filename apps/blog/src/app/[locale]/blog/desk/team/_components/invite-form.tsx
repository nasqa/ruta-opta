'use client';

import { Button, Select, TextInput } from '@mantine/core';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { initialInviteState } from '@/modules/accounts';
import { createInvite } from '@/modules/accounts/actions';
import styles from './invite-form.module.css';

type Role = 'contributor' | 'editor' | 'admin';

export const InviteForm = ({ roles }: { roles: Role[] }) => {
  const t = useTranslations('Team');
  const [state, action, pending] = useActionState(createInvite, initialInviteState);

  return (
    <form action={action} noValidate className={styles.form}>
      <TextInput name="email" type="email" inputMode="email" autoComplete="off" label={t('form.email')} required withAsterisk={false} />
      <Select
        name="role"
        label={t('form.role')}
        data={roles.map((role) => ({ value: role, label: t(`roles.${role}`) }))}
        defaultValue={roles[0]}
        allowDeselect={false}
        comboboxProps={{ withinPortal: false }}
      />
      <TextInput name="handle" label={t('form.handle')} description={t('form.handleHint')} autoComplete="off" autoCapitalize="none" spellCheck={false} required withAsterisk={false} />
      <TextInput name="displayName" label={t('form.displayName')} autoComplete="off" required withAsterisk={false} />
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
      <Button type="submit" loading={pending}>
        {t('form.submit')}
      </Button>
    </form>
  );
};
