import 'server-only';
import { env } from '../env';
import { createStandInMail } from './mail-stand-in';
import { createZeptoMail } from './mail-zeptomail';
import type { MailPort } from './ports';

let cached: MailPort | undefined;

const create = (): MailPort => {
  const { MAIL_ADAPTER, ZEPTOMAIL_TOKEN, MAIL_FROM_ADDRESS, STANDIN_DIR } = env();
  if (MAIL_ADAPTER === 'stand-in') return createStandInMail(STANDIN_DIR);
  if (MAIL_ADAPTER === 'off') return { send: async () => Promise.reject(new Error('mail: MAIL_ADAPTER is off')) };
  // env() refuses a zeptomail adapter without these; this keeps a broken invariant from falling back to something else
  if (!ZEPTOMAIL_TOKEN || !MAIL_FROM_ADDRESS) throw new Error('MAIL_ADAPTER=zeptomail needs ZEPTOMAIL_TOKEN and MAIL_FROM_ADDRESS');
  return createZeptoMail({ token: ZEPTOMAIL_TOKEN, fromAddress: MAIL_FROM_ADDRESS });
};

// Chosen by MAIL_ADAPTER; the production build refuses the stand-in. With off, sending fails: sign-in by e-mail is unavailable
export const mail = (): MailPort => (cached ??= create());
export const mailIsOff = () => env().MAIL_ADAPTER === 'off';
