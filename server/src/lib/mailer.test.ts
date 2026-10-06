import { describe, expect, it } from "vitest";

import { sendViaResend } from "./mailer.js";

const mail = { to: "ravi@example.com", subject: "Hello", text: "Body" };
const settings = { key: "re_test", from: "Accretion <onboarding@resend.dev>", replyTo: "owner@example.com" };

describe("sendViaResend", () => {
  it("should post the mail with the key, one recipient and the reply-to address", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetcher = (async (url: string, init: RequestInit) => (calls.push({ url, init }), new Response("{}", { status: 200 }))) as unknown as typeof fetch;
    await sendViaResend(mail, settings, fetcher);
    expect(calls[0].url).toBe("https://api.resend.com/emails");
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe("Bearer re_test");
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ from: settings.from, to: ["ravi@example.com"], subject: "Hello", text: "Body", reply_to: "owner@example.com" });
  });

  it("should say why Resend refused, so an unverified domain is not a mystery", async () => {
    const fetcher = (async () => new Response(JSON.stringify({ message: "You can only send testing emails to your own email address." }), { status: 403 })) as unknown as typeof fetch;
    await expect(sendViaResend(mail, settings, fetcher)).rejects.toThrow("403): You can only send testing emails");
  });
});
