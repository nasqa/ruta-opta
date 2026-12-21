'use client';

import { Button, CopyButton, Select, TextInput } from '@mantine/core';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { initialInviteState } from '@/modules/accounts';
import { createInvite } from '@/modules/accounts/actions';
import styles from './invite-form.module.css';

type Role = 'contributor' | 'editor' | 'admin';

// delivery is how the invitation reaches the person: by mail, or (mail off) as a link shown here once for the inviter to pass on
export const InviteForm = ({ roles, delivery }: { roles: Role[]; delivery: 'mail' | 'link' }) => {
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
      {state.status === 'link' && (
        <div role="status" className={styles.link}>
          <p className="t-body-md">{t('link.ready', { email: state.email })}</p>
          <TextInput label={t('link.label')} value={state.link} readOnly onFocus={(event) => event.currentTarget.select()} />
          <CopyButton value={state.link}>
            {({ copied, copy }) => (
              <Button variant="default" onClick={copy}>
                {copied ? t('link.copied') : t('link.copy')}
              </Button>
            )}
          </CopyButton>
        </div>
      )}
      <Button type="submit" loading={pending}>
        {t(delivery === 'link' ? 'form.submitLink' : 'form.submit')}
      </Button>
    </form>
  );
};
