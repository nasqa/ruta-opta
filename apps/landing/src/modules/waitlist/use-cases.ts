import type { Locale } from 'next-intl';
import type { Audience } from './audience';
import type { ConfirmGuard } from './confirm-guard';
import { withDeadline } from './deadline';
import type { Mailer, OutgoingEmail } from './mailer';
import type { ContactMeta } from './contact-email';
import type { NewsletterOutcome, WaitlistValues } from './state';
import type { Throttle } from './throttle';
import { confirmTtlMs, openToken, sealToken, type TokenKeys } from './token';

// Netlify ends a synchronous Function at 60 s. Each use case answers within this, whatever its store and providers do
export const useCaseDeadlineMs = 20_000;

// o is the origin tag of the link that brought the signup (see origin-tag.ts); p and c are the phone and the entity of a contact request that
// ticked the news box. Their keys are one letter and each is left out when there is none, because every byte here lengthens the emailed link
export type ConfirmPayload = { email: string; name: string; locale: Locale; consentAt: number; policyVersion: string; o?: string; p?: string; c?: string };

export type WaitlistDeps = {
  mailer: Mailer;
  audience: Audience;
  throttle: Throttle;
  guard: ConfirmGuard;
  keys: TokenKeys;
  policyVersion: string;
  confirmEmail: (locale: Locale, confirmUrl: string) => Promise<Omit<OutgoingEmail, 'to' | 'reference'>>;
  // The notice for the team about a contact request, and the address it goes to
  contactEmail: (values: WaitlistValues, meta: ContactMeta) => Promise<Omit<OutgoingEmail, 'to' | 'reference'>>;
  teamAddress: string;
  confirmUrl: (locale: Locale, token: string) => string;
  now: () => number;
  reference: () => string;
  log: (event: string, detail: Record<string, string>) => void;
  deadlineMs?: number;
};

// unavailable comes only from a live deploy with broken configuration (server.ts): the link may be fine, so it is not called invalid
export type ReadResult = { status: 'valid'; name: string; locale: Locale } | { status: 'expired' | 'invalid' | 'unavailable' };
// The answer to a contact request: the same for a new person and one asking again, and it says only what happened to the newsletter box
export type ContactResult = { status: 'sent'; newsletter: NewsletterOutcome } | { status: 'unavailable' };
export type ConfirmResult = { status: 'subscribed'; locale: Locale } | { status: 'blocked' | 'expired' | 'invalid' | 'unavailable' };

export const createWaitlist = ({ mailer, audience, throttle, guard, keys, policyVersion, confirmEmail, contactEmail, teamAddress, confirmUrl, now, reference, log, deadlineMs = useCaseDeadlineMs }: WaitlistDeps) => {
  // Past the deadline the work may still finish in the background; the person gets an answer now. Claims are not released then, since the
  // email may still go out
  const timed = <T>(where: 'request' | 'confirm', task: Promise<T>, fallback: T) =>
    withDeadline(task, deadlineMs, where).catch(() => (log('waitlist:deadline', { where }), fallback));

  // The error's name says what broke; its message may carry the address, so it is never logged
  const unexpected = (where: 'request' | 'confirm', error: unknown) => log('waitlist:unexpected', { where, name: error instanceof Error ? error.name : typeof error });

  // Only what goes into the token here can reach Zoho, and only after the person confirms. details comes from the contact form's news box alone
  const send = async ({ name, email }: Pick<WaitlistValues, 'name' | 'email'>, locale: Locale, originTag: string | undefined, details?: Pick<WaitlistValues, 'phone' | 'entity'>) => {
    const payload: ConfirmPayload = {
      email, name, locale, consentAt: now(), policyVersion,
      ...(originTag && { o: originTag }), ...(details?.phone && { p: details.phone }), ...(details?.entity && { c: details.entity }),
    };
    const token = sealToken('confirm', payload, keys, confirmTtlMs, payload.consentAt);
    const message = await confirmEmail(locale, confirmUrl(locale, token));
    const ref = reference();
    const result = await mailer.send({ ...message, to: { address: email }, reference: ref });
    if (result.ok) return 'sent';
    log('waitlist:send-failed', { code: result.code, reference: ref });
    return 'unavailable';
  };

  const admitAndSend = async (values: Pick<WaitlistValues, 'name' | 'email'>, locale: Locale, ip: string | undefined, originTag: string | undefined): Promise<'sent' | 'unavailable'> => {
    const admission = await throttle.admit(values.email, ip).catch(() => undefined);
    if (!admission) return log('waitlist:throttle-failed', {}), 'unavailable';
    if (admission.verdict === 'refuse') return log('waitlist:throttle-refused', { reason: admission.reason }), 'unavailable';
    if (admission.verdict === 'skip') return 'sent';
    const result = await send(values, locale, originTag).catch((error: unknown) => (unexpected('request', error), 'unavailable' as const));
    // The gap claims go back, so an immediate retry sends instead of answering "sent" with nothing sent. The day claim stays (see Admission)
    if (result === 'unavailable') await admission.release().catch(() => log('waitlist:release-failed', {}));
    return result;
  };

  const requestConfirmation = (values: Pick<WaitlistValues, 'name' | 'email'>, locale: Locale, ip: string | undefined, originTag?: string) =>
    timed('request', admitAndSend(values, locale, ip, originTag), 'unavailable' as const);

  // One email to the team with everything the person typed. Its failure is the whole request's failure: nobody is told it went through, and
  // nothing is subscribed
  const notify = async (values: WaitlistValues, locale: Locale) => {
    const message = await contactEmail(values, { locale, policyVersion, at: now() });
    const ref = reference();
    const result = await mailer.send({ ...message, to: { address: teamAddress }, reference: ref });
    if (result.ok) return true;
    log('waitlist:contact-notice-failed', { code: result.code, reference: ref });
    return false;
  };

  const admitAndContact = async (values: WaitlistValues, locale: Locale, ip: string | undefined, originTag: string | undefined): Promise<ContactResult> => {
    const newsletter: NewsletterOutcome = values.newsletter ? 'sent' : 'none';
    const admission = await throttle.admit(values.email, ip).catch(() => undefined);
    if (!admission) return log('waitlist:throttle-failed', {}), { status: 'unavailable' };
    if (admission.verdict === 'refuse') return log('waitlist:throttle-refused', { reason: admission.reason }), { status: 'unavailable' };
    // A repeat inside the gap or past the day's limit gets the same answer and nothing is sent
    if (admission.verdict === 'skip') return { status: 'sent', newsletter };
    const notified = await notify(values, locale).catch((error: unknown) => (unexpected('request', error), false));
    if (!notified) {
      await admission.release().catch(() => log('waitlist:release-failed', {}));
      return { status: 'unavailable' };
    }
    if (!values.newsletter) return { status: 'sent', newsletter: 'none' };
    // The team has the request by now: a failed confirmation email costs only the newsletter, and the person is told so
    const confirmation = await send(values, locale, originTag, { phone: values.phone, entity: values.entity }).catch((error: unknown) => (unexpected('request', error), 'unavailable' as const));
    return { status: 'sent', newsletter: confirmation === 'sent' ? 'sent' : 'failed' };
  };

  const submitContact = (values: WaitlistValues, locale: Locale, ip: string | undefined, originTag?: string) =>
    timed<ContactResult>('request', admitAndContact(values, locale, ip, originTag), { status: 'unavailable' });

  const readConfirmation = (token: string): ReadResult => {
    const opened = openToken<ConfirmPayload>('confirm', token, keys, now());
    return opened.status === 'valid' ? { status: 'valid', name: opened.payload.name, locale: opened.payload.locale } : { status: opened.status };
  };

  // The source is how Zoho tells signups apart: page, policy version, and the origin tag when the link had one
  const subscribe = async ({ email, name, locale, policyVersion: consentedVersion, o, p, c }: ConfirmPayload): Promise<ConfirmResult> => {
    const source = `rutaopta.org/${locale} · ${consentedVersion}${o ? ` · o=${o}` : ''}`;
    const result = await audience.subscribe({ email, name, ...(p && { phone: p }), ...(c && { entity: c }) }, locale, source);
    if (result.status === 'subscribed') return { status: 'subscribed', locale };
    if (result.status === 'unavailable') log('waitlist:subscribe-failed', { code: result.code });
    return { status: result.status };
  };

  // A token confirmed before answers from its marker; a second try within the minute waits, so a replayed link cannot hammer Zoho
  const gate = async (token: string) => ((await guard.alreadyConfirmed(token)) ? 'confirmed' : (await guard.admit(token)) ? 'open' : 'busy');

  const confirm = async (token: string): Promise<ConfirmResult> => {
    const opened = openToken<ConfirmPayload>('confirm', token, keys, now());
    if (opened.status !== 'valid') return { status: opened.status };
    const state = await gate(token).catch(() => undefined);
    if (!state) return log('waitlist:guard-failed', {}), { status: 'unavailable' };
    if (state === 'confirmed') return { status: 'subscribed', locale: opened.payload.locale };
    if (state === 'busy') return log('waitlist:confirm-throttled', {}), { status: 'unavailable' };
    const result = await subscribe(opened.payload).catch((error: unknown) => (unexpected('confirm', error), { status: 'unavailable' as const }));
    if (result.status === 'subscribed') await guard.markConfirmed(token).catch(() => log('waitlist:mark-failed', {}));
    return result;
  };

  const confirmSubscription = (token: string) => timed<ConfirmResult>('confirm', confirm(token), { status: 'unavailable' });

  return { requestConfirmation, submitContact, readConfirmation, confirmSubscription };
};
