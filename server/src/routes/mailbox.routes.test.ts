import { describe, expect, it } from "vitest";

import type { MailboxClient } from "../lib/mailbox/imap.js";
import { InvoiceDraft } from "../models/InvoiceDraft.js";
import { Setting } from "../models/Setting.js";
import { claimLease } from "../repositories/setting.repository.js";
import { checkMailbox, pollIfLeader, pollMessage } from "../services/mailbox.service.js";
import { bearer, call, seedSupplier } from "../test/route-helpers.js";

const PDF = Buffer.from("%PDF-1.4\nfake invoice\n");

function mail(from: string, subject: string, files: { name: string; type: string; data: Buffer }[]): Buffer {
  const parts = files.map(
    (f) => `--b\r\nContent-Type: ${f.type}; name="${f.name}"\r\nContent-Disposition: attachment; filename="${f.name}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${f.data.toString("base64")}\r\n`,
  );
  return Buffer.from(
    `From: ${from}\r\nTo: parts@accretion.example\r\nSubject: ${subject}\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary="b"\r\n\r\n--b\r\nContent-Type: text/plain\r\n\r\nPlease find attached.\r\n${parts.join("")}--b--\r\n`,
  );
}

function fake(mails: Buffer[]): { client: MailboxClient; seen: number[]; closed: () => boolean } {
  const seen: number[] = [];
  let closed = false;
  return {
    seen,
    closed: () => closed,
    client: {
      fetchUnseen: async () => mails.map((source, i) => ({ uid: i + 1, source })),
      markSeen: async (uids) => void seen.push(...uids),
      close: async () => void (closed = true),
    },
  };
}

describe("the invoice mailbox", () => {
  it("should turn mails with a PDF into staged invoices, match the vendor, read tax or proforma, and mark them read", async () => {
    await seedSupplier("Bosch India");
    const f = fake([
      mail("Bosch Accounts <ar@bosch.in>", "Tax Invoice BI-2026-41", [{ name: "BI-2026-41.pdf", type: "application/pdf", data: PDF }]),
      mail("Lumax <sales@lumax.example>", "Proforma PI-9", [{ name: "pi9.pdf", type: "application/pdf", data: PDF }, { name: "notes.txt", type: "text/plain", data: Buffer.from("x") }]),
    ]);
    const result = await checkMailbox(async () => f.client, true);
    expect(result).toEqual({ mails: 2, added: 2, duplicates: 0, unreadable: 0 });
    const drafts = await InvoiceDraft.find().sort({ invoice_no: 1 });
    expect(drafts.map((d) => [d.supplier_name, d.invoice_no, d.kind, d.received_from, d.status])).toEqual([
      ["Bosch India", "BI-2026-41", "tax", "mailbox", "staged"],
      ["Lumax", "PI-9", "proforma", "mailbox", "staged"],
    ]);
    expect(drafts[0].file_id).toBeDefined();
    expect(f.seen).toEqual([1, 2]);
    expect(f.closed()).toBe(true);
    expect(pollMessage(result)).toBe("2 new invoices.");
  });

  it("should not add the same invoice twice, and should count attachments it can't read", async () => {
    const m = mail("Bosch <a@bosch.in>", "Invoice INV-5", [{ name: "inv5.pdf", type: "application/pdf", data: PDF }, { name: "scan.pdf", type: "application/pdf", data: PDF }, { name: "fake.pdf", type: "application/pdf", data: Buffer.from("not a pdf") }]);
    const first = await checkMailbox(async () => fake([m]).client, true);
    expect(first).toMatchObject({ added: 1, unreadable: 0 });
    const again = await checkMailbox(async () => fake([m]).client, true);
    expect(again).toMatchObject({ added: 0, duplicates: 1 });
    expect(await InvoiceDraft.countDocuments()).toBe(1);
    const noNumber = mail("x@y.example", "Hello", [{ name: "scan.pdf", type: "application/pdf", data: PDF }]);
    expect(await checkMailbox(async () => fake([noNumber]).client, true)).toMatchObject({ added: 0, unreadable: 1 });
  });

  it("should record that it is connected, and when it could not connect", async () => {
    await checkMailbox(async () => fake([]).client, true);
    expect(((await Setting.findById("mailbox"))?.value as { connected: boolean }).connected).toBe(true);
    await expect(
      checkMailbox(async () => {
        throw new Error("Invalid credentials");
      }, true),
    ).rejects.toMatchObject({ code: "MAILBOX_UNREACHABLE" });
    const value = (await Setting.findById("mailbox"))?.value as { connected: boolean; last_error: string };
    expect(value).toMatchObject({ connected: false, last_error: "Invalid credentials" });
  });

  it("should say the mailbox isn't set up, rather than pretend, and let only the owner ask", async () => {
    const res = await call("post", "/api/invoices/mailbox/check", await bearer("admin"), {});
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("MAILBOX_NOT_CONFIGURED");
    expect((await call("post", "/api/invoices/mailbox/check", await bearer("manager"), {})).status).toBe(403);
    const list = await call("get", "/api/invoices", await bearer("admin"));
    expect(list.body.meta.mailbox).toMatchObject({ configured: false });
  });

  it("should let only one process check per round when several run the timer", async () => {
    let checks = 0;
    const check = async (): Promise<void> => void (checks += 1);
    const results = await Promise.all([pollIfLeader(15, check), pollIfLeader(15, check), pollIfLeader(15, check)]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(checks).toBe(1);
  });

  it("should hand the lease on once it has run out", async () => {
    const now = new Date();
    expect(await claimLease("job", 1000, now)).toBe(true);
    expect(await claimLease("job", 1000, new Date(now.getTime() + 500))).toBe(false);
    expect(await claimLease("job", 1000, new Date(now.getTime() + 1500))).toBe(true);
  });

  it("should say the reader isn't set up when asked to read an invoice, and keep it from storekeepers", async () => {
    const draft = await InvoiceDraft.create({ supplier_name: "Acme", supplier_name_lc: "acme", invoice_no: "R-1", lines: [], status: "staged", kind: "tax" });
    const path = `/api/invoices/${draft.id}/read`;
    const res = await call("post", path, await bearer("admin"), {});
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("READER_NOT_CONFIGURED");
    expect((await call("post", path, await bearer("store"), {})).status).toBe(403);
  });
});
