import { describe, expect, it } from "vitest";

import { InvoiceDraft } from "../models/InvoiceDraft.js";
import { InvoiceFile } from "../models/InvoiceFile.js";
import { Part } from "../models/Part.js";
import { readInvoice } from "./invoice-read.service.js";

const MD = `| Description | HSN | Qty | Rate | GST % |\n|---|---|---|---|---|\n| Brake pad set, front BP-F-220 | 8708 | 10 | 450 | 18 |\n| Mystery widget | | 3 | 20 | |`;

async function draft(over: Record<string, unknown> = {}): Promise<string> {
  const file = await InvoiceFile.create({ data: Buffer.from("%PDF-1.4"), type: "application/pdf", name: "a.pdf", size: 8 });
  const d = await InvoiceDraft.create({ supplier_name: "Acme", supplier_name_lc: "acme", invoice_no: "INV-1", lines: [], status: "staged", kind: "tax", file_id: file._id, ...over });
  return String(d._id);
}
const seedParts = (): Promise<unknown> => Part.create({ _id: "SP-1", name: "Brake pad set, front", part_no: "BP-F-220" });

describe("readInvoice", () => {
  it("should fill the lines from the reader, match only the sure ones, and keep it in review", async () => {
    await seedParts();
    const id = await draft();
    const out = await readInvoice(id, false, async () => MD, true);
    expect(out.lines).toHaveLength(2);
    expect(out.lines[0]).toMatchObject({ partId: "SP-1", qty: 10, rate: 450, hsn: "8708", gstRate: 18 });
    expect(out.lines[1].partId).toBeNull();
    expect(out.autoRead).toMatchObject({ lines: 2, error: null });
    expect(out.status).toBe("to-review");
  });

  it("should record why it failed, and leave the lines alone, when the reader is down", async () => {
    const id = await draft();
    await expect(readInvoice(id, false, async () => { throw new Error("boom"); }, true)).rejects.toMatchObject({ code: "INVOICE_UNREADABLE" });
    const d = await InvoiceDraft.findById(id);
    expect(d?.auto_read?.error).toMatch(/couldn't open/);
    expect(d?.lines).toHaveLength(0);
  });

  it("should say when the file has no table of items", async () => {
    const id = await draft();
    await expect(readInvoice(id, false, async () => "Dear sir, please find attached.", true)).rejects.toMatchObject({ code: "INVOICE_UNREADABLE", message: expect.stringContaining("No table of items") });
  });

  it("should not replace lines a person already has unless asked", async () => {
    const id = await draft({ lines: [{ description: "Typed by hand", qty: 1 }] });
    await expect(readInvoice(id, false, async () => MD, true)).rejects.toMatchObject({ code: "INVOICE_HAS_LINES" });
    expect((await readInvoice(id, true, async () => MD, true)).lines).toHaveLength(2);
  });

  it("should refuse when the server has no reader set up, and for a posted invoice", async () => {
    const id = await draft();
    await expect(readInvoice(id, false, async () => MD, false)).rejects.toMatchObject({ code: "READER_NOT_CONFIGURED" });
    await InvoiceDraft.updateOne({ _id: id }, { status: "posted" });
    await expect(readInvoice(id, false, async () => MD, true)).rejects.toBeDefined();
  });
});
