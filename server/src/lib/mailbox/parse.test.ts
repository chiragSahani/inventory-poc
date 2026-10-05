import { describe, expect, it } from "vitest";

import { candidatesFrom, findInvoiceNumber, kindOf, supplierOf } from "./parse.js";

const pdf = (filename: string) => ({ filename, contentType: "application/pdf", content: Buffer.from("%PDF-1.4") });

describe("findInvoiceNumber", () => {
  it("should read the number from the subject, or from the file name when the subject has none", () => {
    expect(findInvoiceNumber("Tax Invoice No. BI/2026/0412 attached", "x.pdf")).toBe("BI/2026/0412");
    expect(findInvoiceNumber("Documents", "INV-1042.pdf")).toBe("INV-1042");
    expect(findInvoiceNumber("Invoice #A-77 for October", "scan.pdf")).toBe("A-77");
    expect(findInvoiceNumber("Hello", "scan.pdf")).toBeNull();
  });
});

describe("kindOf", () => {
  it("should call anything that says proforma or quotation a proforma, and the rest a tax invoice", () => {
    expect(kindOf("Proforma invoice PI-9", "a.pdf")).toBe("proforma");
    expect(kindOf("Quotation", "a.pdf")).toBe("proforma");
    expect(kindOf("Invoice 55", "a.pdf")).toBe("tax");
  });
});

describe("supplierOf", () => {
  const known = ["Bosch India", "Lumax Auto"];
  it("should pick the known vendor by the sender's name or domain", () => {
    expect(supplierOf({ fromName: "Bosch Ltd Accounts", fromAddress: "ar@bosch.in" }, known)).toBe("Bosch India");
    expect(supplierOf({ fromName: "Accounts", fromAddress: "billing@lumax.example" }, known)).toBe("Lumax Auto");
  });
  it("should use the sender's own name when no vendor matches", () => {
    expect(supplierOf({ fromName: "Gates Traders", fromAddress: "x@gates.example" }, known)).toBe("Gates Traders");
  });
});

describe("candidatesFrom", () => {
  it("should make one candidate per readable attachment and report the ones without a number", () => {
    const { candidates, skipped } = candidatesFrom(
      { fromName: "Bosch India", fromAddress: "a@bosch.in", subject: "Invoice BI-1", files: [pdf("BI-1.pdf"), { filename: "logo.png", contentType: "image/png", content: Buffer.from("x") }, { filename: "notes.txt", contentType: "text/plain", content: Buffer.from("x") }, pdf("scan.pdf")] },
      ["Bosch India"],
    );
    expect(candidates.map((c) => [c.supplier, c.invoiceNo, c.kind])).toEqual([["Bosch India", "BI-1", "tax"]]);
    expect(skipped).toEqual([]);
  });
});
