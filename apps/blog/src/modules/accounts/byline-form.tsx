'use client';

import { Button, TextInput } from '@mantine/core';
import { useLocale, useTranslations } from 'next-intl';
import { useActionState, useCallback, useState, useSyncExternalStore } from 'react';
import styles from './byline-form.module.css';
import { deriveHandle } from './handle';
import { type BylineState, initialBylineState } from './invite-state';

type Props = {
  action: (state: BylineState, formData: FormData) => Promise<BylineState>;
  suggestedName: string;
  submitLabel: string;
  // The invitation's token, when signing is also accepting
  token?: string;
  // Someone who already signs keeps their name and @: the form is then only the button
  signsAs?: string | null;
};

// False while the server renders and while the page hydrates, true after: the button must not work before the form has its handler
const subscribeToNothing = () => () => {};

// The one question of a first visit: how you sign. The @ is derived from the name and shown while it is typed, because it is permanent
export const BylineForm = ({ action, suggestedName, submitLabel, token, signsAs }: Props) => {
  const t = useTranslations('Byline');
  const locale = useLocale();
  const [state, submit, pending] = useActionState(action, initialBylineState);
  const [name, setName] = useState(suggestedName);
  // A name typed before the page had its handlers is in the field and not in the state: it is read once, when the field gets them
  const typedEarly = useCallback((input: HTMLInputElement | null) => void (input && setName(input.value)), []);
  // The name the taken @ came from: once the name changes, the @ is derived again
  const [refused, setRefused] = useState<{ state: BylineState; name: string } | null>(null);
  const hydrated = useSyncExternalStore(subscribeToNothing, () => true, () => false);
  if (state.status === 'handleTaken' && refused?.state !== state) setRefused({ state, name });

  const handle = signsAs ?? (state.status === 'handleTaken' && refused?.name === name ? state.handle : deriveHandle(name));

  return (
    <form action={submit} className={styles.form}>
      <input type="hidden" name="locale" value={locale} />
      {token && <input type="hidden" name="token" value={token} />}
      <input type="hidden" name="handle" value={handle} />
      {signsAs ? (
        <input type="hidden" name="displayName" value={suggestedName} />
      ) : (
        <TextInput
          ref={typedEarly}
          name="displayName"
          label={t('label')}
          description={t('handle', { handle })}
          inputWrapperOrder={['label', 'input', 'description', 'error']}
          value={name}
          onChange={(event) => setName(event.currentTarget.value)}
          maxLength={80}
          autoComplete="name"
          required
          withAsterisk={false}
          data-autofocus
        />
      )}
      {state.status === 'handleTaken' && (
        <p role="alert" className="t-body-md">
          {t('taken', { handle: state.handle })}
        </p>
      )}
      {state.status === 'error' && (
        <p role="alert" className={`${styles.alert} t-body-md`}>
          {t(`errors.${state.error}`)}
        </p>
      )}
      {/* Disabled until hydrated: a press before that is a plain form post, whose answer the page could not show */}
      <Button type="submit" loading={pending} disabled={!hydrated || name.trim().length < 2}>
        {submitLabel}
      </Button>
    </form>
  );
};
