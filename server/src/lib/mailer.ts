import nodemailer, { type Transporter } from "nodemailer";

import { config } from "./env.js";

export interface MailInput {
  to: string;
  subject: string;
  text: string;
}

let transport: Transporter | undefined;

function getTransport(): { transport: Transporter; from: string } {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM } = config;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS || !MAIL_FROM) {
    throw new Error(
      "SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and MAIL_FROM must be set to send mail.",
    );
  }
  transport ??= nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });
  return { transport, from: MAIL_FROM };
}

export async function sendMail({
  to,
  subject,
  text,
}: MailInput): Promise<void> {
  const { transport: t, from } = getTransport();
  await t.sendMail({ from, to, subject, text });
}
