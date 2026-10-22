// Values copied from web/src/styles/tokens.css: mail clients don't support CSS variables or <style> reliably,
// so every style is inline. Keep these in step with the app's tokens.
const T = {
  canvas: "#f6f7f9",
  surface: "#ffffff",
  sunken: "#eef0f3",
  text: "#111827",
  textSecondary: "#4b5563",
  textTertiary: "#6b7280",
  border: "#e5e7eb",
  action: "#c8102e",
  brand: "#f8101c",
  // Single quotes: these go inside style="..." attributes.
  font: "'IBM Plex Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Noto Sans', sans-serif",
  mono: "'IBM Plex Mono', ui-monospace, 'SF Mono', Menlo, monospace",
};

// Only staff roles get named; any other role just reads "added to the app".
const ROLE_LABEL: Partial<Record<string, string>> = {
  manager: "Manager",
  store: "Storekeeper",
};

export interface LinkEmailInput {
  kind: "invite" | "reset";
  name: string;
  link: string;
  /** Origin the logo is served from (the web app). */
  origin: string;
  role?: string;
}

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

// Longhand properties: Outlook drops the font shorthand.
const type = (
  weight: number,
  size: number,
  lineHeight: number,
  family = T.font,
): string =>
  `font-family:${family};font-size:${size}px;line-height:${lineHeight}px;font-weight:${weight};`;

const escapeHtml = (s: string): string =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

function copyFor({ kind, name, role }: LinkEmailInput): {
  subject: string;
  preheader: string;
  heading: string;
  body: string;
  button: string;
  footer: string;
} {
  if (kind === "invite") {
    const label = role ? ROLE_LABEL[role] : undefined;
    const as = label ? ` as a ${label}` : "";
    return {
      subject: "Set your password for Accretion Industries",
      preheader:
        "You've been added to the spare parts app. The link works for 7 days.",
      heading: "You're invited",
      body: `Hi ${name}, you've been added to the Accretion Industries spare parts app${as}. Set a password to sign in.`,
      button: "Set your password",
      footer:
        "You're getting this because the owner added you to the app. If you weren't expecting it, you can ignore this email.",
    };
  }
  return {
    subject: "Set a new password for Accretion Industries",
    preheader: "Use this link to set a new password. It works for 7 days.",
    heading: "Set a new password",
    body: `Hi ${name}, use the button below to set a new password for the spare parts app.`,
    button: "Set a new password",
    footer:
      "If you didn't ask for this, you can ignore this email, or tell the owner.",
  };
}

export function renderLinkEmail(input: LinkEmailInput): RenderedEmail {
  const c = copyFor(input);
  const text = `${c.body}\n\n${c.button}: ${input.link}\n\nThe link works for 7 days.\n\n${c.footer}`;
  const link = escapeHtml(input.link);
  const logo = escapeHtml(`${input.origin}/email-logo.png`);
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(c.subject)}</title>
</head>
<body style="margin:0;padding:0;background:${T.canvas};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(c.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${T.canvas};">
<tr><td align="center" style="padding:32px 16px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;background:${T.surface};border:1px solid ${T.border};border-radius:10px;border-collapse:separate;overflow:hidden;">
    <tr><td style="height:4px;line-height:4px;font-size:0;background:${T.brand};">&nbsp;</td></tr>
    <tr><td style="padding:28px 32px 0;">
      <img src="${logo}" width="170" height="43" alt="Accretion Industries" style="display:block;border:0;width:170px;height:auto;${type(600, 16, 24)}color:${T.action};">
    </td></tr>
    <tr><td style="padding:28px 32px 0;${type(600, 24, 32)}color:${T.text};">${escapeHtml(c.heading)}</td></tr>
    <tr><td style="padding:12px 32px 0;${type(400, 15, 24)}color:${T.textSecondary};">${escapeHtml(c.body)}</td></tr>
    <tr><td style="padding:28px 32px 0;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        <td bgcolor="${T.action}" style="border-radius:8px;background:${T.action};mso-padding-alt:12px 24px;">
          <a href="${link}" style="display:inline-block;padding:12px 24px;${type(600, 15, 20)}color:#ffffff;text-decoration:none;border-radius:8px;">${escapeHtml(c.button)}</a>
        </td>
      </tr></table>
    </td></tr>
    <tr><td style="padding:16px 32px 0;${type(400, 13, 18)}color:${T.textTertiary};">The link works for 7 days.</td></tr>
    <tr><td style="padding:24px 32px 0;"><div style="border-top:1px solid ${T.border};font-size:0;line-height:0;">&nbsp;</div></td></tr>
    <tr><td style="padding:16px 32px 0;${type(400, 13, 18)}color:${T.textTertiary};">If the button doesn't work, copy this link into your browser:</td></tr>
    <tr><td style="padding:8px 32px 28px;">
      <div style="padding:10px 12px;background:${T.sunken};border-radius:6px;${type(400, 12, 18, T.mono)}color:${T.text};word-break:break-all;">${link}</div>
    </td></tr>
  </table>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;">
    <tr><td style="padding:20px 32px 0;${type(400, 12, 18)}color:${T.textTertiary};text-align:center;">${escapeHtml(c.footer)}</td></tr>
    <tr><td style="padding:8px 32px 0;${type(400, 12, 18)}color:${T.textTertiary};text-align:center;">Accretion Industries &middot; Spare parts</td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
  return { subject: c.subject, text, html };
}
