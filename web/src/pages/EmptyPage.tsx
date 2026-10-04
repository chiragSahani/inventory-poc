import type { ReactElement } from "react";

export function EmptyPage({ title, note }: { title: string; note: string }): ReactElement {
  return (
    <main id="main" tabIndex={-1} className="mx-auto max-w-[720px] px-5 pt-2 md:px-10 md:pt-14">
      <h1 className="m-0 text-[34px] font-bold leading-[1.1] tracking-[-0.022em] md:text-[40px] md:font-semibold">
        {title}
      </h1>
      <div className="mt-6 grid min-h-[200px] place-items-center rounded-ui bg-row px-6 text-center md:border md:border-field">
        <p className="m-0 text-[17px] text-label-2">{note}</p>
      </div>
    </main>
  );
}
