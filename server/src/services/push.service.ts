import { setTimeout as wait } from "node:timers/promises";

import { logger } from "../lib/logger.js";
import type { StockAlertItem } from "../lib/stock-alert.js";
import {
  pushEnabled,
  sendPush,
  vapidPublicKey,
  type PushMessage,
  type PushTarget,
} from "../lib/push.js";
import { findRequestById } from "../repositories/issue-request.repository.js";
import { findPartById } from "../repositories/part.repository.js";
import {
  listPosFiltered,
  statusFilter,
} from "../repositories/purchase-order.repository.js";
import {
  removeEndpoint,
  removeSubscription,
  saveSubscription,
  subscriptionsOf,
} from "../repositories/push-subscription.repository.js";
import { idsWantingAlert } from "../repositories/user.repository.js";
import type { Role } from "../types/auth.types.js";
import type { NotifyKey } from "../types/profile.types.js";

// Longer than the 10 second undo, so nobody is told about a request or a decision that was taken back.
export const UNDO_GRACE_MS = 12_000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface CreatedAlert {
  id: string;
  status: string;
  partName: string;
  qty: number;
  kind?: "issue" | "receive";
  requesterRole?: "store" | "manager" | "admin";
  requestedBy: string;
}

export const pushPublicKey = (): { publicKey: string | null } => ({
  publicKey: vapidPublicKey(),
});

export async function subscribePush(
  userId: string,
  target: PushTarget,
): Promise<void> {
  await saveSubscription(userId, target);
}

export async function unsubscribePush(
  userId: string,
  endpoint: string,
): Promise<void> {
  await removeSubscription(userId, endpoint);
}

async function deliver(
  key: NotifyKey,
  userIds: string[],
  message: PushMessage,
): Promise<void> {
  const targets = await subscriptionsOf(userIds);
  const results = await Promise.allSettled(
    targets.map((t) => sendPush(t, message)),
  );
  let sent = 0;
  await Promise.all(
    results.map(async (r, i) => {
      if (r.status === "rejected") {
        logger.warn(
          {
            event: "push.failed",
            kind: key,
            status: (r.reason as { statusCode?: number }).statusCode,
          },
          "push.failed",
        );
        return;
      }
      if (r.value === "gone") await removeEndpoint(targets[i]!.endpoint);
      else sent += 1;
    }),
  );
  logger.info(
    { event: "push.sent", kind: key, sent, devices: targets.length },
    "push.sent",
  );
}

async function alertRoles(
  key: NotifyKey,
  roles: Role[],
  message: PushMessage,
  among?: string[],
): Promise<void> {
  await deliver(key, await idsWantingAlert(roles, key, among), message);
}

// Alerts never fail the action that caused them.
const quietly = async (
  what: string,
  fn: () => Promise<void>,
): Promise<void> => {
  if (!pushEnabled()) return;
  try {
    await fn();
  } catch (err) {
    logger.error({ err }, `push.${what}_failed`);
  }
};

export function alertRequestCreated(
  created: CreatedAlert,
  graceMs = UNDO_GRACE_MS,
): Promise<void> {
  return quietly("request_created", async () => {
    if (created.status !== "pending") return;
    await wait(graceMs, undefined, { ref: false });
    const req = await findRequestById(created.id, { requestedBy: null });
    if (req?.status !== "pending") return;
    const receive = created.kind === "receive";
    const roles: Role[] =
      created.requesterRole === "manager" ? ["admin"] : ["admin", "manager"];
    const ids = (await idsWantingAlert(roles, "request_created")).filter(
      (id) => id !== created.requestedBy,
    );
    await deliver("request_created", ids, {
      title: receive
        ? "Stock-in waiting for approval"
        : "Part request waiting for approval",
      body: `${created.id}: ${created.qty} × ${created.partName}. Tap to approve or decline.`,
      url: "/requests",
      tag: `request-${created.id}`,
    });
  });
}

export function alertRequestDecided(
  id: string,
  graceMs = UNDO_GRACE_MS,
): Promise<void> {
  return quietly("request_decided", async () => {
    await wait(graceMs, undefined, { ref: false });
    const req = await findRequestById(id, { requestedBy: null });
    if (!req || (req.status !== "approved" && req.status !== "rejected"))
      return;
    if (req.requested_by_role && req.requested_by_role !== "store") return;
    const part = await findPartById(req.sku);
    const what = `${req._id}: ${req.qty} × ${part?.name ?? "part"}`;
    const receive = req.kind === "receive";
    let message: Pick<PushMessage, "title" | "body">;
    if (req.status === "rejected")
      message = { title: "Request declined", body: `${what} was declined.` };
    else if (receive)
      message = {
        title: "Stock-in approved",
        body: `${what} was added to stock.`,
      };
    else message = { title: "Request approved", body: `${what} was approved.` };
    await alertRoles(
      "request_decided",
      ["store"],
      { ...message, url: "/requests", tag: `request-${id}` },
      [req.requested_by.toString()],
    );
  });
}

function stockMessage(
  items: StockAlertItem[],
  level: "out" | "low",
): PushMessage {
  const one = items.length === 1 ? items[0]! : null;
  if (level === "out")
    return {
      title: "Out of stock",
      body: one
        ? `${one.name} has run out.`
        : `${items.length} parts have run out.`,
      url: "/low-stock",
      tag: one ? `stock-${one.sku}` : "stock-out",
    };
  return {
    title: "Order now",
    body: one
      ? `${one.name} is down to ${one.onHand}.`
      : `${items.length} parts are down to their reorder level.`,
    url: "/low-stock",
    tag: one ? `stock-${one.sku}` : "stock-low",
  };
}

export function alertStock(items: StockAlertItem[]): Promise<void> {
  return quietly("stock", async () => {
    const out = items.filter((i) => i.level === "out");
    const low = items.filter((i) => i.level === "low");
    if (out.length > 0)
      await alertRoles(
        "out_of_stock",
        ["admin", "manager", "store"],
        stockMessage(out, "out"),
      );
    if (low.length > 0)
      await alertRoles(
        "low_stock",
        ["admin", "manager"],
        stockMessage(low, "low"),
      );
  });
}

// Orders that became overdue today: expected yesterday and still not fully received. Dates are UTC days,
// the same as the Purchase orders list.
export function alertOverdueOrders(now: Date = new Date()): Promise<void> {
  return quietly("po_overdue", async () => {
    const today = new Date(`${now.toISOString().slice(0, 10)}T00:00:00.000Z`);
    const filter = {
      $and: [
        statusFilter("overdue", today),
        { expected_on: { $gte: new Date(today.getTime() - DAY_MS) } },
      ],
    };
    const { docs, total } = await listPosFiltered(filter, 1, 1);
    if (total === 0) return;
    await alertRoles("po_overdue", ["admin", "manager"], {
      title: "Order overdue",
      body:
        total === 1
          ? `${docs[0]!._id} was due yesterday and hasn't fully arrived.`
          : `${total} orders were due yesterday and haven't fully arrived.`,
      url: "/purchase-orders",
      tag: "po-overdue",
    });
  });
}
