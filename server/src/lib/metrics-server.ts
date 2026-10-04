import { createHash, timingSafeEqual } from "node:crypto";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";

import { metricsText, registry } from "./metrics.js";

type Handler = (req: IncomingMessage, res: ServerResponse) => void;

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

function tokenMatches(header: string | undefined, token: string): boolean {
  const supplied = header?.startsWith("Bearer ") ? header.slice(7) : "";
  return timingSafeEqual(digest(supplied), digest(token));
}

function reply(res: ServerResponse, status: number, body: string): void {
  res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
  res.end(body);
}

async function serveMetrics(res: ServerResponse): Promise<void> {
  try {
    const body = await metricsText();
    res.writeHead(200, { "Content-Type": registry.contentType });
    res.end(body);
  } catch {
    reply(res, 500, "metrics unavailable");
  }
}

export function metricsRequestHandler(token?: string): Handler {
  return (req, res) => {
    if (req.method !== "GET" || req.url?.split("?")[0] !== "/metrics") {
      reply(res, 404, "not found");
      return;
    }
    if (token && !tokenMatches(req.headers.authorization, token)) {
      reply(res, 401, "unauthorized");
      return;
    }
    void serveMetrics(res);
  };
}

export function startMetricsServer(
  host: string,
  port: number,
  token?: string,
): Promise<Server> {
  const server = createServer(metricsRequestHandler(token));
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => resolve(server));
  });
}
