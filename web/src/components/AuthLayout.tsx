import type { ReactElement, ReactNode } from "react";
import { BrandLogo } from "./Brand";

// Logo top-left, the form centred on the canvas, a quiet footer. No header bar or card; the background is a soft gradient only.
export function AuthLayout({ children }: { children: ReactNode }): ReactElement {
  return (
    <div className="auth-bg flex min-h-dvh flex-col px-5 md:px-10">
      <div className="pt-5 md:pt-8">
        <BrandLogo className="h-7 w-auto md:h-10" />
      </div>
      <main className="mx-auto grid w-full max-w-[400px] flex-1 content-center py-8">{children}</main>
      <footer className="pb-6 text-center text-[12px] text-ink-muted">
        © 2026 Accretion Industries · Secure Inventory System
      </footer>
    </div>
  );
}
