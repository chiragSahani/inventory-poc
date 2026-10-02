import type { ReactElement } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth, type Role } from "../lib/auth";
import { partsListOptions, type PartsPage } from "../lib/parts";
import { Spinner } from "../components/Buttons";

interface Shortcut {
  to: string;
  title: string;
  note: string;
  roles?: Role[];
}

const shortcuts: Shortcut[] = [
  { to: "/scan", title: "Scan", note: "Issue or receive a part" },
  { to: "/requests", title: "Requests", note: "Approve what mechanics ask for" },
  { to: "/parts", title: "Parts", note: "Search, add and print labels" },
  { to: "/low-stock", title: "Low stock", note: "See what to order next" },
  { to: "/users", title: "Users", note: "Who can sign in", roles: ["admin"] },
];

const card = "rounded-[16px] border-[0.5px] border-hair bg-fill shadow-soft";

function Stat({ label, value, to }: { label: string; value: number | undefined; to: string }): ReactElement {
  return (
    <Link
      to={to}
      className={`${card} block min-h-[44px] px-5 py-4 text-label no-underline hover:border-label-4`}
    >
      <p className="m-0 text-[13px] font-medium text-label-2">{label}</p>
      <p className="m-0 mt-1 text-[34px] font-semibold leading-none tracking-[-0.03em] tabular-nums">
        {value === undefined ? <Spinner /> : value}
      </p>
    </Link>
  );
}

export function DashboardPage(): ReactElement {
  const auth = useAuth();
  const all = useQuery(partsListOptions({ q: "", notPrinted: false, page: 1, limit: 1 }));
  const unprinted = useQuery(partsListOptions({ q: "", notPrinted: true, page: 1, limit: 1 }));
  if (auth.status !== "signedIn") return <></>;
  const total = (all.data as PartsPage | undefined)?.total;
  const toPrint = (unprinted.data as PartsPage | undefined)?.total;
  const links = shortcuts.filter((s) => !s.roles || s.roles.includes(auth.user.role));

  return (
    <main className="mx-auto max-w-[960px] px-4 pb-10 md:px-10 md:pt-12">
      <h1 className="m-0 pt-2 text-[26px] font-semibold leading-[1.1] tracking-[-0.022em] md:text-[30px]">
        Dashboard
      </h1>
      <p className="m-0 mt-1.5 text-[15px] text-label-2">Welcome back, {auth.user.name}.</p>

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <Stat label="Parts in the list" value={total} to="/parts" />
        <Stat label="Labels to print" value={toPrint} to="/parts?printed=false" />
      </div>
      {all.isError ? (
        <p role="alert" className="mt-3 text-[14px] text-danger">
          {all.error.message}
        </p>
      ) : null}

      <h2 className="m-0 mt-8 text-[16px] font-semibold">Go to</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {links.map((s) => (
          <Link
            key={s.to}
            to={s.to}
            className={`${card} block min-h-[44px] px-5 py-4 text-label no-underline hover:border-label-4`}
          >
            <p className="m-0 text-[16px] font-semibold">{s.title}</p>
            <p className="m-0 mt-0.5 text-[14px] text-label-2">{s.note}</p>
          </Link>
        ))}
      </div>
    </main>
  );
}
