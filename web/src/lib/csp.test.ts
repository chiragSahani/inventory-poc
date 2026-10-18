import type { HtmlTagDescriptor, IndexHtmlTransformHook } from "vite";

import { PROD_CSP, cspMeta } from "./csp";

function tags(): HtmlTagDescriptor[] {
  const hook = cspMeta().transformIndexHtml as IndexHtmlTransformHook;
  return hook.call(undefined as never, "", {} as never) as HtmlTagDescriptor[];
}

describe("cspMeta", () => {
  it("should only run when building for production", () => {
    expect(cspMeta().apply).toBe("build");
  });

  it("should inject the CSP meta tag when the page is built", () => {
    const meta = tags().find((t) => t.attrs?.["http-equiv"] === "Content-Security-Policy");
    expect(meta?.attrs?.content).toBe(PROD_CSP);
  });

  it("should block inline and eval'd scripts when the policy is applied", () => {
    const script = PROD_CSP.split("; ").find((d) => d.startsWith("script-src"));
    expect(script).toBe("script-src 'self'");
    expect(PROD_CSP).not.toContain("unsafe-eval");
  });
});
