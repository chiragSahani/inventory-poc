import type { ReactElement } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { GROUPS, GROUP_TEXT, reportLink, reportsOptions } from "../lib/reports";
import { Alert } from "../components/ui/Alert";
import { Card } from "../components/ui/Card";
import { Icon } from "../components/ui/Icon";
import { Skeleton } from "../components/ui/Skeleton";

const MAIN = "mx-auto w-full max-w-(--content-max) px-4 pt-6 pb-12 min-[900px]:px-8 min-[900px]:pt-8";

export function ReportsPage(): ReactElement {
  const query = useQuery(reportsOptions());
  const reports = query.data ?? [];
  return (
    <main id="main" tabIndex={-1} aria-busy={query.isPending} className={MAIN}>
      <header className="max-w-2xl">
        <h1 className="m-0 t-h1 text-(--text-primary)">Reports</h1>
        <p className="m-0 mt-1 t-small text-(--text-secondary)">Pick a report, choose the dates, then read it here or download it as Excel or PDF.</p>
      </header>
      {query.isError ? (
        <div className="mt-6 rounded-(--radius-xl) bg-(--bg-surface)">
          <Alert bare message={query.error.message} onRetry={() => void query.refetch()} />
        </div>
      ) : null}
      {query.isPending ? <Skeleton className="mt-6 h-40 w-full" /> : null}
      {GROUPS.map((group) => {
        const list = reports.filter((r) => r.group === group);
        if (list.length === 0) return null;
        return (
          <section key={group} aria-labelledby={`g-${group}`} className="mt-8">
            <h2 id={`g-${group}`} className="m-0 t-h2 text-(--text-primary)">
              {GROUP_TEXT[group]}
            </h2>
            <ul className="m-0 mt-3 grid list-none gap-4 p-0 min-[700px]:grid-cols-2 min-[1100px]:grid-cols-3">
              {list.map((r) => (
                <li key={r.id}>
                  <Card className="h-full transition-shadow duration-(--motion-fast) hover:shadow-e2">
                    <Link to={reportLink(r.id)} className="flex h-full items-start gap-3 p-4 text-(--text-primary) no-underline">
                      <span className="grid size-9 shrink-0 place-items-center rounded-(--radius-lg) bg-(--bg-selected) text-(--text-secondary)">
                        <Icon name="chart" size={20} />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="t-h3">{r.title}</span>
                        <span className="t-small text-(--text-secondary)">{r.about}</span>
                      </span>
                      <Icon name="chevronRight" size={16} className="mt-0.5 shrink-0 text-(--text-tertiary)" />
                    </Link>
                  </Card>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </main>
  );
}
