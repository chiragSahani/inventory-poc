import {
  collectDefaultMetrics,
  Counter,
  Gauge,
  Histogram,
  Registry,
} from "prom-client";

export const registry = new Registry();

const httpDuration = new Histogram({
  name: "http_server_request_duration_seconds",
  help: "HTTP request duration in seconds",
  labelNames: ["method", "route", "status_code"],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [registry],
});

const httpInFlight = new Gauge({
  name: "http_server_requests_in_flight",
  help: "HTTP requests currently being handled",
  registers: [registry],
});

const httpErrors = new Counter({
  name: "http_server_errors_total",
  help: "Error responses by application error code",
  labelNames: ["code", "status_code"],
  registers: [registry],
});

const mongoDuration = new Histogram({
  name: "mongodb_command_duration_seconds",
  help: "MongoDB command duration in seconds",
  labelNames: ["command", "outcome"],
  buckets: [0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5],
  registers: [registry],
});

const mongoPool = new Gauge({
  name: "mongodb_pool_checked_out_connections",
  help: "MongoDB pool connections currently checked out",
  registers: [registry],
});

const dbTransactions = new Counter({
  name: "db_transactions_total",
  help: "Database transactions by outcome",
  labelNames: ["outcome"],
  registers: [registry],
});

const dbRetries = new Counter({
  name: "db_transaction_retries_total",
  help: "Database transaction callback retries",
  registers: [registry],
});

export interface HttpSample {
  method: string;
  route: string;
  status: number;
  seconds: number;
  errorCode?: string;
}

export function recordHttpRequest(sample: HttpSample): void {
  const statusCode = String(sample.status);
  httpDuration
    .labels(sample.method, sample.route, statusCode)
    .observe(sample.seconds);
  if (sample.errorCode) {
    httpErrors.labels(sample.errorCode, statusCode).inc();
  }
}

export function trackInFlight(): () => void {
  httpInFlight.inc();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    httpInFlight.dec();
  };
}

export function recordMongoCommand(
  command: string,
  ok: boolean,
  seconds: number,
): void {
  mongoDuration.labels(command, ok ? "ok" : "error").observe(seconds);
}

export function adjustPoolCheckedOut(delta: number): void {
  mongoPool.inc(delta);
}

export function recordTransaction(
  outcome: "committed" | "failed",
  retries: number,
): void {
  dbTransactions.labels(outcome).inc();
  if (retries > 0) dbRetries.inc(retries);
}

let defaultsStarted = false;

export function startDefaultMetrics(): void {
  if (defaultsStarted) return;
  defaultsStarted = true;
  collectDefaultMetrics({ register: registry });
}

export function metricsText(): Promise<string> {
  return registry.metrics();
}
