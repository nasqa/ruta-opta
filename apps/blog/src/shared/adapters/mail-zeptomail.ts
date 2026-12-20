import type { MailPort } from './ports';

// Zoho CPaaS (ZeptoMail), the provider the landing already uses: https://www.zoho.com/cpaas/help/api/email-sending.html
const endpoint = 'https://cpaas.zoho.com/v1.1/email';

type Config = { token: string; fromAddress: string; fetch?: typeof fetch; timeoutMs?: number };

// The error names the provider's status or code and nothing of the message: a recipient's address never reaches a log
export const createZeptoMail = ({ token, fromAddress, fetch: doFetch = fetch, timeoutMs = 4000 }: Config): MailPort => ({
  send: async ({ to, subject, text, html, senderName }) => {
    const response = await doFetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Zoho-enczapikey ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        from: { address: fromAddress, ...(senderName && { name: senderName }) },
        to: [{ email_address: { address: to } }],
        subject,
        textbody: text,
        ...(html && { htmlbody: html }),
        track_opens: false,
        track_clicks: false,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.ok) return;
    const body: unknown = await response.json().catch(() => undefined);
    const code = typeof body === 'object' && body !== null && 'data' in body && typeof body.data === 'object' && body.data !== null && 'error_code' in body.data ? String(body.data.error_code) : undefined;
    throw new Error(`mail: the provider answered ${response.status}${code ? ` (${code})` : ''}`);
  },
});
