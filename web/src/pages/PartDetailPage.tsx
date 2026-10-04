import { useEffect, useState, type ReactElement } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../lib/auth";
import { HttpError, openPdfTab, showPdf } from "../lib/http";
import { canManage, canPrint, fetchLabel, fetchQr, partOptions, type Part } from "../lib/parts";
import { Banner, PrimaryButton, SecondaryButton, Spinner } from "../components/Buttons";
import { useToast } from "../components/Toast";
import { PartFormSheet } from "../components/parts/PartFormSheet";
import { Stock } from "../components/parts/PartsList";

const TRACKING_TEXT = { bulk: "One QR on the bin", serial: "QR on every piece" };
const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

function facts(part: Part): Array<[string, string]> {
  const rows: Array<[string, string | number | null | undefined]> = [
    ["Category", part.category],
    ["Machine", part.machine],
    ["Rack", part.rack],
    ["Minimum stock", part.minStock],
    ["Lead time", part.leadDays === null || part.leadDays === undefined ? null : `${part.leadDays} days`],
    ["Expected life", part.lifeDays === null || part.lifeDays === undefined ? null : `${part.lifeDays} days`],
    ["Criticality", part.criticality],
    ["Tracking", part.tracking ? TRACKING_TEXT[part.tracking] : null],
    ["Price", part.price === null || part.price === undefined ? null : rupees.format(part.price)],
    [
      "Label",
      part.printedAt ? `Printed ${new Date(part.printedAt).toLocaleDateString("en-IN")}` : "Not printed yet",
    ],
  ];
  return rows
    .filter((r): r is [string, string | number] => r[1] !== null && r[1] !== undefined && r[1] !== "")
    .map(([k, v]) => [k, String(v)]);
}

// The QR is an SVG behind the bearer token, so it is fetched and shown from a blob URL.
function Qr({ sku }: { sku: string }): ReactElement {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    let made: string | null = null;
    fetchQr(sku)
      .then((blob) => {
        if (!alive) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [sku]);
  if (!url)
    return (
      <div className="grid size-40 place-items-center rounded-[12px] bg-well">
        <Spinner />
      </div>
    );
  return <img src={url} alt={`QR code for ${sku}`} className="size-40 rounded-[12px] bg-fill" />;
}

export function PartDetailPage(): ReactElement {
  const { sku = "" } = useParams();
  const auth = useAuth();
  const toast = useToast();
  const justAdded = (useLocation().state as { justAdded?: boolean } | null)?.justAdded === true;
  const [search] = useSearchParams();
  const [editing, setEditing] = useState(search.get("edit") === "1");
  const [problem, setProblem] = useState<string | null>(null);
  const query = useQuery(partOptions(sku));
  const part = query.data as Part | undefined;
  const role = auth.status === "signedIn" ? auth.user.role : null;

  const printLabel = (): void => {
    setProblem(null);
    showPdf(openPdfTab(), () => fetchLabel(sku)).catch((err: unknown) =>
      setProblem(err instanceof HttpError ? err.message : "Could not make the label."),
    );
  };

  if (query.isPending)
    return (
      <p role="status" className="flex items-center gap-2 px-5 py-10 text-[15px] text-label-2">
        <Spinner /> Loading part…
      </p>
    );
  if (query.isError || !part) {
    const missing = query.error instanceof HttpError && query.error.status === 404;
    return (
      <main id="main" tabIndex={-1} className="mx-auto grid max-w-[720px] gap-3 px-5 py-10">
        <Banner
          text={missing ? "We can't find that part." : (query.error?.message ?? "Could not load this part.")}
        />
        <Link to="/parts" className="text-[15px] text-accent">
          Back to parts
        </Link>
      </main>
    );
  }

  return (
    <main id="main" tabIndex={-1} className="mx-auto grid max-w-[720px] gap-4 px-4 pb-10 md:px-10 md:pt-12">
      <Link
        to="/parts"
        className="inline-flex min-h-[44px] items-center text-[15px] text-accent no-underline"
      >
        ‹ Parts
      </Link>
      {justAdded && role && canPrint(role) ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] bg-well px-4 py-3">
          <span className="text-[15px]">Part added. Print its label now?</span>
          <PrimaryButton onClick={printLabel}>Print label</PrimaryButton>
        </div>
      ) : null}
      {problem ? <Banner text={problem} /> : null}
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="m-0 text-[26px] font-semibold leading-[1.1] tracking-[-0.022em] md:text-[28px]">
            {part.name}
          </h1>
          <p className="m-0 mt-1.5 text-[15px] text-label-2">
            {part.partNo ? `Part no. ${part.partNo} · ` : ""}
            {part.sku}
          </p>
        </div>
        {role && canManage(role) ? (
          <SecondaryButton onClick={() => setEditing(true)}>Edit</SecondaryButton>
        ) : null}
      </header>

      <section className="rounded-[16px] border-[0.5px] border-hair bg-fill px-5 py-4 shadow-soft">
        <p className="m-0 text-[13px] font-medium text-label-2">In stock</p>
        <p className="m-0 mt-1 text-[48px] font-semibold leading-none tracking-[-0.03em]">
          <Stock part={part} />
        </p>
      </section>

      <section className="flex flex-wrap items-center gap-5 rounded-[16px] border-[0.5px] border-hair bg-fill px-5 py-4 shadow-soft">
        <Qr sku={part.sku} />
        <div className="grid gap-2">
          <p className="m-0 text-[15px] font-semibold">Label for this part</p>
          <p className="m-0 max-w-[260px] text-[13px] text-label-2">
            Stick it on the bin. Scanning it opens this part.
          </p>
          {role && canPrint(role) ? (
            <PrimaryButton onClick={printLabel} className="justify-self-start">
              Print label
            </PrimaryButton>
          ) : null}
        </div>
      </section>

      <dl className="m-0 grid rounded-[16px] border-[0.5px] border-hair bg-fill px-5 shadow-soft">
        {facts(part).map(([k, v]) => (
          <div
            key={k}
            className="flex justify-between gap-4 border-b-[0.5px] border-hair py-3 last:border-b-0"
          >
            <dt className="text-[14px] text-label-2">{k}</dt>
            <dd className="m-0 text-right text-[14px] font-medium">{v}</dd>
          </div>
        ))}
      </dl>

      {editing ? (
        <PartFormSheet
          mode="edit"
          part={part}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            toast("Changes saved");
          }}
        />
      ) : null}
    </main>
  );
}
