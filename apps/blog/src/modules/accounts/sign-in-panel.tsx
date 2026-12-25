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
  // The address a code was asked for. A press that comes before the captcha's token waits here without one, and with one its request is on its way
  const [asked, setAsked] = useState<{ address: string; token?: string } | null>(null);
  const onItsWay = Boolean(asked?.token);
  // What waits is the address in sight: the token sends it, and a captcha that fails ends the press, so that a later token sends nothing by itself
  if (asked && !asked.token) {
    if (token) setAsked({ ...asked, token });
    else if (captchaFailed) setAsked(null);
  }
  // One press is one request, though React runs the effect again: a second code would leave the first one useless
  const requested = useRef(false);
  const field = useRef<HTMLInputElement | null>(null);
  // An address typed before the page had its handlers is in the field and not in the state: it is read once, when the field gets them
  const typedEarly = useCallback((input: HTMLInputElement | null) => {
    field.current = input;
    if (input) setEmail(input.value);
  }, []);

  const ask = (address: string) => {
    setError(null);
    setAsked((now) => (now?.token ? now : { address }));
  };

  const answered = useEffectEvent((result: SendCodeResult) => {
    requested.current = false;
    setAsked(null);
    if (result === 'sent') {
      setStep('code');
      setPin('');
      setWrongCode(false);
    } else setError(sendErrors[result]);
    renew();
  });
  useEffect(() => {
    if (!asked?.token || requested.current) return;
    requested.current = true;
    void sendCode(asked.address, asked.token, fetch, invite, locale).then(answered);
  }, [asked, invite, locale]);

  // The form's action and not its onSubmit: React keeps a press made before the page has its scripts, and runs the action with it once it does
  const submitEmail = (data: FormData) => {
    const typed = String(data.get('email') ?? '').trim();
    // Pressed before the page had its scripts, and corrected since: the address in sight has not been sent
    if (typed !== field.current?.value.trim()) return;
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
            <Button variant="default" fullWidth disabled={!token || busy || asked !== null} onClick={() => void google()}>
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
                readOnly={onItsWay}
                onChange={(event) => {
                  setEmail(event.currentTarget.value);
                  setAsked(null);
                }}
                error={emailInvalid && t('fields.email.error')}
                required
                withAsterisk={false}
              />
              <Button type="submit" fullWidth loading={busy || asked !== null} disabled={captchaFailed && !token}>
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
            disabled={busy || asked !== null}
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
            <Button variant="default" disabled={!token || busy || asked !== null} onClick={() => ask(email.trim())}>
              {t('code.resend')}
            </Button>
            <Button
              variant="subtle"
              disabled={busy || onItsWay}
              onClick={() => {
                setAsked(null);
                setStep('email');
              }}
            >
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
