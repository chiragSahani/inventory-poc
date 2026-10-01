import rateLimit, { type RateLimitRequestHandler } from "express-rate-limit";

import { sendError } from "../util/response.util.js";

function limiter(skipSuccessfulRequests: boolean): RateLimitRequestHandler {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests,
    handler: (_req, res) => {
      sendError(
        res,
        429,
        "RATE_LIMITED",
        "Too many tries. Please wait 15 minutes and try again.",
      );
    },
  });
}

export const loginLimiter = limiter(true);
export const codeSendLimiter = limiter(false);
export const codeVerifyLimiter = limiter(true);
