import { withTransaction } from "../lib/db.js";
import {
  findRequestById,
  pullVote,
  reopenRequest,
} from "../repositories/issue-request.repository.js";
import { insertMove } from "../repositories/stock-move.repository.js";
import type { UndoResult } from "../types/dashboard.types.js";
import { AppError } from "../util/app-error.js";

export const UNDO_WINDOW_MS = 10_000;

const tooLate = (): AppError =>
  new AppError("UNDO_EXPIRED", 409, "It's too late to undo this one.");

// Takes back the caller's own vote within 10 seconds. The ledger is append-only, so undoing an
// approval that already issued stock adds a compensating "reversal" move instead of deleting the issue.
export async function undoIssueDecision(
  id: string,
  userId: string,
): Promise<UndoResult> {
  return withTransaction(async (session) => {
    const req = await findRequestById(id, { requestedBy: null }, session);
    if (!req) throw new AppError("NOT_FOUND", 404, `Request ${id} not found.`);
    const vote = req.approvals.find((a) => a.user_id?.toString() === userId);
    if (!vote || Date.now() - vote.decided_at.getTime() > UNDO_WINDOW_MS)
      throw tooLate();

    if (req.status !== "pending") {
      if (req.status === "approved")
        await insertMove(
          {
            sku: req.sku,
            qty: req.qty,
            type: "reversal",
            ref: `${id} · undone`,
            by_user: userId,
          },
          session,
        );
      if (!(await reopenRequest(id, req.status, session))) throw tooLate();
    }
    await pullVote(id, vote.role, session);
    return {
      id,
      status: "pending",
      message: `Undone. ${id} is waiting again.`,
    };
  });
}
