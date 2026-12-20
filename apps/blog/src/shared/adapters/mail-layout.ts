import tokens from '@nasqa/trama-theme-opta/tokens.json' with { type: 'json' };
import resolved from '@nasqa/trama-theme-opta/tokens.resolved.json' with { type: 'json' };

// One plain layout for every message the blog sends (sign-in code, invitation): a heading, paragraphs, an optional code or button, and why the
// person got it. The caller translates every string, so this stays a pure function of its input
export type MailContent = {
  locale: string;
  subject: string;
  preheader: string;
  heading: string;
  paragraphs: string[];
  code?: string;
  action?: { label: string; url: string; fallback: string };
  // Lines after the code or the button
  closing?: string[];
  reason: string;
  organization: string;
};

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] as string);

// Email clients read no CSS variables, so the colours are the light theme's literal hex; the metas ask for light only
const { light } = resolved;
const color = {
  canvas: light['color.surface.canvas'].hex,
  raised: light['color.surface.raised'].hex,
  border: light['color.border.subtle'].hex,
  text: light['color.text.primary'].hex,
  muted: light['color.text.secondary'].hex,
  action: light['color.action.solid'].hex,
  onAction: light['color.action.on-solid'].hex,
  link: light['color.action.text-low'].hex,
};

// Single quotes, since the stacks sit inside double-quoted style attributes
const fontStack = (families: string[]) => families.map((family) => (/\s/.test(family) ? `'${family}'` : family)).join(',');
const display = fontStack(tokens.font.family.display.$value);
const body = fontStack(tokens.font.family.body.$value);
const mono = "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";
const typeStyle = (size: number, lineHeight: number, tone: string) =>
  `font-family:${body};font-size:${size}px;line-height:${lineHeight}px;mso-line-height-rule:exactly;color:${tone}`;
const table = 'role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"';

export const renderMail = ({ locale, subject, preheader, heading, paragraphs, code, action, closing = [], reason, organization }: MailContent) => {
  if (action && !(URL.canParse(action.url) && /^https?:$/.test(new URL(action.url).protocol))) throw new Error('Mail links must be absolute http(s) URLs');

  const paragraph = (text: string) => `<p style="margin:0 0 16px;${typeStyle(16, 24, color.text)}">${escapeHtml(text)}</p>`;
  const codeBlock = code
    ? `<table ${table}><tr><td align="center" style="padding:8px 0 24px"><span style="display:inline-block;padding:14px 24px;border:1px solid ${color.border};border-radius:7px;font-family:${mono};font-size:32px;line-height:40px;letter-spacing:8px;font-weight:700;color:${color.text}">${escapeHtml(code)}</span></td></tr></table>`
    : '';
  const actionBlock = action
    ? `<table ${table}><tr><td style="padding:8px 0 24px"><a href="${escapeHtml(action.url)}" style="display:inline-block;padding:14px 28px;border-radius:7px;background-color:${color.action};color:${color.onAction};font-family:${body};font-size:16px;line-height:20px;font-weight:600;text-decoration:none">${escapeHtml(action.label)}</a></td></tr></table>
<p style="margin:0 0 24px;padding-top:16px;border-top:1px solid ${color.border};${typeStyle(13, 20, color.muted)}">${escapeHtml(action.fallback)}<br><a href="${escapeHtml(action.url)}" style="color:${color.link};word-break:break-all">${escapeHtml(action.url)}</a></p>`
    : '';

  const html = `<!doctype html>
<html lang="${escapeHtml(locale)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:${color.canvas}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(preheader)}</div>
<table ${table} bgcolor="${color.canvas}"><tr><td align="center" style="padding:32px 16px">
<div style="max-width:560px;text-align:left">
<table ${table} bgcolor="${color.raised}" style="background-color:${color.raised};border:1px solid ${color.border};border-radius:12px"><tr><td style="padding:32px 28px">
<h1 style="margin:0 0 16px;font-family:${display};font-size:26px;line-height:32px;font-weight:700;color:${color.text}">${escapeHtml(heading)}</h1>
${paragraphs.map(paragraph).join('\n')}
${codeBlock}${actionBlock}
${closing.map(paragraph).join('\n')}
</td></tr></table>
<p style="margin:16px 4px 0;${typeStyle(12.5, 19, color.muted)}">${escapeHtml(reason)}<br>${escapeHtml(organization)}</p>
</div>
</td></tr></table>
</body>
</html>`;

  const text = [heading, ...paragraphs, ...(code ? [code] : []), ...(action ? [`${action.label}: ${action.url}`] : []), ...closing, reason, organization].join('\n\n');

  return { html, text };
};
