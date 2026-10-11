import { describe, expect, it } from "vitest";

import { readInvoiceMarkdown } from "./invoice-table.js";

const TAX = `
# TAX INVOICE
Acme Auto Parts Pvt Ltd  GSTIN: 27AABCA1234F1Z5
Invoice No: INV-1042

| S.No | Description of Goods | HSN/SAC | Qty | Rate | GST % | Amount |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Brake pad set, front | 8708 | 10 Nos | 450.00 | 18% | 4,500.00 |
| 2 | Oil filter<br>heavy duty | 8421 | 4 | ₹1,250.50 | 18 | 5,002.00 |
| 3 | Ball bearing 6205 | 8482 | 2 | | 28% | 900.00 |
| | Total | | 16 | | | 10,402.00 |

Amount in words: ...
`;

describe("readInvoiceMarkdown", () => {
  it("should read each item with quantity, rate, HSN and GST, and skip the total row", () => {
    const { lines, gstin } = readInvoiceMarkdown(TAX);
    expect(gstin).toBe("27AABCA1234F1Z5");
    expect(lines).toEqual([
      {
        description: "Brake pad set, front",
        qty: 10,
        rate: 450,
        hsn: "8708",
        gstRate: 18,
      },
      {
        description: "Oil filter heavy duty",
        qty: 4,
        rate: 1250.5,
        hsn: "8421",
        gstRate: 18,
      },
      {
        description: "Ball bearing 6205",
        qty: 2,
        rate: 450,
        hsn: "8482",
        gstRate: 28,
      },
    ]);
  });

  it("should add CGST and SGST into one GST rate", () => {
    const md = `| Item | Qty | Price | CGST % | SGST % |\n|---|---|---|---|---|\n| Fan belt | 3 | 200 | 9 | 9 |`;
    expect(readInvoiceMarkdown(md).lines).toEqual([
      { description: "Fan belt", qty: 3, rate: 200, gstRate: 18 },
    ]);
  });

  it("should not take an amount for a GST rate", () => {
    const md = `| Particulars | Quantity | Rate | Tax |\n|---|---|---|---|\n| Gasket kit | 1 | 700 | 126.00 |`;
    expect(readInvoiceMarkdown(md).lines[0]).toEqual({
      description: "Gasket kit",
      qty: 1,
      rate: 700,
    });
  });

  it("should join an item table that runs over a page", () => {
    const md = `| Description | Qty | Rate |\n|---|---|---|\n| A | 1 | 10 |\n\ntext between\n\n| Description | Qty | Rate |\n|---|---|---|\n| B | 2 | 20 |`;
    expect(readInvoiceMarkdown(md).lines.map((l) => l.description)).toEqual([
      "A",
      "B",
    ]);
  });

  it("should read a table whose headers carry the box above it, with HSN inside the description and an IGST rate-and-amount column", () => {
    const box =
      "Tax Invoice Place of Supply - Invoice No./Date: TG1 / 28.09.2026";
    const party =
      "Supplier : Lohia Corp GSTIN: 09AAKCK2932Q1ZU - Seller Order Ref: 1045";
    const md = [
      `| ${box} - SN | ${box} - Material Code Catalog No. | ${box} - Description of Goods HSN | ${party} - Rate | ${party} - Qty UoM | ${party} - Basic Value | ${party} - Other Charge(s) | ${party} - Discount(s) | ${party} - Taxable Value | Ack Date : 28.09.2026 - IGST Rate Amount | Ack Date : 28.09.2026 - Internal Ref No: 1060 |`,
      "|---|---|---|---|---|---|---|---|---|---|---|",
      "| 1 | 11422652000 11422652000 | Pulley Drive Shaft 84799090 | 2,745.00 | 1 EA | 2,745.00 | 109.81 | 137.25- | 2,717.56 | 18.00 % 489.16 | |",
      "| Total | Total | Total | Total | Total | 2745 | 109.81 | 137.25- | 2,717.56 | 489.16 | |",
      "| 8000873125 | ( 4.000 | | | | | | | | Total Invoice Value: | 3,206.72 |",
      "| Case Numbers | Case Numbers | Case Numbers | Case Numbers | Case Numbers | Case Numbers | Case Numbers | Case Numbers | Case Numbers | Case Numbers | Case Numbers |",
    ].join("\n");
    const { lines, gstin } = readInvoiceMarkdown(md);
    expect(gstin).toBe("09AAKCK2932Q1ZU");
    expect(lines).toEqual([
      {
        description: "Pulley Drive Shaft",
        qty: 1,
        rate: 2745,
        hsn: "84799090",
        gstRate: 18,
      },
    ]);
  });

  it("should find nothing in text with no item table", () => {
    expect(
      readInvoiceMarkdown(
        "Just a letter.\n\n| Bank | Account |\n|---|---|\n| X | 123 |",
      ).lines,
    ).toEqual([]);
  });
});
