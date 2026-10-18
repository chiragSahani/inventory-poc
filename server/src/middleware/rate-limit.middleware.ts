import type { Request } from "express";
import rateLimit, {
  type RateLimitInfo,
  type RateLimitRequestHandler,
} from "express-rate-limit";

import { config } from "../lib/env.js";
import { sendError } from "../util/response.util.js";

type RateLimitedRequest = Request & { rateLimit?: RateLimitInfo };

const WINDOW_MS = 15 * 60 * 1000;
const FALLBACK_RETRY_SECONDS = 900;

function retryAfterSeconds(resetTime: Date | undefined): number {
  if (!resetTime) return FALLBACK_RETRY_SECONDS;
  return Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000));
}

export function limiter(
  skipSuccessfulRequests: boolean,
  limit = 10,
): RateLimitRequestHandler {
  return rateLimit({
    windowMs: WINDOW_MS,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests,
    handler: (req, res) => {
      sendError(
        res,
        429,
        "RATE_LIMITED",
        "Too many tries. Please wait 15 minutes and try again.",
        {
          retryAfter: retryAfterSeconds(
            (req as RateLimitedRequest).rateLimit?.resetTime,
          ),
        },
      );
    },
  });
}

export const loginLimiter = limiter(true, 5);
export const codeSendLimiter = limiter(false);
export const codeVerifyLimiter = limiter(true);
export const passwordChangeLimiter = limiter(true, 5);
export const refreshLimiter = limiter(true, 60);
export const inviteAcceptLimiter = limiter(true);
export const apiLimiter = limiter(false, config.API_RATE_LIMIT);
