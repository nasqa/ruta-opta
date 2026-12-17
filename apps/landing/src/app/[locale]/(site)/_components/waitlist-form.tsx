'use client';

import { Button, Checkbox, TextInput } from '@mantine/core';
import { useLocale, useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { Link } from '@/i18n/navigation';
import { initialWaitlistState } from '@/modules/waitlist';
import { sendContact } from '@/modules/waitlist/actions';
import styles from './waitlist-form.module.css';

// Attributes the page hands down to spread on the form; what they mean is the page's business
type Tracking = { className?: string; [key: `data-${string}`]: string | undefined };

const emptyValues = { name: '', email: '', phone: '', entity: '', contact: false, newsletter: false };

export const WaitlistForm = ({ tracking }: { tracking: Tracking }) => {
  const t = useTranslations('Waitlist');
  const locale = useLocale();
  const [state, action, pending] = useActionState(sendContact, initialWaitlistState);

  // The person is greeted by name and nothing else they typed comes back. With the news box ticked the confirmation email is the next step
  if (state.status === 'sent') {
    const confirming = state.newsletter === 'sent';
    return (
      <div role="status" className={styles.done}>
        <p className="t-title">{confirming ? t('sent.title', { name: state.name }) : t('sent.contactTitle', { name: state.name })}</p>
        {confirming && <p className="t-body-md">{t('sent.text')}</p>}
        <p className="t-body-md">{t('sent.contact')}</p>
        {state.newsletter === 'failed' && <p className="t-body-md">{t('sent.newsletterFailed')}</p>}
      </div>
    );
  }

  // React clears an uncontrolled form after each submit, so what the person typed comes back as the default
  const values = state.status === 'idle' ? emptyValues : state.values;
  const errors = state.status === 'invalid' ? state.errors : {};

  return (
    <form {...tracking} action={action} noValidate className={[styles.form, tracking.className].filter(Boolean).join(' ')}>
      <TextInput
        name="name"
        label={t('name.label')}
        autoComplete="given-name"
        defaultValue={values.name}
        error={errors.name && t('name.error')}
        required
        withAsterisk={false}
      />
      <TextInput
        name="email"
        type="email"
        label={t('email.label')}
        placeholder={t('email.placeholder')}
        autoComplete="email"
        defaultValue={values.email}
        error={errors.email && t('email.error')}
        required
        withAsterisk={false}
      />
      <TextInput
        name="phone"
        type="tel"
        inputMode="tel"
        label={t('phone.label')}
        placeholder={t('phone.placeholder')}
        autoComplete="tel"
        defaultValue={values.phone}
        error={errors.phone && t('phone.error')}
        required
        withAsterisk={false}
      />
      <TextInput
        name="entity"
        label={t('entity.label')}
        autoComplete="organization"
        defaultValue={values.entity}
        error={errors.entity && t('entity.error')}
      />
      <Checkbox
        name="contact"
        defaultChecked={values.contact}
        error={errors.contact && t('contact.error')}
        label={t('contact.label')}
        classNames={{ label: 't-body-sm' }}
      />
      {/* The notice under the news box is the fine print of both boxes: the rights and the contact are the same for either */}
      <Checkbox
        name="newsletter"
        defaultChecked={values.newsletter}
        label={t('consent.label')}
        description={t.rich('consent.notice', { privacy: (chunks) => <Link href="/privacy">{chunks}</Link> })}
        classNames={{ label: 't-body-sm', description: `t-caption ${styles.notice}` }}
      />
      <div hidden aria-hidden="true">
        <input name="company" tabIndex={-1} autoComplete="off" defaultValue="" />
      </div>
      {/* The action cannot read the page's locale itself, and the confirmation email is written in it */}
      <input type="hidden" name="locale" value={locale} />
      {state.status === 'unavailable' && (
        <p role="alert" className={`${styles.alert} t-body-md`}>
          {t('unavailable')}
        </p>
      )}
      <Button type="submit" loading={pending}>
        {t('submit')}
      </Button>
      <p className="t-caption">{t('note')}</p>
    </form>
  );
};
