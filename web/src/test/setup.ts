import "@testing-library/jest-dom/vitest";
import { afterAll, afterEach, beforeAll, vi } from "vitest";
import { cleanup } from "@testing-library/react";
import { resetAuth } from "../lib/auth";
import { configure } from "@testing-library/react";
import { server } from "./server";

// The charts load on demand, and the first render in a busy test run can take a moment.
configure({ asyncUtilTimeout: 3000 });

// Reduced motion: motion.ts swaps movement for instant or very short fades.
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string): MediaQueryList =>
    ({
      matches: query.includes("prefers-reduced-motion") || query.includes("min-width: 900px"),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }) as unknown as MediaQueryList,
});

Object.defineProperty(SVGElement.prototype, "getTotalLength", {
  writable: true,
  value: (): number => 20,
});

// jsdom has no canvas; the refraction map is skipped when getContext returns null.
HTMLCanvasElement.prototype.getContext = (): null => null;

// jsdom has no blob URLs; PDFs and QR images are shown from them.
URL.createObjectURL = (): string => "blob:test";
URL.revokeObjectURL = (): void => undefined;

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
  server.events.removeAllListeners();
  resetAuth();
  localStorage.clear();
  sessionStorage.clear();
});
afterAll(() => server.close());

// jsdom has no modal <dialog>: the minimum needed for open/close state.
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement): void {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement): void {
  this.removeAttribute("open");
  this.dispatchEvent(new Event("close"));
};
