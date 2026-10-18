import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { loadQr } from "../../lib/qr";
import { BarcodeLabel, barcodeSvg } from "./BarcodeLabel";

describe("BarcodeLabel", () => {
  it("should draw a QR code for the part code", async () => {
    const svg = barcodeSvg(await loadQr(), "SP-0142") ?? "";
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain("<path");
  });

  it("should draw no barcode for a code with odd characters, rather than build markup from it", async () => {
    const drawQr = await loadQr();
    expect(barcodeSvg(drawQr, "<script>alert(1)</script>")).toBeNull();
    expect(barcodeSvg(drawQr, "A B")).toBeNull();
    expect(barcodeSvg(drawQr, "")).toBeNull();
    const { container } = render(<BarcodeLabel code={'"><img src=x>'} name="Odd" />);
    expect(container.querySelector("svg")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
  });

  it("should show the part name in bold capitals under the QR code", async () => {
    await loadQr();
    render(<BarcodeLabel code="SP-1" name="Ball bearing 6205" />);
    const label = screen.getByRole("figure", { name: "Label for Ball bearing 6205" });
    const name = label.querySelector("figcaption");
    expect(name).toHaveTextContent("Ball bearing 6205");
    expect(name?.className).toContain("uppercase");
    expect(name?.className).toContain("font-semibold");
    expect(label.firstElementChild?.querySelector("svg")).not.toBeNull();
  });
});
