'use client';

import { Button, PinInput, Skeleton, TextInput } from '@mantine/core';
import { useLocale, useTranslations } from 'next-intl';
import { Suspense, use, useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { paths } from '@/shared/paths';
import styles from './sign-in-panel.module.css';
import type { SignInOptions } from './sign-in-options';
import { type SendCodeResult, type VerifyCodeResult, sendCode, startGoogle, verifyCode } from './sign-in-requests';
import { useCaptcha } from './use-captcha';

export type SignInErrorKey = 'generic' | 'tooMany' | 'mail' | 'notAllowed' | 'emailNotVerified' | 'unavailable' | 'captcha';

type PanelProps = {
  // Same-origin path to open once signed in (already validated: see safeNextPath)
  next: string;
  // Given by a page that read it on the server; a sheet opened from a static page leaves it out and the panel asks /api/auth/sign-in-options
  options?: SignInOptions;
  // On the invitation page: its token, which lets an address outside the allowlist create the account that will accept it
  invite?: string;
  // Why a previous attempt ended (Better Auth's redirect back from Google carries it in ?error=)
  error?: SignInErrorKey;
};

const looksLikeEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

// One request per page load, and the same answer for every sheet opened after it. A failed request is kept too (null): the form says it is unavailable
let optionsRequest: Promise<SignInOptions | null> | undefined;
const loadOptions = () =>
  (optionsRequest ??= fetch('/api/auth/sign-in-options', { credentials: 'same-origin' })
    .then((response) => (response.ok ? (response.json() as Promise<SignInOptions>) : null))
    .catch(() => null));

const sendErrors: Record<Exclude<SendCodeResult, 'sent'>, SignInErrorKey> = { captcha: 'captcha', tooMany: 'tooMany', mail: 'mail', generic: 'generic' };
const verifyErrors: Record<Exclude<VerifyCodeResult, 'ok' | 'wrong'>, SignInErrorKey> = { tooMany: 'tooMany', notAllowed: 'notAllowed', generic: 'generic' };

const SignInForm = ({ next, options, invite, error: initialError }: Omit<PanelProps, 'options'> & { options: SignInOptions | null }) => {
  const t = useTranslations('SignIn');
  const locale = useLocale();
  const { mount, token, failed: captchaFailed, renew } = useCaptcha(options?.captcha ?? null);
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [emailInvalid, setEmailInvalid] = useState(false);
  const [pin, setPin] = useState('');
  const [wrongCode, setWrongCode] = useState(false);
  const [error, setError] = useState<SignInErrorKey | null>(initialError ?? (options ? null : 'unavailable'));
  const [busy, setBusy] = useState(false);
  // The address a code was asked for, until the server has answered: a press that comes before the captcha's token waits for it here
  const [asked, setAsked] = useState<string | null>(null);
  // One press is one request, whatever the token does meanwhile: a second code would leave the first one useless
  const onItsWay = useRef(false);
  // An address typed before the page had its handlers is in the field and not in the state: it is read once, when the field gets them
  const typedEarly = useCallback((input: HTMLInputElement | null) => void (input && setEmail(input.value)), []);

  const ask = (address: string) => {
    setError(null);
    setAsked(address);
  };

  const answered = useEffectEvent((address: string, result: SendCodeResult) => {
    onItsWay.current = false;
    setAsked(null);
    if (result === 'sent') {
      setEmail(address);
      setStep('code');
      setPin('');
      setWrongCode(false);
    } else setError(sendErrors[result]);
    renew();
  });
  useEffect(() => {
    if (!asked || !token || onItsWay.current) return;
    onItsWay.current = true;
    void sendCode(asked, token, fetch, invite).then((result) => answered(asked, result));
  }, [asked, token, invite]);

  // The form's action and not its onSubmit: React keeps a press made before the page has its scripts, and runs the action with it once it does
  const submitEmail = (data: FormData) => {
    const typed = String(data.get('email') ?? '').trim();
    const valid = looksLikeEmail(typed);
    setEmail(typed);
    setEmailInvalid(!valid);
    if (valid) ask(typed);
  };

  const submitCode = async (code: string) => {
    setBusy(true);
    setError(null);
    const result = await verifyCode(email.trim(), code, fetch, invite);
    if (result === 'ok') {
      // A full navigation, so the next page is rendered with the new session cookie
      window.location.assign(next);
      return;
    }
    setBusy(false);
    setPin('');
    if (result === 'wrong') setWrongCode(true);
    else setError(verifyErrors[result]);
  };

  const google = async () => {
    if (!token) return;
    setBusy(true);
    setError(null);
    const result = await startGoogle(next, invite ? next : paths.signIn(locale), token, fetch, invite);
    renew();
    if (typeof result === 'object') {
      window.location.assign(result.url);
      return;
    }
    setBusy(false);
    setError(sendErrors[result]);
  };

  const waiting = !token && !captchaFailed;
  const waitingForCode = asked !== null && !captchaFailed;

  return (
    <div className={styles.panel}>
      {(error || captchaFailed) && (
        <p role="alert" className={`${styles.alert} t-body-md`}>
          {error === 'captcha' || (!error && captchaFailed) ? t('captcha.failed') : t(`errors.${error ?? 'generic'}`)}
        </p>
      )}
      {/* Above the buttons, where a person reads it before pressing one: pressing is what accepts it */}
      <p className={`${styles.notice} t-caption`}>{t.rich('notice', { privacy: (chunks) => <a href={paths.privacy(locale)}>{chunks}</a> })}</p>
      {options && step === 'email' && (
        <>
          {options.google && (
            <Button variant="default" fullWidth disabled={!token || busy || waitingForCode} onClick={() => void google()}>
              {t('google')}
            </Button>
          )}
          {options.google && options.email && <p className={`${styles.or} t-caption`}>{t('or')}</p>}
          {options.email && (
            <form className={styles.form} noValidate action={submitEmail}>
              <TextInput
                ref={typedEarly}
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                label={t('fields.email.label')}
                placeholder={t('fields.email.placeholder')}
                value={email}
                onChange={(event) => setEmail(event.currentTarget.value)}
                error={emailInvalid && t('fields.email.error')}
                required
                withAsterisk={false}
              />
              <Button type="submit" fullWidth loading={busy || waitingForCode} disabled={captchaFailed && !token}>
                {t('sendCode')}
              </Button>
            </form>
          )}
        </>
      )}
      {options && step === 'code' && (
        <div className={styles.form}>
          <p className="t-title">{t('code.title')}</p>
          <p className="t-body-md">{t('code.sent', { email: email.trim() })}</p>
          <PinInput
            length={6}
            type="number"
            inputMode="numeric"
            oneTimeCode
            autoFocus
            value={pin}
            onChange={(value) => {
              setPin(value);
              setWrongCode(false);
            }}
            onComplete={(code) => void submitCode(code)}
            disabled={busy || waitingForCode}
            error={wrongCode}
            aria-label={t('code.label')}
            getInputProps={(index) => ({ 'aria-label': t('code.digit', { n: index + 1 }) })}
            className={styles.pin}
          />
          {wrongCode && (
            <p role="alert" className={`${styles.invalid} t-body-md`}>
              {t('code.wrong')}
            </p>
          )}
          {busy && <p className="t-caption">{t('code.checking')}</p>}
          <div className={styles.row}>
            <Button variant="default" disabled={!token || busy || waitingForCode} onClick={() => ask(email.trim())}>
              {t('code.resend')}
            </Button>
            <Button variant="subtle" disabled={busy || waitingForCode} onClick={() => setStep('email')}>
              {t('code.change')}
            </Button>
          </div>
        </div>
      )}
      {/* Turnstile mounts here; with "interaction-only" it shows something only when Cloudflare needs the person to do something */}
      <div ref={mount} className={styles.captcha} />
      {options && waiting && <p className="t-caption">{t('captcha.checking')}</p>}
    </div>
  );
};

const FormWithRequestedOptions = (props: Omit<PanelProps, 'options'>) => <SignInForm {...props} options={use(loadOptions())} />;

const PanelSkeleton = () => (
  <div className={styles.panel} aria-hidden="true">
    <Skeleton height="var(--control-height-lg)" />
    <Skeleton height="var(--control-height-lg)" />
  </div>
);

// The sign-in form: Google when it is on, and an e-mail address and the six-digit code that comes to it when mail is on (at least one of the two
// always is: env.ts requires Google when MAIL_ADAPTER=off). Used inline by the
// sign-in page and the invitation page, and inside the sheet other routes open. The route that renders it provides the SignIn messages
export const SignInPanel = ({ options, ...props }: PanelProps) =>
  options ? (
    <SignInForm {...props} options={options} />
  ) : (
    <Suspense fallback={<PanelSkeleton />}>
      <FormWithRequestedOptions {...props} />
    </Suspense>
  );
