import type { ReactElement } from "react";
import { formatNumber } from "../../lib/format";
import { Meter, type MeterTone } from "./Meter";
import { rowClass } from "./Panel";
import { StockBadge, stockLevel } from "./StockBadge";

interface StockRowProps {
  name: string;
  sku: string;
  onHand: number;
  reorderAt: number;
}

const tones: Record<ReturnType<typeof stockLevel>, MeterTone> = {
  out: "danger",
  low: "warning",
  ok: "success",
};

export function StockRow({ name, sku, onHand, reorderAt }: StockRowProps): ReactElement {
  return (
    <li className={rowClass}>
      <div className="min-w-0 flex-1 basis-40">
        <p className="m-0 t-body font-semibold text-(--text-primary)">{name}</p>
        <p className="m-0 t-mono t-subhead text-(--text-secondary)">{sku}</p>
      </div>
      <div className="w-24 shrink-0">
        <Meter
          value={Math.min(onHand, reorderAt)}
          max={Math.max(reorderAt, 1)}
          label={`${name} stock against its reorder level`}
          tone={tones[stockLevel(onHand, reorderAt)]}
        />
      </div>
      <div className="text-right">
        <p className="m-0 t-callout font-semibold tabular text-(--text-primary)">{formatNumber(onHand)} left</p>
        <p className="m-0 t-subhead tabular text-(--text-secondary)">Reorder at {formatNumber(reorderAt)}</p>
      </div>
      <StockBadge onHand={onHand} reorderAt={reorderAt} />
    </li>
  );
}
