import { useEffect, useState, type ReactElement } from "react";
import { useQuery } from "@tanstack/react-query";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { DEFAULT_PARAMS, partsListOptions } from "../../lib/parts";
import { MOVE_KINDS, PERIODS, type ReportInfo, type ReportParams } from "../../lib/reports";
import { Select } from "../ui/Select";
import { TextField } from "../ui/TextField";

interface Props {
  info: ReportInfo;
  params: ReportParams;
  onChange: (changes: Record<string, string | null>) => void;
}

const GROUP_BY = [
  { value: "part", label: "Part" },
  { value: "category", label: "Category" },
  { value: "machine", label: "Machine" },
  { value: "mechanic", label: "Customer" },
];
const IDLE = [
  { value: "dead", label: "Dead only" },
  { value: "slow", label: "Slow only" },
];

// A part code is searched for once typing has paused, so each key doesn't ask the server again.
function CodeField({ value, onChange }: { value: string; onChange: (v: string) => void }): ReactElement {
  const [text, setText] = useState(value);
  const settled = useDebouncedValue(text.trim(), 400);
  useEffect(() => {
    if (settled !== value) onChange(settled);
  }, [settled, value, onChange]);
  return <TextField label="Part code" value={text} onChange={(e) => setText(e.target.value)} mono autoComplete="off" />;
}

export function ReportControls({ info, params, onChange }: Props): ReactElement {
  const categories = useQuery({ ...partsListOptions(DEFAULT_PARAMS, 1), enabled: info.id === "valuation" }).data?.categories ?? [];
  const custom = params.period === "custom";
  return (
    <div className="grid gap-3 min-[600px]:grid-cols-2 min-[1100px]:grid-cols-4">
      {info.period ? (
        <Select
          label="Period"
          value={params.period || "month"}
          options={PERIODS}
          onChange={(v) => onChange({ period: v === "month" ? null : v, from: null, to: null })}
        />
      ) : null}
      {info.period && custom ? (
        <>
          <TextField label="From" type="date" value={params.from ?? ""} onChange={(e) => onChange({ from: e.target.value })} />
          <TextField label="To" type="date" value={params.to ?? ""} onChange={(e) => onChange({ to: e.target.value })} />
        </>
      ) : null}
      {info.id === "consumption" ? <Select label="Group by" value={params.by || "part"} options={GROUP_BY} onChange={(v) => onChange({ by: v === "part" ? null : v })} /> : null}
      {info.id === "dead-slow" ? <Select label="Show" value={params.cls ?? ""} placeholder="Dead and slow" options={IDLE} onChange={(v) => onChange({ cls: v })} /> : null}
      {info.id === "valuation" ? <Select label="Category" value={params.category ?? ""} placeholder="All categories" options={categories.map((c) => ({ value: c, label: c }))} onChange={(v) => onChange({ category: v })} /> : null}
      {info.id === "movements" ? (
        <>
          <Select label="What happened" value={params.type ?? ""} placeholder="Everything" options={MOVE_KINDS} onChange={(v) => onChange({ type: v })} />
          <CodeField value={params.sku ?? ""} onChange={(v) => onChange({ sku: v })} />
        </>
      ) : null}
    </div>
  );
}
