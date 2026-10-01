import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GlassSheet } from "./GlassSheet";

const CHROME = "Mozilla/5.0 (Macintosh) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
const SAFARI =
  "Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";

function setReducedTransparency(on: boolean): void {
  const original = window.matchMedia;
  vi.spyOn(window, "matchMedia").mockImplementation((q: string) => {
    const mql = original(q);
    return { ...mql, matches: q.includes("reduced-transparency") ? on : mql.matches } as MediaQueryList;
  });
}

const sheet = (): HTMLElement => screen.getByText("content").closest(".glass-sheet") as HTMLElement;

afterEach(() => vi.restoreAllMocks());

describe("GlassSheet", () => {
  it("should add refract when the browser is Chromium", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(CHROME);
    render(<GlassSheet>content</GlassSheet>);
    expect(sheet()).toHaveClass("refract");
    expect(document.getElementById("glass-refract")).not.toBeNull();
  });

  it("should keep the frosted sheet without refract when the browser is Safari", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(SAFARI);
    render(<GlassSheet>content</GlassSheet>);
    expect(sheet()).not.toHaveClass("refract");
    expect(sheet()).not.toHaveClass("solid");
    expect(document.getElementById("glass-refract")).toBeNull();
  });

  it("should drop the backdrop filter when the user prefers reduced transparency", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(CHROME);
    setReducedTransparency(true);
    render(<GlassSheet>content</GlassSheet>);
    expect(sheet()).toHaveClass("solid");
    expect(sheet()).not.toHaveClass("refract");
    expect(document.getElementById("glass-refract")).toBeNull();
  });
});
