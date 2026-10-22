import nodemailer, { type Transporter } from "nodemailer";

import { config } from "./env.js";

export interface MailInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

let transport: Transporter | undefined;

function getTransport(): { transport: Transporter; from: string } {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM } = config;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS || !MAIL_FROM) {
    // The code lets callers tell "email isn't set up" apart from a send that failed.
    throw Object.assign(
      new Error("Set RESEND_API_KEY, or SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and MAIL_FROM, to send mail."),
      { code: "MAIL_NOT_CONFIGURED" },
    );
  }
  transport ??= nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });
  return { transport, from: MAIL_FROM };
}

/** Sends through Resend's HTTP API. Until a domain is verified Resend only delivers to the account owner's own address. */
export async function sendViaResend(
  { to, subject, text, html }: MailInput,
  settings: { key: string; from: string; replyTo?: string },
  fetcher: typeof fetch = fetch,
): Promise<void> {
  const res = await fetcher("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${settings.key}` },
    body: JSON.stringify({ from: settings.from, to: [to], subject, text, ...(html ? { html } : {}), ...(settings.replyTo ? { reply_to: settings.replyTo } : {}) }),
    signal: AbortSignal.timeout(15_000),
  });
  if (res.ok) return;
  const detail = (await res.json().catch(() => ({}))) as { message?: string };
  throw new Error(`Resend refused the mail (${res.status}): ${detail.message ?? "no reason given"}`);
}

export async function sendMail(input: MailInput): Promise<void> {
  if (config.RESEND_API_KEY) {
    await sendViaResend(input, {
      key: config.RESEND_API_KEY,
      from: config.MAIL_FROM ?? "Accretion Industries <onboarding@resend.dev>",
      replyTo: config.MAIL_REPLY_TO,
    });
    return;
  }
  const { transport: t, from } = getTransport();
  await t.sendMail({ from, to: input.to, subject: input.subject, text: input.text, ...(input.html ? { html: input.html } : {}), ...(config.MAIL_REPLY_TO ? { replyTo: config.MAIL_REPLY_TO } : {}) });
}
