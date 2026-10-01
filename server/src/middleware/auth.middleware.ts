import type { NextFunction, Request, Response } from "express";

import { verifyToken } from "../lib/jwt.js";
import { sendError } from "../util/response.util.js";
import type { Role } from "../types/auth.types.js";
import "../types/express.types.js";

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const header = req.header("authorization");
  const token = header?.startsWith("Bearer ")
    ? header.slice("Bearer ".length)
    : null;
  if (!token) {
    sendError(res, 401, "UNAUTHORIZED", "Please log in again.");
    return;
  }
  try {
    req.user = await verifyToken(token);
    next();
  } catch {
    sendError(res, 401, "UNAUTHORIZED", "Please log in again.");
  }
}

export function requireRole(
  ...roles: Role[]
): (req: Request, res: Response, next: NextFunction) => void {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user || !roles.includes(req.user.role)) {
      sendError(res, 403, "FORBIDDEN", "You don't have permission to do this.");
      return;
    }
    next();
  };
}
