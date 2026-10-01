import type { ReactElement, ReactNode } from "react";
import { ProductPanel } from "./ProductPanel";

export function AuthLayout({ children }: { children: ReactNode }): ReactElement {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-2">
      <header className="hidden h-[52px] items-center border-b-[0.5px] border-field px-8 text-[15px] font-semibold md:flex lg:hidden">
        Spare Parts Store
      </header>
      <ProductPanel />
      <main className="relative mx-auto grid min-h-dvh w-full max-w-[430px] content-start px-5 pb-[calc(28px+env(safe-area-inset-bottom))] pt-[calc(72px+env(safe-area-inset-top))] md:min-h-0 md:max-w-[380px] md:pt-[120px] md:text-center lg:mx-0 lg:min-h-dvh lg:max-w-none lg:place-content-center lg:bg-page lg:bg-[radial-gradient(circle,var(--field-border)_1px,transparent_1.2px)] lg:bg-[size:22px_22px] lg:p-0 lg:text-left">
        <div className="grid w-full lg:w-[400px]">{children}</div>
      </main>
    </div>
  );
}
