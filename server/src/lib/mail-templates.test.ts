import { describe, expect, it } from "vitest";

import { renderLinkEmail } from "./mail-templates.js";

const base = {
  name: "Asha",
  link: "https://store.example.in/invite/tok_123",
  origin: "https://store.example.in",
};

describe("renderLinkEmail", () => {
  it("should name the role and put the link in the button and the text when inviting", () => {
    const mail = renderLinkEmail({ ...base, kind: "invite", role: "store" });
    expect(mail.subject).toBe("Set your password for Accretion Industries");
    expect(mail.text).toContain("as a Storekeeper");
    expect(mail.text).toContain(base.link);
    expect(mail.html).toContain(`href="${base.link}"`);
    expect(mail.html).toContain(
      'src="https://store.example.in/email-logo.png"',
    );
  });

  it("should leave the role out when it is not a staff role", () => {
    expect(
      renderLinkEmail({ ...base, kind: "invite", role: "admin" }).text,
    ).not.toContain(" as a ");
  });

  it("should use reset wording when resetting a password", () => {
    const mail = renderLinkEmail({ ...base, kind: "reset" });
    expect(mail.subject).toBe("Set a new password for Accretion Industries");
    expect(mail.html).toContain("Set a new password");
  });

  it("should escape markup when the name contains HTML", () => {
    const mail = renderLinkEmail({
      ...base,
      kind: "invite",
      name: `<img src=x onerror="alert(1)">`,
    });
    expect(mail.html).not.toContain("<img src=x");
    expect(mail.html).toContain(
      "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;",
    );
  });
  it("should keep every style attribute whole when fonts are quoted", () => {
    // A double quote inside style="..." ends the attribute early and every later style is lost.
    expect(renderLinkEmail({ ...base, kind: "invite" }).html).not.toMatch(/style="[^"]*"[^\s>]/);
  });
});
