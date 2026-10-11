import type { QueryClient } from "@tanstack/react-query";
import { DASHBOARD_KEY } from "./dashboard";
import { INSIGHTS_KEY } from "./insights";
import { LOW_STOCK_KEY } from "./lowStock";
import { PO_KEY } from "./purchaseOrders";
import { REQUESTS_KEY } from "./requests";

/** Anything that moves stock makes every list that shows stock, orders or requests stale. */
export function invalidateStock(client: QueryClient): Promise<unknown> {
  return Promise.all(
    [["parts"], DASHBOARD_KEY, INSIGHTS_KEY, LOW_STOCK_KEY, PO_KEY, REQUESTS_KEY].map((queryKey) => client.invalidateQueries({ queryKey })),
  );
}
